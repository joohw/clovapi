package proxy

import (
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/proxyresolve"
)

func TestUpstreamHTTPClientIgnoresProxyEnv(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()

	prevHTTP := os.Getenv("HTTP_PROXY")
	prevHTTPS := os.Getenv("HTTPS_PROXY")
	t.Setenv("HTTP_PROXY", "http://127.0.0.1:1")
	t.Setenv("HTTPS_PROXY", "http://127.0.0.1:1")
	t.Cleanup(func() {
		_ = os.Setenv("HTTP_PROXY", prevHTTP)
		_ = os.Setenv("HTTPS_PROXY", prevHTTPS)
	})

	req, err := http.NewRequest(http.MethodGet, srv.URL, nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := defaultUpstreamHTTPClient().Do(req)
	if err != nil {
		t.Fatalf("defaultUpstreamHTTPClient.Do with dead proxy env: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d", resp.StatusCode)
	}
}

func TestGlobalOutboundSwitchSelectsRouteClient(t *testing.T) {
	cfg := profile.ProxyConfig{Port: 27483, OutboundProxy: "http://global"}
	server := NewServer(cfg)
	for _, disabled := range []bool{false, true, false} {
		cfg.OutboundDisabled = disabled
		for _, account := range []string{"", "socks5://account:1080"} {
			choice := cfg.ResolveOutbound(account, "http://vendor")
			want := account
			if want == "" {
				want = "http://vendor"
			}
			if disabled {
				want = "direct"
			}
			client := server.upstreamHTTPForRoute(proxyresolve.ForwardRoute{OutboundProxy: choice})
			if client != netproxy.ClientFor(want, cfg.Port) {
				t.Fatalf("disabled=%v choice=%q, want client for %q", disabled, choice, want)
			}
		}
	}
}
