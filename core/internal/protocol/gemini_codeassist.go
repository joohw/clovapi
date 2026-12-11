package protocol

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"github.com/clovapi/switcher/internal/apistyle"
)

// EncodeRequestGeminiCodeAssist builds a Cloud Code Assist v1internal envelope
// (`{model, project, request}`) from portable IR.
func EncodeRequestGeminiCodeAssist(ir Request, projectID string) ([]byte, error) {
	reqBody := map[string]any{}

	var sysTexts []string
	if ir.Meta != nil {
		if s := strings.TrimSpace(ir.Meta.System); s != "" {
			sysTexts = append(sysTexts, s)
		}
		if ins := strings.TrimSpace(ir.Meta.Instructions); ins != "" && ins != strings.TrimSpace(ir.Meta.System) {
			sysTexts = append(sysTexts, ins)
		}
	}

	callNames := map[string]string{}
	var contents []map[string]any
	appendTurn := func(role string, parts []map[string]any) {
		if len(parts) == 0 {
			return
		}
		if len(contents) > 0 && contents[len(contents)-1]["role"] == role {
			existing, _ := contents[len(contents)-1]["parts"].([]map[string]any)
			contents[len(contents)-1]["parts"] = append(existing, parts...)
			return
		}
		contents = append(contents, map[string]any{
			"role":  role,
			"parts": parts,
		})
	}

	if len(ir.InputSlots) > 0 {
		for _, slot := range ir.InputSlots {
			if slot.Message != nil {
				m := *slot.Message
				r := strings.ToLower(strings.TrimSpace(string(m.Role)))
				if r == string(RoleSystem) || r == "developer" {
					if t := strings.TrimSpace(m.Content); t != "" {
						sysTexts = append(sysTexts, t)
					}
					continue
				}
				if r == string(RoleTool) {
					name := strings.TrimSpace(m.Name)
					if name == "" {
						name = strings.TrimSpace(callNames[m.ToolCallID])
					}
					if name == "" {
						name = "tool"
					}
					appendTurn("user", []map[string]any{{
						"functionResponse": map[string]any{
							"name":     name,
							"response": map[string]any{"output": m.Content},
						},
					}})
					continue
				}
				role := "user"
				if r == string(RoleAssistant) || r == "model" {
					role = "model"
				}
				appendTurn(role, messagePartsForGemini(m))
			} else if slot.ToolCall != nil {
				tc := slot.ToolCall
				callNames[tc.ID] = tc.Name
				var args any
				if raw := strings.TrimSpace(tc.Arguments); raw != "" {
					_ = json.Unmarshal([]byte(raw), &args)
				}
				if args == nil {
					args = map[string]any{}
				}
				appendTurn("model", []map[string]any{{
					"functionCall": map[string]any{
						"name": tc.Name,
						"args": args,
					},
				}})
			} else if slot.ToolResult != nil {
				tr := slot.ToolResult
				name := strings.TrimSpace(callNames[tr.CallID])
				if name == "" {
					name = "tool"
				}
				appendTurn("user", []map[string]any{{
					"functionResponse": map[string]any{
						"name":     name,
						"response": map[string]any{"output": tr.Output},
					},
				}})
			}
		}
	} else {
		for _, m := range ir.Messages {
			r := strings.ToLower(strings.TrimSpace(string(m.Role)))
			if r == string(RoleSystem) || r == "developer" {
				if t := strings.TrimSpace(m.Content); t != "" {
					sysTexts = append(sysTexts, t)
				}
				continue
			}
			if r == string(RoleTool) {
				name := strings.TrimSpace(m.Name)
				if name == "" {
					name = "tool"
				}
				appendTurn("user", []map[string]any{{
					"functionResponse": map[string]any{
						"name":     name,
						"response": map[string]any{"output": m.Content},
					},
				}})
				continue
			}
			role := "user"
			if r == string(RoleAssistant) || r == "model" {
				role = "model"
			}
			appendTurn(role, messagePartsForGemini(m))
		}
	}

	if len(sysTexts) > 0 {
		reqBody["systemInstruction"] = map[string]any{
			"parts": []map[string]any{{"text": strings.Join(sysTexts, "\n\n")}},
		}
	}
	reqBody["contents"] = contents

	if len(ir.Tools) > 0 {
		decls := make([]map[string]any, 0, len(ir.Tools))
		for _, t := range ir.Tools {
			d := map[string]any{
				"name":        t.Name,
				"description": t.Description,
			}
			if len(t.Parameters) > 0 {
				d["parameters"] = t.Parameters
			}
			decls = append(decls, d)
		}
		reqBody["tools"] = []map[string]any{{"functionDeclarations": decls}}
	}

	genCfg := map[string]any{}
	if ir.Temperature != nil {
		genCfg["temperature"] = *ir.Temperature
	}
	if ir.MaxTokens != nil && *ir.MaxTokens > 0 {
		genCfg["maxOutputTokens"] = *ir.MaxTokens
	}
	if len(genCfg) > 0 {
		reqBody["generationConfig"] = genCfg
	}

	envelope := map[string]any{
		"model":   strings.TrimSpace(ir.Model),
		"request": reqBody,
	}
	if pid := strings.TrimSpace(projectID); pid != "" {
		envelope["project"] = pid
	}
	return json.Marshal(envelope)
}

func messagePartsForGemini(m Message) []map[string]any {
	if len(m.Parts) == 0 {
		if m.Content == "" {
			return nil
		}
		return []map[string]any{{"text": m.Content}}
	}
	out := make([]map[string]any, 0, len(m.Parts))
	for _, p := range m.Parts {
		switch p.Type {
		case "text":
			if p.Text != "" {
				out = append(out, map[string]any{"text": p.Text})
			}
		case "image":
			if p.Image != nil && p.Image.Data != "" {
				mt := strings.TrimSpace(p.Image.MediaType)
				if mt == "" {
					mt = "image/png"
				}
				out = append(out, map[string]any{
					"inlineData": map[string]any{
						"mimeType": mt,
						"data":     p.Image.Data,
					},
				})
			}
		}
	}
	return out
}

// DecodeGeminiCodeAssistResponse parses one Cloud Code Assist JSON envelope
// (`{response: {candidates: ...}}` or `{error: ...}`) into portable ResponseEvents.
func DecodeGeminiCodeAssistResponse(body []byte, includeStart, includeFinish bool, toolSeq *int) []ResponseEvent {
	raw, err := jsonDecodeMap(body)
	if err != nil {
		return []ResponseEvent{{Type: RespError, Message: err.Error(), Code: DecodeFailCode}}
	}
	if raw["error"] != nil {
		ep := envelopeError(raw["error"])
		if ep.message == "" {
			ep.message = "upstream error"
		}
		return []ResponseEvent{{Type: RespError, Message: ep.message, Code: ep.code}}
	}
	inner, _ := raw["response"].(map[string]any)
	if inner == nil {
		inner = raw
	}
	var events []ResponseEvent
	if includeStart {
		events = append(events, ResponseEvent{Type: RespMessageStart, Role: string(RoleAssistant)})
	}
	cands, _ := inner["candidates"].([]any)
	var finishReason string
	for _, c := range cands {
		cand, _ := c.(map[string]any)
		if cand == nil {
			continue
		}
		if fr := strings.TrimSpace(fmt.Sprint(cand["finishReason"])); fr != "" && fr != "<nil>" {
			finishReason = strings.ToLower(fr)
		}
		content, _ := cand["content"].(map[string]any)
		parts, _ := content["parts"].([]any)
		for _, p := range parts {
			part, _ := p.(map[string]any)
			if part == nil {
				continue
			}
			if txt, ok := part["text"].(string); ok && txt != "" {
				events = append(events, ResponseEvent{Type: RespTextDelta, Text: txt})
			}
			if fc, ok := part["functionCall"].(map[string]any); ok && fc != nil {
				name := strings.TrimSpace(fmt.Sprint(fc["name"]))
				if name != "" {
					seq := 1
					if toolSeq != nil {
						*toolSeq++
						seq = *toolSeq
					}
					argsJSON := "{}"
					if fc["args"] != nil {
						if b, mErr := json.Marshal(fc["args"]); mErr == nil {
							argsJSON = string(b)
						}
					}
					events = append(events, toolCallEvents(&ToolCall{
						ID:        fmt.Sprintf("call_gemini_%d", seq),
						Name:      name,
						Arguments: argsJSON,
					})...)
				}
			}
		}
	}
	if um, ok := inner["usageMetadata"].(map[string]any); ok && um != nil {
		inTok := int(numberFromAny(um["promptTokenCount"]))
		outTok := int(numberFromAny(um["candidatesTokenCount"]))
		if inTok > 0 || outTok > 0 {
			events = append(events, ResponseEvent{
				Type:         RespUsage,
				InputTokens:  inTok,
				OutputTokens: outTok,
			})
		}
	}
	if includeFinish || finishReason != "" {
		if finishReason == "" {
			finishReason = "stop"
		}
		events = append(events, ResponseEvent{Type: RespFinish, Reason: finishReason})
	}
	return events
}

// MaterializeGeminiCodeAssistNonStream turns a buffered Code Assist JSON or SSE
// body into portable ResponseEvents.
func MaterializeGeminiCodeAssistNonStream(status int, plain []byte) []ResponseEvent {
	if len(plain) == 0 {
		if status >= 400 {
			return []ResponseEvent{upstreamHTTPError(status)}
		}
		return []ResponseEvent{{Type: RespError, Message: "empty upstream response", Code: UpstreamErrorCode}}
	}
	if LooksLikeSSEWire(plain) {
		parseSt := SSEParseState{}
		var events []ResponseEvent
		started := false
		toolSeq := 0
		for _, rec := range AppendParse(plain, &parseSt) {
			events = append(events, decodeCodeAssistSSERecord(rec, &started, &toolSeq)...)
		}
		for _, rec := range FlushSSEParseState(&parseSt) {
			events = append(events, decodeCodeAssistSSERecord(rec, &started, &toolSeq)...)
		}
		if len(events) > 0 {
			return events
		}
	}
	ev := DecodeGeminiCodeAssistResponse(plain, true, true, new(int))
	if status >= 400 && len(ev) > 0 && ev[0].Type != RespError {
		return []ResponseEvent{{Type: RespError, Message: strings.TrimSpace(string(plain)), Code: UpstreamErrorCode}}
	}
	return ev
}

func decodeCodeAssistSSERecord(rec SSERecord, started *bool, toolSeq *int) []ResponseEvent {
	data := strings.TrimSpace(rec.Data)
	if data == "" || data == "[DONE]" {
		return nil
	}
	includeStart := !*started
	ev := DecodeGeminiCodeAssistResponse([]byte(data), includeStart, false, toolSeq)
	if len(ev) > 0 {
		*started = true
	}
	return ev
}

// TranscodeGeminiCodeAssistSSEToIngress reads Code Assist SSE chunks and writes
// transcoded SSE frames matching ingressStyle.
func TranscodeGeminiCodeAssistSSEToIngress(ctx context.Context, ingressStyle apistyle.Style, model string, r io.Reader, w io.Writer) error {
	enc := NewStreamIngressEncoder(ingressStyle)
	parseSt := SSEParseState{}
	started := false
	finished := false
	toolSeq := 0
	buf := make([]byte, 32*1024)
	br := bufio.NewReader(r)

	emit := func(ev ResponseEvent) bool {
		if ev.Type == RespMessageStart && strings.TrimSpace(ev.Model) == "" {
			ev.Model = model
		}
		if ev.Type == RespFinish {
			finished = true
		}
		chunks, done, err := enc.EncodeEvent(ev)
		if err != nil {
			return true
		}
		for _, ch := range chunks {
			if _, wErr := w.Write(ch); wErr != nil {
				return true
			}
		}
		if f, ok := w.(interface{ Flush() }); ok {
			f.Flush()
		}
		return done
	}

	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		n, err := br.Read(buf)
		if n > 0 {
			for _, rec := range AppendParse(buf[:n], &parseSt) {
				for _, ev := range decodeCodeAssistSSERecord(rec, &started, &toolSeq) {
					if emit(ev) {
						return nil
					}
				}
			}
		}
		if err != nil {
			if err == io.EOF {
				for _, rec := range FlushSSEParseState(&parseSt) {
					for _, ev := range decodeCodeAssistSSERecord(rec, &started, &toolSeq) {
						if emit(ev) {
							return nil
						}
					}
				}
				if started && !finished {
					emit(ResponseEvent{Type: RespFinish, Reason: "stop"})
				}
				if tail, fErr := enc.FinalizeDrain(); fErr == nil {
					for _, ch := range tail {
						_, _ = w.Write(ch)
					}
					if f, ok := w.(interface{ Flush() }); ok {
						f.Flush()
					}
				}
				return nil
			}
			return err
		}
	}
}

func numberFromAny(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case int:
		return float64(x)
	case int64:
		return float64(x)
	default:
		return 0
	}
}
