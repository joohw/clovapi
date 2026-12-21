package opencodego

import (
	"github.com/clovapi/switcher/internal/protocol"
	"net/http"
	"testing"
)

func TestSession(t *testing.T) {
	const endpoint = "https://opencode.ai/inference/go/openai/v1/chat/completions"
	get := func(url string, h http.Header, msgs ...protocol.Message) string {
		r, _ := http.NewRequest("POST", url, nil)
		r.Header.Set("Authorization", "Bearer test")
		ApplySession(r, h, msgs)
		return r.Header.Get("x-opencode-session")
	}
	for _, k := range []string{"x-opencode-session", "session_id", "x-claude-code-session-id"} {
		h := http.Header{}
		h.Set(k, "conversation")
		if get(endpoint, h) != "conversation" {
			t.Fatal(k)
		}
		for _, url := range []string{"https://opencode.ai/zen/v1", "https://opencode.ai.example/inference/go/v1"} {
			if get(url, h) != "" {
				t.Fatal(url)
			}
		}
	}
	a := protocol.Message{Role: "user", Content: "one"}
	b := protocol.Message{Role: "user", Content: "two"}
	id := get(endpoint, nil, a)
	if id == "" || id != get(endpoint, nil, a, b) || id == get(endpoint, nil, b) {
		t.Fatal("unstable conversation")
	}
	if get(endpoint, nil) == "" || get(endpoint, nil) == get(endpoint, nil) {
		t.Fatal("probe IDs")
	}
}
