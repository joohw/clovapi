package apistyle

import (
	"fmt"
	"strings"
)

// Style is how the upstream HTTP API is spoken when probing or applying config.
type Style string

const (
	Decision        Style = "decision"
	GeminiDecision  Style = "gemini-decision"
	SystemOne       Style = "systemone"
	Claude          Style = "message"   // POST .../v1/messages (Anthropic Messages)
	OpenAIChat      Style = "chat"      // POST .../v1/chat/completions
	OpenAIResponses Style = "responses" // POST .../v1/responses (Codex wire_api)
	Gemini          Style = "gemini"
)

func (s Style) IsDecision() bool {
	return s == Decision || s == GeminiDecision || s == SystemOne
}

// Parse accepts canonical styles plus legacy aliases.
func Parse(s string) (Style, error) {
	s = strings.ToLower(strings.TrimSpace(s))
	switch s {
	case string(Decision), string(GeminiDecision), string(SystemOne):
		return Style(s), nil
	case string(Claude):
		return Claude, nil
	case "claude", "anthropic", "messages":
		return Claude, nil
	case string(OpenAIChat):
		return OpenAIChat, nil
	case "openai-chat":
		return OpenAIChat, nil
	case string(OpenAIResponses):
		return OpenAIResponses, nil
	case "openai", "openai-responses":
		return OpenAIResponses, nil
	case string(Gemini):
		return Gemini, nil
	default:
		return "", fmt.Errorf("unknown api style %q (want chat|responses|message|gemini|decision|gemini-decision|systemone; legacy aliases: openai-chat|openai-responses|claude|openai)", s)
	}
}

func (s Style) String() string { return string(s) }

// All lists styles shown in help / matrices (stable order).
func All() []Style {
	return []Style{OpenAIChat, OpenAIResponses, Claude, Gemini, Decision, GeminiDecision, SystemOne}
}
