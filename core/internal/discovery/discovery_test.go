package discovery

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/profile"
)

func TestScanAndImportReusesNativeClaudeAndCodexAndSkipsSelfLoop(t *testing.T) {
	home := t.TempDir()

	// 1. Native Claude Code .credentials.json + settings.json
	claudeDir := filepath.Join(home, ".claude")
	if err := os.MkdirAll(claudeDir, 0o700); err != nil {
		t.Fatal(err)
	}
	claudeCreds := filepath.Join(claudeDir, ".credentials.json")
	if err := os.WriteFile(claudeCreds, []byte(`{
  "claudeAiOauth": {
    "accessToken": "sk-ant-oat-native",
    "refreshToken": "rt-native",
    "expiresAt": 9999999999999,
    "email": "alice@example.com",
    "displayName": "Alice",
    "subscriptionType": "Max"
  }
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(claudeDir, "settings.json"), []byte(`{
  "env": {
    "ANTHROPIC_BASE_URL": "https://relay.example.com",
    "ANTHROPIC_AUTH_TOKEN": "sk-relay-123456",
    "ANTHROPIC_MODEL": "claude-sonnet-4-5"
  }
}`), 0o600); err != nil {
		t.Fatal(err)
	}

	// 2. Native Codex CLI auth.json + second profile ~/.codex-work
	codexDir := filepath.Join(home, ".codex")
	if err := os.MkdirAll(codexDir, 0o700); err != nil {
		t.Fatal(err)
	}
	codexAuth := filepath.Join(codexDir, "auth.json")
	if err := os.WriteFile(codexAuth, []byte(`{
  "tokens": {
    "access_token": "codex-native-token",
    "account_id": "acct-native-1",
    "email": "dev@example.com",
    "plan": "pro"
  }
}`), 0o600); err != nil {
		t.Fatal(err)
	}

	// 3. OpenCode pointing to clovapi itself should be skipped (anti-self-loop)
	opencodeDir := filepath.Join(home, ".config", "opencode")
	if err := os.MkdirAll(opencodeDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(opencodeDir, "opencode.json"), []byte(`{
  "provider": {
    "clovapi": {
      "name": "clovapi",
      "options": {"baseURL": "http://127.0.0.1:27483/v1", "apiKey": "dummy"}
    },
    "custom-or": {
      "name": "OpenRouter",
      "options": {"baseURL": "https://openrouter.ai/api/v1", "apiKey": "sk-or-abcdef12"},
      "models": {"anthropic/claude-sonnet-4": {"name": "Claude Sonnet 4"}}
    }
  }
}`), 0o600); err != nil {
		t.Fatal(err)
	}

	env := map[string]string{
		"GEMINI_API_KEY":   "excluded-key",
		"DEEPSEEK_API_KEY": "sk-ds-987654321",
		"OPENAI_API_KEY":   "sk-local-self",
		"OPENAI_BASE_URL":  "http://127.0.0.1:27483/v1", // self-loop -> skipped
	}

	store := profile.NormalizeDesktopStore(&profile.Store{})
	sources := Scan(store, Options{
		HomeDir:          home,
		EnvLookup:        func(k string) string { return env[k] },
		DisableLocalHTTP: true,
		ProxyPort:        27483,
	})

	var gotIDs []string
	for _, s := range sources {
		gotIDs = append(gotIDs, s.ID)
		if s.APIKeyPreview != "" && strings.Contains(s.APIKeyPreview, "987654321") {
			t.Fatalf("APIKeyPreview must be masked, got %q", s.APIKeyPreview)
		}
	}
	joined := strings.Join(gotIDs, ",")
	if strings.Contains(joined, "api:env:gemini") {
		t.Fatal("must not import a Gemini API key")
	}
	for _, wantSub := range []string{"sub:claude-code:", "api:claude-settings:", "sub:codex:", "api:opencode:", "api:env:deepseek"} {
		if !strings.Contains(joined, wantSub) {
			t.Fatalf("missing expected source %q in %v", wantSub, gotIDs)
		}
	}
	if strings.Contains(joined, "api:env:openai") {
		t.Fatalf("self-loop OPENAI_BASE_URL must be skipped, got %v", gotIDs)
	}

	// Import all discovered sources into store
	n, changed := Import(store, sources, nil)
	if !changed || n != 5 {
		t.Fatalf("Import = (%d, %v), want (5, true)", n, changed)
	}
	if len(store.Subscriptions) != 2 {
		t.Fatalf("expected 2 reused subscription accounts, got %+v", store.Subscriptions)
	}
	for _, acc := range store.Subscriptions {
		if acc.CredentialRef != claudeCreds && acc.CredentialRef != codexAuth {
			t.Fatalf("expected native absolute path CredentialRef, got %q", acc.CredentialRef)
		}
	}
	if store.Index("DeepSeek") < 0 || store.Index("OpenRouter") < 0 || store.Index("Claude Code API") < 0 {
		t.Fatalf("expected imported API vendors in store, got %+v", store.List)
	}

	// Re-scanning after import marks everything AlreadyAdded=true and second Import is a no-op
	rescan := Scan(store, Options{
		HomeDir:          home,
		EnvLookup:        func(k string) string { return env[k] },
		DisableLocalHTTP: true,
		ProxyPort:        27483,
	})
	for _, s := range rescan {
		if !s.AlreadyAdded {
			t.Fatalf("expected %s to be marked AlreadyAdded after import", s.ID)
		}
	}
	if n2, changed2 := Import(store, rescan, nil); changed2 || n2 != 0 {
		t.Fatalf("second Import should be no-op, got (%d, %v)", n2, changed2)
	}
}

func TestProbeOllamaDiscoversModels(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/tags" {
			_, _ = w.Write([]byte(`{"models":[{"name":"qwen2.5-coder:7b"}]}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	client := srv.Client()
	client.Transport = rewriteHostTransport{target: srv.URL, base: client.Transport}
	src, ok := probeOllama(client)
	if !ok || src.ProviderID != "ollama" || len(src.Models) != 1 || src.Models[0].ID != "qwen2.5-coder:7b" {
		t.Fatalf("unexpected ollama probe: ok=%v src=%+v", ok, src)
	}
	if src.APIStyle != apistyle.OpenAIChat {
		t.Fatalf("unexpected api style: %s", src.APIStyle)
	}
}

func TestScanOpenCodeAuthDiscoversOpenCodeGoAndMiniMaxCode(t *testing.T) {
	home := t.TempDir()
	authDir := filepath.Join(home, ".local", "share", "opencode")
	if err := os.MkdirAll(authDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(authDir, "auth.json"), []byte(`{
  "opencode-go": {"type": "api", "key": "oc-go-123456"},
  "minimax-coding-plan": {"type": "api", "key": "mm-code-123456"},
  "openai": {"type": "api", "key": "sk-openai-123456"}
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	store := profile.NormalizeDesktopStore(&profile.Store{})
	sources := Scan(store, Options{
		HomeDir:          home,
		EnvLookup:        func(string) string { return "" },
		DisableLocalHTTP: true,
	})
	var names []string
	for _, s := range sources {
		names = append(names, s.ProviderID+":"+s.Name)
	}
	joined := strings.Join(names, ",")
	for _, want := range []string{"opencode-go:OpenCode Go", "minimax-code:MiniMax Code", "openai:OpenAI"} {
		if !strings.Contains(joined, want) {
			t.Fatalf("missing %q in %v", want, names)
		}
	}
}

type rewriteHostTransport struct {
	target string
	base   http.RoundTripper
}

func (t rewriteHostTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	clone := r.Clone(r.Context())
	clone.URL.Scheme = "http"
	clone.URL.Host = strings.TrimPrefix(t.target, "http://")
	if t.base == nil {
		return http.DefaultTransport.RoundTrip(clone)
	}
	return t.base.RoundTrip(clone)
}

func TestRemoveSharedOpenCodeConfig(t *testing.T) {
	path := filepath.Join(t.TempDir(), "opencode.json")
	if err := os.WriteFile(path, []byte(`{"provider":{"one":{"name":"first"},"two":{"name":"second"}},"theme":"dark"}`), 0600); err != nil {
		t.Fatal(err)
	}
	source := Source{SourceTool: "OpenCode", SourcePath: path, entryKey: "one"}
	if err := source.RemoveLocalEntry(); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Provider map[string]any
		Theme    string
	}
	if err = json.Unmarshal(data, &doc); err != nil {
		t.Fatal(err)
	}
	if len(doc.Provider) != 1 || doc.Provider["two"] == nil || doc.Theme != "dark" {
		t.Fatalf("unexpected remaining configuration: %s", data)
	}
}
