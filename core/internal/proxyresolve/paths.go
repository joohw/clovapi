package proxyresolve

import (
	"strings"

	"github.com/clovapi/switcher/internal/apistyle"
)

// UpstreamPathSuffix returns the ingress-stripped upstream HTTP path for a
// resolved route. Subscription-specific endpoints belong with proxy routing,
// not the protocol IR/transcoding package.
func UpstreamPathSuffix(egress apistyle.Style, upstreamSource string) string {
	switch strings.TrimSpace(upstreamSource) {
	case "subscription:codex":
		return "/codex/responses"
	case "subscription:gemini-cli":
		return "/v1internal:generateContent"
	case "subscription:copilot":
		return "/chat/completions"
	}
	switch egress {
	case apistyle.Decision:
		return "/decisions"
	case apistyle.GeminiDecision:
		return "/v1beta/decisions"
	case apistyle.SystemOne:
		return "/systemone"
	case apistyle.Claude:
		return "/messages"
	case apistyle.OpenAIResponses:
		return "/responses"
	default:
		return "/chat/completions"
	}
}
