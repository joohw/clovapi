package webadmin

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/desktop"
)

type fakeProxy struct{ running bool }

func (p *fakeProxy) Status() (any, error) {
	return map[string]any{"ok": true, "running": p.running}, nil
}
func (p *fakeProxy) Start(int, string) (any, error)          { p.running = true; return p.Status() }
func (p *fakeProxy) Stop() (any, error)                      { p.running = false; return p.Status() }
func (p *fakeProxy) Save(desktop.UIProxyConfig) (any, error) { return p.Status() }
func testServer() *Server {
	return &Server{Proxy: &fakeProxy{}, Authorities: []string{"127.0.0.1:27484"}, Assets: fstest.MapFS{
		"index.html":     &fstest.MapFile{Data: []byte("<html>browser application</html>")},
		"assets/main.js": &fstest.MapFile{Data: []byte("window.loaded=true;")},
	}}
}
func adminRequest(handler http.Handler, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27484/api/admin/"+path, strings.NewReader(body))
	req.RemoteAddr = "127.0.0.1:5000"
	req.Header.Set("Origin", "http://127.0.0.1:27484")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Clovapi-Admin", "1")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	return w
}
func TestRejectRetiredGeminiEndpoints(t *testing.T) {
	h := testServer().Handler()
	for _, tc := range []struct{ path, body string }{
		{"auth/login", `{"provider":"gemini-cli"}`},
		{"google-one/launch", `{}`},
	} {
		if w := adminRequest(h, tc.path, tc.body); w.Code != http.StatusBadRequest {
			t.Errorf("unexpected %s response: %d", tc.path, w.Code)
		}
	}
}

func TestManagementRejectsCrossOriginAndRemoteRequests(t *testing.T) {
	h := testServer().Handler()
	for _, tc := range []struct{ name, remote, host, origin, header string }{
		{"LAN", "192.168.1.10:5000", "127.0.0.1:27484", "http://127.0.0.1:27484", "1"},
		{"DNS rebinding", "127.0.0.1:5000", "attacker.example:27484", "http://attacker.example:27484", "1"},
		{"CSRF", "127.0.0.1:5000", "127.0.0.1:27484", "https://attacker.example", "1"},
		{"simple request", "127.0.0.1:5000", "127.0.0.1:27484", "http://127.0.0.1:27484", ""},
		{"opaque origin", "127.0.0.1:5000", "127.0.0.1:27484", "null", "1"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest("POST", "http://"+tc.host+"/api/admin/info", strings.NewReader("{}"))
			r.RemoteAddr = tc.remote
			r.Header.Set("Origin", tc.origin)
			r.Header.Set("X-Clovapi-Admin", tc.header)
			r.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != http.StatusForbidden {
				t.Fatalf("got %d: %s", w.Code, w.Body.String())
			}
		})
	}
}
func TestProxyStopLeavesManagementAndAssetsAvailable(t *testing.T) {
	h := testServer().Handler()
	for _, action := range []string{"start", "stop", "start", "stop"} {
		w := adminRequest(h, "proxy/"+action, "{}")
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
		var result struct{ Running bool }
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if result.Running != (action == "start") {
			t.Fatalf("unexpected running state after %s", action)
		}
		if w := adminRequest(h, "info", "{}"); w.Code != 200 {
			t.Fatal("management stopped")
		}
		for _, path := range []string{"/", "/assets/main.js"} {
			r := httptest.NewRequest("GET", "http://127.0.0.1:27484"+path, nil)
			r.RemoteAddr = "127.0.0.1:5000"
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != 200 {
				t.Fatalf("asset %s: %d", path, w.Code)
			}
		}
	}
}
func TestProfilesPersistAndMalformedRequestsDoNotWrite(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	h := testServer().Handler()
	w := adminRequest(h, "profiles/save", `{"profiles":[{"name":"Custom API","kind":"api","modelAdapter":"manual","apiKey":"test-secret","baseUrl":"https://example.invalid/v1","models":[{"id":"test-model","model":"test-model","apiStyle":"openai-chat","baseUrl":"https://example.invalid/v1","apiKey":"test-secret"}]}]}`)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"ok":true`) {
		t.Fatal(w.Body.String())
	}
	if w = adminRequest(h, "profiles/save", `{"profiles":`); w.Code != 400 {
		t.Fatal("malformed JSON accepted")
	}
	for _, invalid := range []string{`null`, `{}`, `{"profiles":null}`} {
		if response := adminRequest(h, "profiles/save", invalid); response.Code != 400 {
			t.Fatal("invalid save accepted")
		}
	}
	w = adminRequest(h, "profiles/load", "{}")
	if !strings.Contains(w.Body.String(), "Custom API") || !strings.Contains(w.Body.String(), "test-secret") {
		t.Fatal("saved profiles not loaded")
	}
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("credentials may be cached")
	}
}
func TestUnknownAPIAndInvalidLoginAreRejected(t *testing.T) {
	h := testServer().Handler()
	for _, tc := range []struct{ path, body string }{
		{"run-clovapi", `{"args":["reset"]}`},
		{"auth/login", `{"provider":"other"}`},
		{"auth/login", `{"provider":"codex","credentialRef":"../escape.json"}`},
		{"auth/login", `{"provider":"codex","credentialRef":"profiles.json"}`},
	} {
		if w := adminRequest(h, tc.path, tc.body); w.Code != 400 {
			t.Fatalf("%s accepted: %s", tc.path, w.Body.String())
		}
	}
}

func TestPreviewCustomModelsReadsDraftWithoutSaving(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	path, err := config.ProfilesPath()
	if err != nil {
		t.Fatal(err)
	}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.Header.Get("Authorization") != "Bearer draft-key" {
			t.Error("missing draft credentials")
		}
		switch r.URL.RequestURI() {
		case "/v1/models":
			http.NotFound(w, r)
		case "/models":
			w.Write([]byte(`{"data":[{"id":"upstream","display_name":"Friendly"}],"has_more":true,"last_id":"upstream"}`))
		case "/models?after_id=upstream":
			w.Write([]byte(`{"data":[{"id":"upstream"},{"id":"new"}]}`))
		default:
			http.Error(w, "unexpected request", 400)
		}
	}))
	defer upstream.Close()
	payload := `{"baseUrl":"` + upstream.URL + `","apiKey":"draft-key","apiStyle":"chat"}`
	resp := adminRequest(testServer().Handler(), "profiles/preview-models", payload)
	var result desktop.ListModelsResult
	if err := json.Unmarshal(resp.Body.Bytes(), &result); err != nil || !result.OK || len(result.Models) != 2 || result.Models[0].Label != "Friendly" || result.Models[1].Model != "new" || strings.Contains(resp.Body.String(), "draft-key") {
		t.Fatal(resp.Body.String())
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("preview wrote a profile")
	}
}

func TestOutboundManagement(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	h := testServer().Handler()
	const address = "socks5://127.0.0.1:8901"
	const payload = `{"profiles":[{"name":"Sample","kind":"api","baseUrl":"https://example.invalid/v1","apiKey":"test","accounts":[{"id":"a","apiKey":"test","outboundProxy":"socks5://127.0.0.1:8901"}]}]}`
	if w := adminRequest(h, "profiles/save", payload); !strings.Contains(w.Body.String(), `"ok":false`) {
		t.Fatal("unregistered address accepted")
	}
	if w := adminRequest(h, "outbound/update", `{"name":"Test","url":"socks5://127.0.0.1:8901"}`); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if w := adminRequest(h, "profiles/save", payload); !strings.Contains(w.Body.String(), `"ok":true`) {
		t.Fatal("switch failed")
	}
	var result desktop.LoadResult
	w := adminRequest(h, "profiles/load", "{}")
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.SavedProxies[address] != "Test" {
		t.Fatal("proxy list missing")
	}
	if w := adminRequest(h, "outbound/update", `{"url":"socks5://127.0.0.1:8901","remove":true}`); w.Code != 400 {
		t.Fatal("bound proxy deletion accepted")
	}
}

func TestSaveProxyRunsExitCheckAndKeepsAddressOnFailure(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	calls := make(chan string, 1)
	stub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls <- r.Method + " " + r.Host
		w.WriteHeader(http.StatusProxyAuthRequired)
	}))
	defer stub.Close()
	h := testServer().Handler()
	payload, _ := json.Marshal(desktop.ProxyChange{URL: stub.URL, Name: "Local probe"})
	response := adminRequest(h, "outbound/update", string(payload))
	var result struct{ OK, Tested, Passed bool }
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || !result.OK || !result.Tested || result.Passed {
		t.Fatal(response.Body.String())
	}
	select {
	case request := <-calls:
		if request != "CONNECT www.cloudflare.com:443" {
			t.Fatal(request)
		}
	default:
		t.Fatal("no probe during save")
	}
	var loaded desktop.LoadResult
	if err := json.Unmarshal(adminRequest(h, "profiles/load", "{}").Body.Bytes(), &loaded); err != nil {
		t.Fatal(err)
	}
	if loaded.SavedProxies[stub.URL] != "Local probe" || loaded.ProxyChecks[stub.URL].TestedAt == 0 || loaded.ProxyChecks[stub.URL].IP != "" {
		t.Fatal("failed probe corrupted the saved proxy")
	}
}
