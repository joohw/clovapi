package protocol

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
)

func TestEncodeAndDecodeGeminiCodeAssist(t *testing.T) {
	ir := Request{
		Model: "gemini-2.5-pro",
		Messages: []Message{
			{Role: RoleSystem, Content: "Be concise."},
			{Role: RoleUser, Content: "Hi"},
		},
		Tools: []Tool{{
			Name:        "lookup",
			Description: "Look up data",
			Parameters:  map[string]any{"type": "object"},
		}},
		Stream: true,
	}
	encoded, err := EncodeRequestGeminiCodeAssist(ir, "projects/demo-123")
	if err != nil {
		t.Fatal(err)
	}
	var env map[string]any
	if err := json.Unmarshal(encoded, &env); err != nil {
		t.Fatal(err)
	}
	if env["model"] != "gemini-2.5-pro" || env["project"] != "projects/demo-123" {
		t.Fatalf("unexpected envelope: %+v", env)
	}
	reqObj, _ := env["request"].(map[string]any)
	if reqObj["systemInstruction"] == nil || reqObj["contents"] == nil || reqObj["tools"] == nil {
		t.Fatalf("missing request fields: %+v", reqObj)
	}

	sse := "data: {\"response\":{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"Hello \"}]}}]}}\n\n" +
		"data: {\"response\":{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"world\"}]},\"finishReason\":\"STOP\"}],\"usageMetadata\":{\"promptTokenCount\":3,\"candidatesTokenCount\":2}}}\n\n"
	var out bytes.Buffer
	if err := TranscodeGeminiCodeAssistSSEToIngress(context.Background(), apistyle.OpenAIChat, "gemini-2.5-pro", strings.NewReader(sse), &out); err != nil {
		t.Fatal(err)
	}
	text := out.String()
	if !strings.Contains(text, "Hello ") || !strings.Contains(text, "world") || !strings.Contains(text, "[DONE]") {
		t.Fatalf("unexpected transcoded SSE:\n%s", text)
	}
}
