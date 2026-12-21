package proxyresolve

import (
	"net/http"
	"strings"

	"github.com/clovapi/switcher/internal/apistyle"
)

const (
	claudeOAuthUserAgent = "claude-cli/2.1.126 (external, cli)"
	claudeOAuthBeta      = "claude-code-20250219,interleaved-thinking-2025-05-14,redact-thinking-2026-02-12,context-management-2025-06-27,prompt-caching-scope-2026-01-05,advisor-tool-2026-03-01,effort-2025-11-24"
	codexCLIOriginator   = "codex_cli_rs"
	codexCLIUserAgent    = "codex_cli_rs/0.104.0"
	openCodeUserAgent    = "opencode/1.0"
)

// UpstreamAuth carries outbound credential metadata and client header context for upstream HTTP calls.
type UpstreamAuth struct {
	Style         apistyle.Style
	APIKey        string
	Source        string // e.g. subscription:codex, subscription:claude-code
	AccountID     string // ChatGPT account id for Codex subscription upstream
	Stream        bool   // upstream request uses stream:true
	UpstreamURL   string
	ClientHeaders http.Header
}

// UpstreamAuthHeaders constructs provider auth headers and normalizes client
// identification / header passthrough for subscriptions, client-gated gateways,
// and standard API providers.
func UpstreamAuthHeaders(a UpstreamAuth) http.Header {
	h := http.Header{}
	key := strings.TrimSpace(a.APIKey)
	isOpenCode := strings.Contains(strings.ToLower(strings.TrimSpace(a.UpstreamURL)), "opencode.ai")

	switch a.Style {
	case apistyle.GeminiDecision:
		h.Set("x-goog-api-key", key)
	case apistyle.Claude:
		if key != "" && LooksLikeClaudeOAuthToken(key) {
			h.Set("Authorization", "Bearer "+key)
			h.Set("anthropic-version", "2023-06-01")
			h.Set("anthropic-beta", mergeCommaHeaderTokens(claudeOAuthBeta, a.ClientHeaders.Get("anthropic-beta")))
			h.Set("anthropic-dangerous-direct-browser-access", "true")
			h.Set("user-agent", claudeOAuthUserAgent)
			h.Set("x-app", "cli")
			h.Set("x-stainless-arch", "arm64")
			h.Set("x-stainless-lang", "js")
			h.Set("x-stainless-os", "MacOS")
			h.Set("x-stainless-package-version", "0.81.0")
			h.Set("x-stainless-retry-count", "0")
			h.Set("x-stainless-runtime", "node")
			h.Set("x-stainless-runtime-version", "v24.3.0")
			h.Set("x-stainless-timeout", "600")
			h.Set("Accept", "application/json")
			return h
		}
		if key != "" {
			h.Set("x-api-key", key)
		}
		h.Set("anthropic-version", "2023-06-01")
		if beta := strings.TrimSpace(a.ClientHeaders.Get("anthropic-beta")); beta != "" {
			h.Set("anthropic-beta", beta)
		}
	case apistyle.OpenAIResponses:
		if key != "" {
			h.Set("Authorization", "Bearer "+key)
		}
		h.Set("OpenAI-Beta", "responses=experimental")
		if strings.TrimSpace(a.Source) == "subscription:codex" {
			h.Set("Originator", codexCLIOriginator)
			h.Set("User-Agent", codexCLIUserAgent)
			if accountID := strings.TrimSpace(a.AccountID); accountID != "" {
				h.Set("chatgpt-account-id", accountID)
			}
			// Codex subscription upstream streams SSE for Responses requests.
			h.Set("Accept", "text/event-stream")
			return h
		}
		h.Set("Originator", "clovapi")
		// Negotiate structured responses; streamed upstream bodies are decoded and transcoded by the relay when ingress requests stream:true.
		h.Set("Accept", "application/json")
	default:
		if key != "" {
			h.Set("Authorization", "Bearer "+key)
		}
		if strings.TrimSpace(a.Source) == "subscription:copilot" {
			h.Set("Copilot-Integration-Id", "vscode-chat")
			h.Set("Editor-Version", "vscode/1.99.3")
			h.Set("Editor-Plugin-Version", "copilot-chat/0.26.7")
			h.Set("User-Agent", "GitHubCopilotChat/0.26.7")
			h.Set("Openai-Intent", "conversation-panel")
			return h
		}
	}

	if isOpenCode {
		h.Set("User-Agent", openCodeUserAgent)
		h.Set("x-opencode-client", "cli")
		return h
	}

	applySafePassthroughHeaders(h, a.ClientHeaders)
	return h
}

var safePassthroughHeaderNames = []string{
	"User-Agent",
	"X-Request-Id",
	"HTTP-Referer",
	"X-Title",
}

func applySafePassthroughHeaders(dst, src http.Header) {
	if len(src) == 0 {
		return
	}
	for _, name := range safePassthroughHeaderNames {
		if dst.Get(name) != "" {
			continue
		}
		if val := strings.TrimSpace(src.Get(name)); val != "" {
			dst.Set(name, val)
		}
	}
}

func mergeCommaHeaderTokens(base, extra string) string {
	seen := map[string]bool{}
	var out []string
	for _, raw := range []string{base, extra} {
		for _, part := range strings.Split(raw, ",") {
			token := strings.TrimSpace(part)
			if token == "" {
				continue
			}
			lower := strings.ToLower(token)
			if seen[lower] {
				continue
			}
			seen[lower] = true
			out = append(out, token)
		}
	}
	return strings.Join(out, ",")
}
