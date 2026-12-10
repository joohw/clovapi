package proxy

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
)

func TestUnifiedGatewayRoutesByProviderSlugAndNestedModelID(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	var deepseekModel string
	deepseekSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]any
		_ = json.NewDecoder(r.Body).Decode(&payload)
		deepseekModel, _ = payload["model"].(string)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-ds","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"from-deepseek"},"finish_reason":"stop"}]}`))
	}))
	defer deepseekSrv.Close()

	var openrouterModel string
	openrouterSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]any
		_ = json.NewDecoder(r.Body).Decode(&payload)
		openrouterModel, _ = payload["model"].(string)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-or","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"from-openrouter"},"finish_reason":"stop"}]}`))
	}))
	defer openrouterSrv.Close()

	cfg := profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483}
	err := profile.SaveDesktop(&profile.Store{
		Proxy: cfg,
		List: []profile.Profile{
			{
				Name:    "DeepSeek",
				Kind:    "api",
				BaseURL: deepseekSrv.URL + "/v1",
				APIKey:  "sk-ds",
				Models: []profile.Model{
					{ID: "deepseek-chat", Model: "deepseek-chat", APIStyle: apistyle.OpenAIChat},
				},
			},
			{
				Name:    "OpenRouter",
				Kind:    "api",
				BaseURL: openrouterSrv.URL + "/v1",
				APIKey:  "sk-or",
				Models: []profile.Model{
					{ID: "anthropic/claude-sonnet-4", Model: "anthropic/claude-sonnet-4", APIStyle: apistyle.OpenAIChat},
				},
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	srv := NewServer(cfg)
	t.Cleanup(func() { _ = srv.CallLogs.Close() })

	// 1. Unified /v1/models lists both provider/model IDs including nested slashes.
	modelsReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:27483/v1/models", nil)
	modelsRec := httptest.NewRecorder()
	srv.handleProxy(modelsRec, modelsReq)
	if modelsRec.Code != http.StatusOK {
		t.Fatalf("GET /v1/models status = %d: %s", modelsRec.Code, modelsRec.Body.String())
	}
	var modelsResp struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(modelsRec.Body.Bytes(), &modelsResp); err != nil {
		t.Fatal(err)
	}
	gotIDs := make([]string, 0, len(modelsResp.Data))
	for _, item := range modelsResp.Data {
		gotIDs = append(gotIDs, item.ID)
	}
	if !strings.Contains(strings.Join(gotIDs, ","), "deepseek/deepseek-chat") ||
		!strings.Contains(strings.Join(gotIDs, ","), "openrouter/anthropic/claude-sonnet-4") {
		t.Fatalf("GET /v1/models ids = %v", gotIDs)
	}

	// 2. Unified /v1/chat/completions strips only the provider prefix and preserves nested slashes.
	reqBody := `{"model":"openrouter/anthropic/claude-sonnet-4","messages":[{"role":"user","content":"hi"}]}`
	chatReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27483/v1/chat/completions", bytes.NewBufferString(reqBody))
	chatReq.Header.Set("Content-Type", "application/json")
	chatRec := httptest.NewRecorder()
	srv.handleProxy(chatRec, chatReq)
	if chatRec.Code != http.StatusOK {
		t.Fatalf("POST /v1/chat/completions status = %d: %s", chatRec.Code, chatRec.Body.String())
	}
	if openrouterModel != "anthropic/claude-sonnet-4" {
		t.Fatalf("upstream model = %q, want %q", openrouterModel, "anthropic/claude-sonnet-4")
	}

	// 3. Bare model ID without provider prefix also routes to matching provider.
	bareReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27483/v1/chat/completions", bytes.NewBufferString(`{"model":"deepseek-chat","messages":[{"role":"user","content":"hi"}]}`))
	bareReq.Header.Set("Content-Type", "application/json")
	bareRec := httptest.NewRecorder()
	srv.handleProxy(bareRec, bareReq)
	if bareRec.Code != http.StatusOK {
		t.Fatalf("POST /v1/chat/completions bare status = %d: %s", bareRec.Code, bareRec.Body.String())
	}
	if deepseekModel != "deepseek-chat" {
		t.Fatalf("upstream deepseek model = %q, want %q", deepseekModel, "deepseek-chat")
	}
}

func TestUnifiedGatewayCrossProtocolFailover(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"error":{"message":"rate limited"}}`))
	}))
	defer primary.Close()

	var fallbackPath string
	fallback := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fallbackPath = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"msg_1","type":"message","role":"assistant","model":"claude-sonnet-4","content":[{"type":"text","text":"fallback-ok"}],"stop_reason":"end_turn","usage":{"input_tokens":5,"output_tokens":3}}`))
	}))
	defer fallback.Close()

	cfg := profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483}
	err := profile.SaveDesktop(&profile.Store{
		Proxy: cfg,
		List: []profile.Profile{
			{
				Name:    "OpenAI",
				Kind:    "api",
				BaseURL: primary.URL + "/v1",
				APIKey:  "sk-primary",
				Models: []profile.Model{
					{ID: "claude-sonnet-4", Model: "claude-sonnet-4", APIStyle: apistyle.OpenAIChat},
				},
			},
			{
				Name:    "Anthropic",
				Kind:    "api",
				BaseURL: fallback.URL,
				APIKey:  "sk-ant",
				Models: []profile.Model{
					{ID: "claude-sonnet-4", Model: "claude-sonnet-4", APIStyle: apistyle.Claude},
				},
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	srv := NewServer(cfg)
	t.Cleanup(func() { _ = srv.CallLogs.Close() })
	req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27483/v1/chat/completions", bytes.NewBufferString(`{"model":"claude-sonnet-4","messages":[{"role":"user","content":"hi"}]}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	srv.handleProxy(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("failover status = %d: %s", rec.Code, rec.Body.String())
	}
	if fallbackPath != "/v1/messages" {
		t.Fatalf("fallback upstream path = %q, want /v1/messages", fallbackPath)
	}
	if !strings.Contains(rec.Body.String(), "fallback-ok") {
		t.Fatalf("unexpected transcoded body: %s", rec.Body.String())
	}
}

func TestUnifiedGatewaySkipsDisabledRouteBackend(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	disabledSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatalf("disabled backend should not receive request")
	}))
	defer disabledSrv.Close()

	enabledSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-ok","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"enabled-ok"},"finish_reason":"stop"}]}`))
	}))
	defer enabledSrv.Close()

	disabled := false
	enabled := true
	cfg := profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483}
	err := profile.SaveDesktop(&profile.Store{
		Proxy: cfg,
		List: []profile.Profile{
			{
				Name:    "DeepSeek",
				Kind:    "api",
				BaseURL: disabledSrv.URL + "/v1",
				APIKey:  "sk-ds",
				Models:  []profile.Model{{ID: "shared-model", Model: "shared-model", APIStyle: apistyle.OpenAIChat}},
			},
			{
				Name:    "OpenRouter",
				Kind:    "api",
				BaseURL: enabledSrv.URL + "/v1",
				APIKey:  "sk-or",
				Models:  []profile.Model{{ID: "shared-model", Model: "shared-model", APIStyle: apistyle.OpenAIChat}},
			},
		},
		RouteBackends: []profile.RouteBackend{
			{
				ID:       profile.DerivedRouteBackendID("api", "DeepSeek", "deepseek", "shared-model"),
				Enabled:  &disabled,
				Priority: 1,
				Weight:   1,
			},
			{
				ID:       profile.DerivedRouteBackendID("api", "OpenRouter", "openrouter", "shared-model"),
				Enabled:  &enabled,
				Priority: 2,
				Weight:   1,
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	srv := NewServer(cfg)
	t.Cleanup(func() { _ = srv.CallLogs.Close() })

	// 1. /v1/models omits disabled deepseek/shared-model and keeps openrouter/shared-model.
	mReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:27483/v1/models", nil)
	mRec := httptest.NewRecorder()
	srv.handleProxy(mRec, mReq)
	if mRec.Code != http.StatusOK {
		t.Fatalf("GET /v1/models status = %d", mRec.Code)
	}
	if strings.Contains(mRec.Body.String(), "deepseek/shared-model") {
		t.Fatalf("disabled backend leaked into /v1/models: %s", mRec.Body.String())
	}
	if !strings.Contains(mRec.Body.String(), "openrouter/shared-model") {
		t.Fatalf("enabled backend missing from /v1/models: %s", mRec.Body.String())
	}

	// 2. Request routes directly to enabled OpenRouter backend and skips disabled DeepSeek backend.
	req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:27483/v1/chat/completions", bytes.NewBufferString(`{"model":"shared-model","messages":[{"role":"user","content":"hi"}]}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	srv.handleProxy(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "enabled-ok") {
		t.Fatalf("unexpected response: status=%d body=%s", rec.Code, rec.Body.String())
	}
}
