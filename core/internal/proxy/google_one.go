package proxy

import (
	"errors"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/agents"
	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/protocol"
	"github.com/clovapi/switcher/internal/proxyresolve"
)

// Only local clients may delegate tasks to a signed-in desktop agent, even
// when the regular gateway listens on the LAN.
func localAgentRequest(r *http.Request) bool {
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	host, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		host = strings.Trim(r.Host, "[]")
	}
	return net.ParseIP(ip).IsLoopback() && (net.ParseIP(host).IsLoopback() || strings.EqualFold(host, "localhost")) &&
		r.Header.Get("Origin") == "" && r.Header.Get("X-Forwarded-For") == "" && r.Header.Get("Forwarded") == ""
}

// The client supplies context and one task. agy runs the full turn itself.
func googleOneTaskText(ir protocol.Request) (string, error) {
	unsupported := errors.New("agy accepts text tasks only, without client tools or attachments")
	if len(ir.Tools) > 0 {
		return "", unsupported
	}
	for _, slot := range ir.InputSlots {
		if slot.ToolCall != nil || slot.ToolResult != nil || slot.Extension != nil {
			return "", unsupported
		}
	}
	var context strings.Builder
	if ir.Meta != nil {
		for _, instruction := range []string{ir.Meta.System, ir.Meta.Instructions} {
			if instruction != "" {
				context.WriteString(instruction + "\n\n")
			}
		}
	}
	for i, m := range ir.Messages {
		for _, part := range m.Parts {
			if part.Type != "text" {
				return "", unsupported
			}
		}
		if m.Role == protocol.RoleTool {
			return "", unsupported
		}
		if i == len(ir.Messages)-1 && m.Role == protocol.RoleUser && strings.TrimSpace(m.Content) != "" {
			if context.Len() > 0 {
				context.WriteString("Current task:\n")
			}
			context.WriteString(m.Content)
			return context.String(), nil
		}
		context.WriteString(string(m.Role) + ": " + m.Content + "\n\n")
	}
	return "", errors.New("a final user text task is required")
}

func (s *Server) tryGoogleOne(w http.ResponseWriter, r *http.Request, route proxyresolve.ForwardRoute, body []byte, reset int64, canRetry bool) bool {
	log := requestLog(r.Context())
	log.endAttempt()
	log.attempt(route)
	log.path = "agy"
	fail := func(code int, msg string) bool {
		log.upstream = code
		if canRetry && (isRetryableRouteStatus(code) || code == http.StatusConflict) {
			return false
		}
		writeJSON(w, code, map[string]any{"error": map[string]string{"message": msg, "type": "agent_error"}})
		return true
	}
	if !localAgentRequest(r) {
		return fail(http.StatusForbidden, "Google One tasks are available only on localhost")
	}
	if r.Method != http.MethodPost || route.IngressStyle == apistyle.Gemini {
		return fail(http.StatusBadRequest, "use POST /v1/chat/completions, /v1/responses or /v1/messages for an agy task")
	}
	ir, err := protocol.DecodeRequestForStyle(route.IngressStyle, body)
	if err != nil {
		return fail(http.StatusBadRequest, "invalid task request")
	}
	task, err := googleOneTaskText(ir)
	if err != nil {
		return fail(http.StatusBadRequest, err.Error())
	}
	log.streamed = ir.Stream
	if wait := reset - time.Now().Unix(); wait > 0 {
		if !canRetry {
			w.Header().Set("Retry-After", strconv.FormatInt(wait, 10))
		}
		return fail(http.StatusTooManyRequests, agents.ErrGoogleOneQuota.Error()+" until "+time.Unix(reset, 0).UTC().Format(time.RFC3339))
	}
	select {
	case s.googleOneSlots <- struct{}{}:
		defer func() { <-s.googleOneSlots }()
	default:
		return fail(http.StatusServiceUnavailable, "Antigravity CLI is busy")
	}
	log.stage = "agent_task"
	agent, _ := r.Context().Value(agentIngressKey{}).(bool)
	received, finish := s.activity.begin(false, agent)
	defer finish()
	start := protocol.ResponseEvent{Type: protocol.RespMessageStart, Role: "assistant", Model: ir.Model}
	var enc *protocol.StreamIngressEncoder
	write := func(chunks [][]byte) error {
		for _, chunk := range chunks {
			if _, err := w.Write(chunk); err != nil {
				return err
			}
		}
		return http.NewResponseController(w).Flush()
	}
	emit := func(event protocol.ResponseEvent) error {
		chunks, _, err := enc.EncodeEvent(event)
		if err != nil {
			return err
		}
		return write(chunks)
	}
	var delta func(string) error
	if ir.Stream {
		delta = func(text string) error {
			if enc == nil {
				received()
				w.Header().Set("Content-Type", "text/event-stream")
				w.Header().Set("Cache-Control", "no-cache")
				enc = protocol.NewStreamIngressEncoder(route.IngressStyle)
				if err := emit(start); err != nil {
					return err
				}
			}
			return emit(protocol.ResponseEvent{Type: protocol.RespTextDelta, Text: text})
		}
	}
	result, err := s.googleOneTask(r.Context(), route.EffectiveModel, task, delta)
	if r.Context().Err() != nil {
		return true
	}
	if err != nil {
		code, msg := http.StatusBadGateway, "Antigravity CLI failed to complete the task"
		switch {
		case errors.Is(err, agents.ErrGoogleOneLogin):
			code, msg = http.StatusConflict, err.Error()
		case errors.Is(err, agents.ErrGoogleOneQuota):
			code, msg = http.StatusTooManyRequests, err.Error()
		}
		if enc != nil {
			_ = emit(protocol.ResponseEvent{Type: protocol.RespError, Message: msg, Code: "agent_error"})
			return true
		}
		return fail(code, msg)
	}
	received()
	u := result.Usage
	usage := protocol.ResponseEvent{Type: protocol.RespUsage, InputTokens: u.Input, OutputTokens: u.Output, ReasoningTokens: u.Thinking, HasReasoningTokens: u.Thinking > 0, CachedTokens: u.Cached, HasCachedTokens: u.Cached > 0}
	end := protocol.ResponseEvent{Type: protocol.RespFinish, Reason: "stop"}
	if ir.Stream {
		if enc == nil && delta(result.Response) != nil {
			return true
		}
		if emit(usage) != nil || emit(end) != nil {
			return true
		}
		tail, err := enc.FinalizeDrain()
		if err != nil || write(tail) != nil {
			return true
		}
	} else {
		out, err := protocol.EncodeNonStreamJSONResponseForStyle(route.IngressStyle, []protocol.ResponseEvent{start, {Type: protocol.RespTextDelta, Text: result.Response}, usage, end})
		if err != nil {
			return fail(http.StatusInternalServerError, "failed to encode agy result")
		}
		w.Header().Set("Content-Type", "application/json")
		if _, err = w.Write(out); err != nil {
			return true
		}
	}
	log.stage = "response"
	return true
}
