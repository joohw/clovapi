package subscriptionauth

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func TestGeminiBundledCLI(t *testing.T) {
	root := t.TempDir()
	t.Setenv("PATH", root)
	t.Setenv("APPDATA", root)
	dir := filepath.Join(root, "npm", "node_modules", "@google", "gemini-cli", "bundle")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	data := []byte(`var OAUTH_CLIENT_ID = "example"; var OAUTH_CLIENT_SECRET = "test";`)
	if err := os.WriteFile(filepath.Join(dir, "chunk-ABC.js"), data, 0600); err != nil {
		t.Fatal(err)
	}
	if id, secret := discoverLocalGeminiCLIClient(); id != "example" || secret != "test" {
		t.Fatal("failed to discover bundled Gemini CLI client")
	}
}

func TestGeminiOAuthLoginAndRefresh(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/token":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"access_token":  "ya29.test-access",
				"refresh_token": "1//test-refresh",
				"expires_in":    3600,
			})
		case "/userinfo":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"email": "gemini@example.com",
				"name":  "Gemini User",
			})
		case "/v1internal:loadCodeAssist":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"cloudaicompanionProject": "projects/cloud-demo",
				"paidTier": map[string]any{
					"id":   "g1-pro-tier",
					"name": "Google AI Pro",
				},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	t.Setenv("CLOVAPI_GEMINI_CLIENT_ID", "test-gemini-client-id")
	t.Setenv("CLOVAPI_GEMINI_CLIENT_SECRET", "test-gemini-client-secret")

	oldToken, oldInfo, oldAssist := geminiTokenURL, geminiUserInfoURL, geminiCodeAssistBaseURL
	geminiTokenURL = srv.URL + "/token"
	geminiUserInfoURL = srv.URL + "/userinfo"
	geminiCodeAssistBaseURL = srv.URL
	t.Cleanup(func() {
		geminiTokenURL, geminiUserInfoURL, geminiCodeAssistBaseURL = oldToken, oldInfo, oldAssist
	})

	credPath := filepath.Join(t.TempDir(), "gemini.json")
	var gotURL string
	done := make(chan LoginResult, 1)
	go func() {
		done <- LoginToPath(context.Background(), ProviderGemini, credPath, func(authURL string) {
			gotURL = authURL
			// Simulate browser callback with code & state
			go func() {
				u := authURL
				// Parse redirect_uri and state from authURL
				qIdx := strings.Index(u, "?")
				if qIdx < 0 {
					return
				}
				vals, _ := http.NewRequest(http.MethodGet, u, nil)
				redir := vals.URL.Query().Get("redirect_uri")
				st := vals.URL.Query().Get("state")
				resp, err := http.Get(redir + "?code=auth-code-123&state=" + st)
				if err == nil {
					_ = resp.Body.Close()
				}
			}()
		})
	}()

	res := <-done
	if !res.OK || !res.LoggedIn || gotURL == "" {
		t.Fatalf("expected gemini login success, got %+v (url=%q)", res, gotURL)
	}
	access, exp, ok := RefreshGeminiToken(context.Background(), "1//test-refresh", credPath)
	if !ok || access != "ya29.test-access" || exp <= 0 {
		t.Fatalf("expected refresh success, got ok=%v access=%q exp=%d", ok, access, exp)
	}
}

func TestCopilotDeviceLoginAndRefresh(t *testing.T) {
	var polls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/login/device/code":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"device_code":      "dev-123",
				"user_code":        "ABCD-1234",
				"verification_uri": "https://github.com/login/device",
				"expires_in":       900,
				"interval":         1,
			})
		case "/login/oauth/access_token":
			if polls.Add(1) == 1 {
				_ = json.NewEncoder(w).Encode(map[string]any{"error": "authorization_pending"})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "ghu_test_token"})
		case "/copilot_internal/v2/token":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"token":      "tid=copilot-session",
				"expires_at": 4102444800,
				"sku":        "individual_pro",
				"endpoints":  map[string]any{"api": "https://api.individual.githubcopilot.com"},
			})
		case "/user":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"login": "octocat",
				"name":  "Octocat",
				"email": "octo@example.com",
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	oldDC, oldAT, oldEx, oldUser := copilotDeviceCodeURL, copilotAccessTokenURL, copilotTokenExchangeURL, copilotUserURL
	copilotDeviceCodeURL = srv.URL + "/login/device/code"
	copilotAccessTokenURL = srv.URL + "/login/oauth/access_token"
	copilotTokenExchangeURL = srv.URL + "/copilot_internal/v2/token"
	copilotUserURL = srv.URL + "/user"
	t.Cleanup(func() {
		copilotDeviceCodeURL, copilotAccessTokenURL, copilotTokenExchangeURL, copilotUserURL = oldDC, oldAT, oldEx, oldUser
	})

	credPath := filepath.Join(t.TempDir(), "copilot.json")
	var promptSeen LoginPrompt
	res := LoginWithPrompt(context.Background(), ProviderCopilot, credPath, func(p LoginPrompt) {
		promptSeen = p
	})
	if !res.OK || !res.LoggedIn || promptSeen.UserCode != "ABCD-1234" {
		t.Fatalf("unexpected copilot login result: %+v prompt=%+v", res, promptSeen)
	}
	tok, apiBase, exp, ok := RefreshCopilotToken(context.Background(), "ghu_test_token", credPath)
	if !ok || tok != "tid=copilot-session" || apiBase != "https://api.individual.githubcopilot.com" || exp <= 0 {
		t.Fatalf("unexpected copilot refresh: ok=%v tok=%q base=%q exp=%d", ok, tok, apiBase, exp)
	}
}
