package proxy

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
)

func TestActivityBranches(t *testing.T) {
	var s Server
	d, p, agents, _, _, _, changed := s.activity.snapshot()
	if d+p+agents != 0 {
		t.Fatal("not idle")
	}
	directResponse, direct := s.activity.begin(false, false)
	select {
	case <-changed:
	case <-time.After(time.Second):
		t.Fatal("no notification")
	}
	response, proxy1 := s.activity.begin(true, true)
	_, proxy2 := s.activity.begin(true, false)
	check := func(wantD, wantP, wantAgents int) {
		t.Helper()
		d, p, a, _, _, _, _ := s.activity.snapshot()
		if d != wantD || p != wantP || a != wantAgents {
			t.Fatalf("got direct=%d proxied=%d agents=%d", d, p, a)
		}
	}
	check(1, 2, 1)
	_, _, _, _, _, _, wait := s.activity.snapshot()
	response()
	response()
	select {
	case <-wait:
	default:
		t.Fatal("direction change did not wake watchers")
	}
	if _, _, _, n, _, a, _ := s.activity.snapshot(); n != 1 || a != 1 {
		t.Fatal("missing inbound request")
	}
	proxy1()
	proxy1()
	check(1, 1, 0)
	if _, _, _, n, _, a, _ := s.activity.snapshot(); n != 0 || a != 0 {
		t.Fatal("inbound count leaked")
	}
	_, _, _, _, _, _, changed = s.activity.snapshot()
	directResponse()
	directResponse()
	select {
	case <-changed:
	default:
		t.Fatal("missing direct direction change")
	}
	if _, _, _, p, d, _, _ := s.activity.snapshot(); p != 0 || d != 1 {
		t.Fatalf("inbound proxy=%d direct=%d", p, d)
	}
	direct()
	directResponse()
	if _, _, _, _, d, _, _ := s.activity.snapshot(); d != 0 {
		t.Fatal("direct inbound leaked")
	}
	check(0, 1, 0)
	proxy2()
	check(0, 0, 0)
	req := httptest.NewRequest("GET", "/__debug/activity", nil)
	w := httptest.NewRecorder()
	s.handleActivity(w, req)
	if w.Code != 404 {
		t.Fatal("non-local access")
	}
}

func TestGatewayActivityUsesIngressAndTransport(t *testing.T) {
	srv := NewServer(profile.ProxyConfig{})
	type counts struct{ direct, agent int }
	observed := make(chan counts, 2)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		d, _, a, _, _, _, _ := srv.activity.snapshot()
		observed <- counts{d, a}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"id":"chatcmpl-1","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}`))
	}))
	defer upstream.Close()
	srv.ProfileLoader = func() (*profile.Store, error) {
		return &profile.Store{List: []profile.Profile{{Name: "Test", Kind: "api", BaseURL: upstream.URL + "/v1", APIKey: "test", Models: []profile.Model{{ID: "m", Model: "m", APIStyle: apistyle.OpenAIChat}}}}}, nil
	}
	for _, prefix := range []string{"", profile.AgentIngressPrefix} {
		req := httptest.NewRequest("POST", prefix+"/v1/chat/completions", strings.NewReader(`{"model":"test/m","messages":[{"role":"user","content":"hi"}]}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("User-Agent", "codex_cli_rs/1.0")
		rec := httptest.NewRecorder()
		srv.Server.Handler.ServeHTTP(rec, req)
		if rec.Code != 200 {
			t.Fatalf("%s: %d %s", prefix, rec.Code, rec.Body.String())
		}
		select {
		case got := <-observed:
			if got.direct != 1 || (got.agent == 1) != (prefix != "") {
				t.Fatalf("%s: %+v", prefix, got)
			}
		default:
			t.Fatal("missing upstream request")
		}
		d, p, a, pi, di, ai, _ := srv.activity.snapshot()
		if d+p+a+pi+di+ai != 0 {
			t.Fatal("activity leaked")
		}
	}
}

func TestProxiedActivityTracksResponse(t *testing.T) {
	var a routeActivity
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		d, p, _, pi, _, _, _ := a.snapshot()
		if d != 0 || p != 1 || pi != 0 {
			t.Errorf("unexpected pending counts: direct=%d proxy=%d inbound=%d", d, p, pi)
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer proxy.Close()
	req, err := http.NewRequest("GET", "http://test.invalid/model", nil)
	if err != nil {
		t.Fatal(err)
	}
	req, response, finish := a.observe(req)
	defer finish()
	resp, err := netproxy.ClientFor(proxy.URL, 0).Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	response()
	if _, p, _, pi, _, _, _ := a.snapshot(); p != 1 || pi != 1 {
		t.Fatal("expected proxied response")
	}
	finish()
	if _, p, _, pi, _, _, _ := a.snapshot(); p+pi != 0 {
		t.Fatal("proxied activity leaked")
	}
}
