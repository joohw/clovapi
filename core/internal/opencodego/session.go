package opencodego

import (
	"crypto/hmac"
	"crypto/sha256"
	"fmt"
	"net/http"
	"strings"

	"github.com/clovapi/switcher/internal/protocol"
	"github.com/google/uuid"
)

// ApplySession adds routing context only to OpenCode Go inference calls.
func ApplySession(req *http.Request, client http.Header, messages []protocol.Message) {
	if !strings.EqualFold(req.URL.Hostname(), "opencode.ai") || !strings.HasPrefix(req.URL.Path, "/inference/go/") {
		return
	}
	const header = "X-Opencode-Session"
	for _, name := range []string{header, "Session_id", "X-Claude-Code-Session-Id", "X-Session-Id", "Session-Id"} {
		if id := strings.TrimSpace(client.Get(name)); id != "" {
			req.Header.Set(header, id)
			return
		}
	}
	// Stateless clients replay the opening turn. Scope its digest to the upstream
	// credential so the header neither exposes the prompt nor links accounts.
	for _, m := range messages {
		if m.Role == "user" && m.Content != "" {
			key := req.Header.Get("Authorization") + req.Header.Get("X-Api-Key")
			mac := hmac.New(sha256.New, []byte(key))
			mac.Write([]byte(m.Content))
			req.Header.Set(header, fmt.Sprintf("%x", mac.Sum(nil)[:16]))
			return
		}
	}
	// Probes have no prior conversation.
	req.Header.Set(header, uuid.NewString())
}
