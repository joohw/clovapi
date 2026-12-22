package proxy

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/clovapi/switcher/internal/agents"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
)

// Run a real child executable with the documented agy stdin/stdout contract
// without using a developer's sign-in or spending any quota.
func TestMain(m *testing.M) {
	if os.Getenv("CLOVAPI_TEST_AGY") != "1" {
		os.Exit(m.Run())
	}
	args := os.Args[1:]
	if slices.Equal(args, []string{"login", "--status"}) {
		fmt.Println("Signed in as test@gmail.com (Google OAuth).")
		return
	}
	if !strings.Contains(strings.Join(args, " "), "--model gemini-test") ||
		!slices.Contains(args, "--disable-slash-commands") || !slices.Contains(args, "--settings") ||
		slices.Contains(args, "--dangerously-skip-permissions") {
		os.Exit(2)
	}
	var input struct {
		Event   string
		Message struct{ Content string }
	}
	if json.NewDecoder(os.Stdin).Decode(&input) != nil || input.Event != "user" || input.Message.Content != "hello" {
		os.Exit(3)
	}
	fmt.Println(`{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"test output"}}`)
	if os.Getenv("CLOVAPI_TEST_AGY_WAIT") == "1" {
		time.Sleep(time.Minute)
	}
	fmt.Println(`{"event":"result","result":{"status":"SUCCESS","response":"test output","usage":{"input_tokens":3,"output_tokens":2}}}`)
}

func TestGoogleOneProcessLifecycle(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	name := "agy"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	bin, err := os.ReadFile(exe)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, name), bin, 0700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir)
	t.Setenv("CLOVAPI_TEST_AGY", "1")
	s, _ := googleOneGateway(t)
	s.googleOneTask = agents.RunGoogleOneTask
	stream := `{"stream":true,` + agyChat[1:]
	w := agyRequest(s, "/v1/chat/completions", stream, nil)
	if w.Code != 200 || strings.Count(w.Body.String(), "test output") != 1 || !strings.Contains(w.Body.String(), "[DONE]") {
		t.Fatalf("agent subprocess result: %d %s", w.Code, w.Body.String())
	}
	t.Setenv("CLOVAPI_TEST_AGY_WAIT", "1")
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	gotDelta := false
	_, err = agents.RunGoogleOneTask(ctx, "gemini-test", "hello", func(text string) error {
		gotDelta = text == "test output"
		cancel()
		return nil
	})
	if !gotDelta || err == nil || !errors.Is(ctx.Err(), context.Canceled) {
		t.Fatalf("cancel during stream: %v", err)
	}
}

func googleOneGateway(t *testing.T) (*Server, *profile.Store) {
	t.Helper()
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })
	store := &profile.Store{GoogleOne: true, GoogleOneModels: []profile.GoogleOneModel{{ID: "gemini-test", Label: "Gemini Test"}},
		RoutingGroups: []profile.RoutingGroup{{ID: "tasks", Enabled: true, Members: []profile.RoutingGroupMember{{ProviderID: "agy", ModelID: "gemini-test", Enabled: true}}}},
	}
	s := NewServer(profile.ProxyConfig{})
	s.Usage = nil
	s.ProfileLoader = func() (*profile.Store, error) { return store, nil }
	s.googleOneTask = func(ctx context.Context, model, prompt string, delta func(string) error) (agents.GoogleOneResult, error) {
		if model != "gemini-test" || !strings.Contains(prompt, "hello") {
			t.Fatalf("bad request %q, %q", model, prompt)
		}
		if delta != nil {
			for _, part := range []string{"world", "!"} {
				if err := delta(part); err != nil {
					return agents.GoogleOneResult{}, err
				}
			}
		}
		result := agents.GoogleOneResult{Status: "SUCCESS", Response: "world!"}
		result.Usage.Input = 12
		result.Usage.Output = 2
		return result, nil
	}
	return s, store
}

func agyRequest(s *Server, path, body string, modify func(*http.Request)) *httptest.ResponseRecorder {
	method := "POST"
	if body == "" {
		method = "GET"
	}
	req := httptest.NewRequest(method, "http://127.0.0.1:27483"+path, strings.NewReader(body))
	req.RemoteAddr = "127.0.0.1:52155"
	req.Header.Set("Content-Type", "application/json")
	if modify != nil {
		modify(req)
	}
	w := httptest.NewRecorder()
	s.Server.Handler.ServeHTTP(w, req)
	return w
}

const agyChat = `{"model":"agy/gemini-test","messages":[{"role":"user","content":"hello"}]}`

func TestGoogleOneTextTasksAndStreams(t *testing.T) {
	s, _ := googleOneGateway(t)
	for _, tc := range []struct{ path, body, terminal string }{
		{"/v1/chat/completions", agyChat, "[DONE]"},
		{"/v1/responses", `{"model":"agy/gemini-test","input":"hello"}`, "response.completed"},
		{"/v1/messages", `{"model":"agy/gemini-test","max_tokens":64,"messages":[{"role":"user","content":"hello"}]}`, "message_stop"},
		{"/v1/chat/completions", strings.Replace(agyChat, "agy/gemini-test", "group/tasks", 1), "[DONE]"},
		{"/agy/v1/chat/completions", strings.Replace(agyChat, "agy/", "", 1), "[DONE]"},
	} {
		w := agyRequest(s, tc.path, tc.body, nil)
		if w.Code != 200 || !json.Valid(w.Body.Bytes()) || !strings.Contains(w.Body.String(), "world!") {
			t.Fatalf("%s: %d %s", tc.path, w.Code, w.Body.String())
		}
		w = agyRequest(s, tc.path, `{"stream":true,`+tc.body[1:], nil)
		if w.Code != 200 || !w.Flushed || !strings.Contains(w.Body.String(), tc.terminal) || !strings.Contains(w.Body.String(), "world") {
			t.Fatalf("stream %s: %d %s", tc.path, w.Code, w.Body.String())
		}
	}
}

func TestGoogleOneChecksBeforeStartingCLI(t *testing.T) {
	s, store := googleOneGateway(t)
	s.googleOneTask = func(context.Context, string, string, func(string) error) (agents.GoogleOneResult, error) {
		t.Fatal("unexpected CLI invocation")
		return agents.GoogleOneResult{}, nil
	}
	if !strings.Contains(agyRequest(s, "/v1/models", "", nil).Body.String(), "agy/gemini-test") {
		t.Fatal("missing model")
	}
	for _, change := range []func(*http.Request){
		func(r *http.Request) { r.RemoteAddr = "192.168.1.2:41000" },
		func(r *http.Request) { r.Host = "outside.example" },
		func(r *http.Request) { r.Header.Set("Origin", "https://outside.example") },
	} {
		if w := agyRequest(s, "/v1/models", "", change); strings.Contains(w.Body.String(), "agy/gemini-test") {
			t.Fatal("published local agent to a nonlocal client")
		}
		if w := agyRequest(s, "/v1/chat/completions", agyChat, change); w.Code != 403 {
			t.Fatalf("bad boundary %d", w.Code)
		}
	}
	for _, body := range []string{
		strings.Replace(agyChat, "gemini-test", "unknown", 1),
		`{"tools":[{"name":"shell"}],` + agyChat[1:],
		`{"model":"agy/gemini-test","messages":[{"role":"user","content":[{"type":"image_url","image_url":{"url":"https://example.org/a.png"}}]}]}`,
	} {
		if w := agyRequest(s, "/v1/chat/completions", body, nil); w.Code != 400 {
			t.Fatalf("invalid task returned %d", w.Code)
		}
	}
	store.GoogleOneReset = time.Now().Add(time.Hour).Unix()
	if w := agyRequest(s, "/v1/chat/completions", agyChat, nil); w.Code != 429 || w.Header().Get("Retry-After") == "" {
		t.Fatalf("quota %d", w.Code)
	}
	store.GoogleOne = false
	profile.FinalizeDesktopStore(store)
	if strings.Contains(agyRequest(s, "/v1/models", "", nil).Body.String(), "agy/") || len(store.RoutingGroups[0].Members) > 0 || store.GoogleOneReset != 0 {
		t.Fatal("orphaned agent after removal")
	}
}

func TestGoogleOneStreamErrorNeverReplaysTask(t *testing.T) {
	s, _ := googleOneGateway(t)
	s.googleOneTask = func(_ context.Context, _, _ string, delta func(string) error) (agents.GoogleOneResult, error) {
		if err := delta("first"); err != nil {
			t.Fatal(err)
		}
		return agents.GoogleOneResult{}, errors.New("sensitive stderr")
	}
	w := agyRequest(s, "/v1/chat/completions", `{"stream":true,`+agyChat[1:], nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "first") || strings.Contains(w.Body.String(), "sensitive") || !strings.Contains(w.Body.String(), "agent_error") {
		t.Fatal(w.Body.String())
	}
}
