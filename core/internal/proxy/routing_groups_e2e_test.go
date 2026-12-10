package proxy

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
)

func TestRoutingGroupPriorityFailoverAndCooldown(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	var primaryHits atomic.Int32
	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		primaryHits.Add(1)
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"error":{"message":"rate limited"}}`))
	}))
	defer primary.Close()

	var secondaryHits atomic.Int32
	secondary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		secondaryHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-2","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"from-group-fallback"},"finish_reason":"stop"}]}`))
	}))
	defer secondary.Close()

	cfg := profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483}
	err := profile.SaveDesktop(&profile.Store{
		Proxy: cfg,
		List: []profile.Profile{
			{
				Name:    "Anthropic",
				Kind:    "api",
				BaseURL: primary.URL,
				APIKey:  "sk-ant",
				Models:  []profile.Model{{ID: "claude-sonnet-4-5", Model: "claude-sonnet-4-5", APIStyle: apistyle.Claude}},
			},
			{
				Name:    "DeepSeek",
				Kind:    "api",
				BaseURL: secondary.URL + "/v1",
				APIKey:  "sk-ds",
				Models:  []profile.Model{{ID: "deepseek-chat", Model: "deepseek-chat", APIStyle: apistyle.OpenAIChat}},
			},
		},
		RoutingGroups: []profile.RoutingGroup{
			{
				ID:       "coding",
				Name:     "Coding Pool",
				Strategy: profile.RoutingStrategyPriority,
				Enabled:  true,
				Members: []profile.RoutingGroupMember{
					{ProviderID: "anthropic", ModelID: "claude-sonnet-4-5", Enabled: true},
					{ProviderID: "deepseek", ModelID: "deepseek-chat", Enabled: true},
				},
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	srv := NewServer(cfg)
	t.Cleanup(func() { _ = srv.CallLogs.Close() })

	// 1. /v1/models lists group/coding
	mReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:27483/v1/models", nil)
	mRec := httptest.NewRecorder()
	srv.handleAggregateModels(mRec, mReq)
	if !strings.Contains(mRec.Body.String(), `"id":"group/coding"`) {
		t.Fatalf("expected group/coding in /v1/models, got %s", mRec.Body.String())
	}

	// 2. First request to group/coding hits primary (429), fails over to secondary (200), and puts primary on cooldown.
	req1 := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27483/v1/chat/completions", bytes.NewBufferString(`{"model":"group/coding","messages":[{"role":"user","content":"hi"}]}`))
	req1.Header.Set("Content-Type", "application/json")
	rec1 := httptest.NewRecorder()
	srv.handleProxy(rec1, req1)
	if rec1.Code != http.StatusOK || !strings.Contains(rec1.Body.String(), "from-group-fallback") {
		t.Fatalf("first request failed: status=%d body=%s", rec1.Code, rec1.Body.String())
	}
	if primaryHits.Load() != 1 || secondaryHits.Load() != 1 {
		t.Fatalf("unexpected hit counts after req1: primary=%d secondary=%d", primaryHits.Load(), secondaryHits.Load())
	}

	// 3. Second request (bare alias "coding") skips cooling primary and goes straight to secondary!
	req2 := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27483/v1/chat/completions", bytes.NewBufferString(`{"model":"coding","messages":[{"role":"user","content":"hi"}]}`))
	req2.Header.Set("Content-Type", "application/json")
	rec2 := httptest.NewRecorder()
	srv.handleProxy(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("second request failed: status=%d body=%s", rec2.Code, rec2.Body.String())
	}
	if primaryHits.Load() != 1 || secondaryHits.Load() != 2 {
		t.Fatalf("cooling primary should have been skipped: primary=%d secondary=%d", primaryHits.Load(), secondaryHits.Load())
	}

	// 4. Health snapshot reflects cooling & healthy backends.
	snap := srv.Health.Snapshot()
	var resp struct {
		OK       bool            `json:"ok"`
		Backends []BackendHealth `json:"backends"`
	}
	hRec := httptest.NewRecorder()
	srv.handleDebugRoutingHealth(hRec, httptest.NewRequest(http.MethodGet, "http://127.0.0.1:27483/__debug/routing-health", nil))
	if err := json.Unmarshal(hRec.Body.Bytes(), &resp); err != nil || !resp.OK || len(snap) < 2 {
		t.Fatalf("unexpected routing health snapshot: err=%v resp=%+v", err, resp)
	}
}

func TestRoutingGroupRoundRobinRotatesAcrossMembers(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	var hitsA, hitsB atomic.Int32
	srvA := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hitsA.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"a","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"A"},"finish_reason":"stop"}]}`))
	}))
	defer srvA.Close()

	srvB := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hitsB.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"b","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"B"},"finish_reason":"stop"}]}`))
	}))
	defer srvB.Close()

	cfg := profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483}
	err := profile.SaveDesktop(&profile.Store{
		Proxy: cfg,
		List: []profile.Profile{
			{Name: "ProviderA", Kind: "api", BaseURL: srvA.URL + "/v1", APIKey: "sk-a", Models: []profile.Model{{ID: "m1", Model: "m1", APIStyle: apistyle.OpenAIChat}}},
			{Name: "ProviderB", Kind: "api", BaseURL: srvB.URL + "/v1", APIKey: "sk-b", Models: []profile.Model{{ID: "m2", Model: "m2", APIStyle: apistyle.OpenAIChat}}},
		},
		RoutingGroups: []profile.RoutingGroup{
			{
				ID:       "balanced",
				Name:     "Balanced",
				Strategy: profile.RoutingStrategyRoundRobin,
				Enabled:  true,
				Members: []profile.RoutingGroupMember{
					{ProviderID: "providera", ModelID: "m1", Enabled: true},
					{ProviderID: "providerb", ModelID: "m2", Enabled: true},
				},
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	srv := NewServer(cfg)
	t.Cleanup(func() { _ = srv.CallLogs.Close() })

	for range 4 {
		req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27483/v1/chat/completions", bytes.NewBufferString(`{"model":"group/balanced","messages":[{"role":"user","content":"hi"}]}`))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		srv.handleProxy(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("round-robin request failed: %d %s", rec.Code, rec.Body.String())
		}
	}
	if hitsA.Load() != 2 || hitsB.Load() != 2 {
		t.Fatalf("expected 2/2 split in round_robin, got A=%d B=%d", hitsA.Load(), hitsB.Load())
	}
}
