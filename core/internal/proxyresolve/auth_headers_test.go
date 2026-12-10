package proxyresolve_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/proxyresolve"
)

func TestUpstreamAuthHeadersClaudeVersusOAuth(t *testing.T) {
	api := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:  apistyle.Claude,
		APIKey: "secret",
	})
	if got := api.Get("x-api-key"); got != "secret" || api.Get("Authorization") != "" {
		t.Fatalf("api key scheme unexpected: %+v", api)
	}

	oauth := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:  apistyle.Claude,
		APIKey: "prefix sk-ant-oat token",
	})
	if got := oauth.Get("x-api-key"); got != "" {
		t.Fatal("oauth should not populate x-api-key")
	}
	if oauth.Get("Authorization") == "" || oauth.Get("anthropic-beta") == "" {
		t.Fatalf("oauth headers missing %+v", oauth)
	}
	if oauth.Get("x-app") != "cli" {
		t.Fatalf("generic oauth x-app = %q want cli", oauth.Get("x-app"))
	}

	sub := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:  apistyle.Claude,
		APIKey: "sk-ant-oat-test",
		Source: "subscription:claude-code",
		Stream: true,
	})
	if sub.Get("x-app") != "cli" {
		t.Fatalf("subscription x-app = %q want cli", sub.Get("x-app"))
	}
	if sub.Get("Accept") != "application/json" {
		t.Fatalf("subscription stream accept = %q want application/json", sub.Get("Accept"))
	}
	if sub.Get("user-agent") == "" {
		t.Fatal("missing claude-cli user-agent")
	}
	if sub.Get("x-stainless-lang") != "js" || sub.Get("x-stainless-runtime") != "node" {
		t.Fatalf("missing claude-code stainless headers: %+v", sub)
	}
	if got := sub.Get("anthropic-beta"); !containsToken(got, "claude-code-20250219") || containsToken(got, "oauth-2025-04-20") {
		t.Fatalf("unexpected oauth beta set: %q", got)
	}

	resp := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:  apistyle.OpenAIResponses,
		APIKey: "bear",
	})
	if resp.Get("Authorization") != "Bearer bear" || resp.Get("OpenAI-Beta") == "" || resp.Get("Accept") != "application/json" {
		t.Fatalf("responses extras missing: %+v", resp)
	}
}

func containsToken(s, token string) bool {
	for _, part := range strings.Split(s, ",") {
		if strings.TrimSpace(part) == token {
			return true
		}
	}
	return false
}

func TestUpstreamAuthHeadersCodexSubscriptionAccount(t *testing.T) {
	h := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:     apistyle.OpenAIResponses,
		APIKey:    "codex-token",
		Source:    "subscription:codex",
		AccountID: "acct-123",
	})
	if h.Get("chatgpt-account-id") != "acct-123" {
		t.Fatalf("chatgpt-account-id = %q", h.Get("chatgpt-account-id"))
	}
	if h.Get("Authorization") != "Bearer codex-token" {
		t.Fatalf("authorization = %q", h.Get("Authorization"))
	}
	if h.Get("Accept") != "text/event-stream" {
		t.Fatalf("accept = %q want text/event-stream", h.Get("Accept"))
	}
	if h.Get("Originator") != "codex_cli_rs" || !strings.HasPrefix(h.Get("User-Agent"), "codex_cli_rs/") {
		t.Fatalf("unexpected codex client identity headers: originator=%q ua=%q", h.Get("Originator"), h.Get("User-Agent"))
	}
}

func TestUpstreamAuthHeadersClientEmulationAndPassthrough(t *testing.T) {
	clientHdr := http.Header{}
	clientHdr.Set("User-Agent", "Cursor/1.0")
	clientHdr.Set("HTTP-Referer", "https://cursor.com")
	clientHdr.Set("Authorization", "Bearer client-secret-should-not-leak")
	clientHdr.Set("anthropic-beta", "custom-beta-2026")

	// OpenCode gateway gets opencode user-agent rather than client UA.
	oc := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:         apistyle.OpenAIChat,
		APIKey:        "oc-key",
		UpstreamURL:   "https://opencode.ai/inference/go/openai/v1/chat/completions",
		ClientHeaders: clientHdr,
	})
	if oc.Get("User-Agent") != "opencode/1.0" || oc.Get("x-opencode-client") != "cli" {
		t.Fatalf("expected opencode client headers, got %+v", oc)
	}

	// Standard API vendor safely forwards non-secret client headers.
	or := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:         apistyle.OpenAIChat,
		APIKey:        "sk-or",
		UpstreamURL:   "https://openrouter.ai/api/v1/chat/completions",
		ClientHeaders: clientHdr,
	})
	if or.Get("User-Agent") != "Cursor/1.0" || or.Get("HTTP-Referer") != "https://cursor.com" {
		t.Fatalf("expected passthrough UA & referer, got %+v", or)
	}
	if or.Get("Authorization") != "Bearer sk-or" {
		t.Fatalf("client Authorization leaked or missing upstream key: %q", or.Get("Authorization"))
	}

	// Claude OAuth merges extra anthropic-beta flags without dropping required OAuth betas.
	cl := proxyresolve.UpstreamAuthHeaders(proxyresolve.UpstreamAuth{
		Style:         apistyle.Claude,
		APIKey:        "sk-ant-oat-test",
		Source:        "subscription:claude-code",
		ClientHeaders: clientHdr,
	})
	if !containsToken(cl.Get("anthropic-beta"), "custom-beta-2026") || !containsToken(cl.Get("anthropic-beta"), "claude-code-20250219") {
		t.Fatalf("expected merged anthropic-beta, got %q", cl.Get("anthropic-beta"))
	}
}
