package subscriptionauth

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
)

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
