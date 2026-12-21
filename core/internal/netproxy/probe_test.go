package netproxy

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestProbeUsesSelectedProxyWithoutDirectFallback(t *testing.T) {
	calls := make(chan string, 1)
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls <- r.Method + " " + r.Host
		w.WriteHeader(http.StatusProxyAuthRequired)
	}))
	defer proxy.Close()
	u, _ := url.Parse(proxy.URL)
	u.User = url.UserPassword("sample", "private-value")
	info, detail := Probe(context.Background(), u.String(), 0)
	if info.IP != "" || strings.Contains(detail, "private-value") || !strings.Contains(detail, "authentication") {
		t.Fatalf("unexpected result: %s", detail)
	}
	select {
	case call := <-calls:
		if call != "CONNECT www.cloudflare.com:443" {
			t.Fatalf("unexpected request %q", call)
		}
	default:
		t.Fatal("did not use the proxy")
	}
	for _, choice := range []string{"direct", "http://127.0.0.1:27483"} {
		if info, _ := Probe(context.Background(), choice, 27483); info.IP != "" {
			t.Fatal("unexpected fallback")
		}
	}
}

func TestTraceFields(t *testing.T) {
	for _, ip := range []string{"192.0.2.1", "2001:db8::1"} {
		info, ok := parseTrace("ip=" + ip + "\r\ncolo=LHR\nloc=JP\n")
		if !ok || info.IP != ip || info.Country != "JP" {
			t.Fatal(info)
		}
	}
	for _, bad := range []string{"ip=garbage\nloc=US", "ip=192.0.2.1\nloc=GB-ENG", "ip=192.0.2.1", "<html>"} {
		if _, ok := parseTrace(bad); ok {
			t.Fatal("accepted invalid trace")
		}
	}
}
