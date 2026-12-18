package proxy

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/proxyresolve"
	"github.com/clovapi/switcher/internal/subscriptionauth"
)

func TestRejectedTokenRetryLimit(t *testing.T) {
	for _, tc := range []struct {
		source    string
		wantCalls int
		message   string
	}{
		{"subscription:claude-code", 2, subscriptionauth.ErrExpiredSubscription.Error()},
		{"api", 1, subscriptionauth.ErrExpiredKey.Error()},
	} {
		t.Run(tc.source, func(t *testing.T) {
			// Another request has already replaced the rejected access token on disk.
			path := filepath.Join(t.TempDir(), "auth.json")
			if err := os.WriteFile(path, []byte(`{"claudeAiOauth":{"accessToken":"fresh"}}`), 0600); err != nil {
				t.Fatal(err)
			}
			var calls int
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				want := "Bearer stale"
				if calls == 2 {
					want = "Bearer fresh"
				}
				if got := r.Header.Get("Authorization"); got != want {
					t.Errorf("authorization = %q, want %q", got, want)
				}
				w.WriteHeader(401)
				_, _ = w.Write([]byte(`{"error":{"code":"token_expired","message":"raw upstream message"}}`))
			}))
			defer upstream.Close()
			route := proxyresolve.ForwardRoute{IngressStyle: apistyle.OpenAIChat, EgressStyle: apistyle.OpenAIChat, EffectiveModel: "model", APIKey: "stale", Source: tc.source, CredentialRef: path, UpstreamURL: upstream.URL}
			server := NewServer(profile.ProxyConfig{})
			recorder := httptest.NewRecorder()
			var lastErr string
			server.tryProxyRoute(recorder, httptest.NewRequest("POST", "/", nil), route, []byte(`{"model":"model","messages":[{"role":"user","content":"hi"}]}`), false, true, &lastErr)
			if calls != tc.wantCalls || recorder.Code != 401 || !strings.Contains(recorder.Body.String(), tc.message) || strings.Contains(recorder.Body.String(), "raw upstream message") {
				t.Fatalf("calls=%d status=%d body=%s", calls, recorder.Code, recorder.Body.String())
			}
		})
	}
}
