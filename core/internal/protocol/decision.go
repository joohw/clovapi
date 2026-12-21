package protocol

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"

	"github.com/clovapi/switcher/internal/apistyle"
)

// Decisions have bounded answers, not messages or token streams. Keep the
// original question order and values to invert the upstream mapping.
type decisionRequest struct {
	count     int
	style     apistyle.Style
	raw       map[string]json.RawMessage
	questions []decisionQuestion
}

type decisionQuestion struct {
	key          string
	Name         *string          `json:"name,omitempty"`
	Type         string           `json:"type"`
	Instructions string           `json:"instructions"`
	Choices      []decisionChoice `json:"choices,omitempty"`
	Levels       []decisionLevel  `json:"levels,omitempty"`
	Criteria     json.RawMessage  `json:"criteria,omitempty"`
}

type decisionChoice struct {
	Value       any    `json:"value"`
	Description string `json:"description,omitempty"`
}
type decisionLevel struct {
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
}

func decisionInput(s apistyle.Style) string {
	if s == apistyle.SystemOne {
		return "state"
	}
	return "input"
}

func decodeDecision(style apistyle.Style, body []byte) (Request, error) {
	d := &decisionRequest{style: style}
	if err := json.Unmarshal(body, &d.raw); err != nil {
		return Request{}, err
	}
	var model string
	if err := json.Unmarshal(d.raw["model"], &model); err != nil || strings.TrimSpace(model) == "" {
		return Request{}, fmt.Errorf("decision model is required")
	}
	if v := d.raw["stream"]; v != nil && string(v) != "false" {
		return Request{}, fmt.Errorf("decisions do not support streaming")
	}
	if v := d.raw[decisionInput(style)]; v == nil || string(v) == "null" {
		return Request{}, fmt.Errorf("missing decision %s", decisionInput(style))
	}
	var count int
	if style == apistyle.Decision {
		var qs []json.RawMessage
		if err := json.Unmarshal(d.raw["questions"], &qs); err == nil {
			count = len(qs)
		}
	} else {
		var qs map[string]json.RawMessage
		if err := json.Unmarshal(d.raw["questions"], &qs); err == nil {
			count = len(qs)
		}
	}
	if count == 0 {
		return Request{}, fmt.Errorf("invalid or empty decision questions for %s", style)
	}
	d.count = count
	return Request{Model: model, decision: d}, nil
}

func (d *decisionRequest) encode(dst apistyle.Style, model string) ([]byte, error) {
	if dst == d.style {
		d.raw["model"], _ = json.Marshal(model)
		delete(d.raw, "stream")
		return json.Marshal(d.raw)
	}
	for field, v := range d.raw {
		switch field {
		case "model", "questions", "stream", decisionInput(d.style):
		case "assets":
			if string(v) != "{}" && string(v) != "null" {
				return nil, fmt.Errorf("decision assets require native protocol")
			}
		default:
			return nil, fmt.Errorf("cannot translate decision field %q", field)
		}
	}
	input := d.raw[decisionInput(d.style)]
	if d.style == apistyle.Decision || dst == apistyle.Decision {
		// Structured message parts and media are provider specific.
		if input[0] != '"' {
			return nil, fmt.Errorf("cross-provider OpenAI decisions require text input")
		}
	}
	out := map[string]any{"model": model, decisionInput(dst): input}
	var questions []decisionQuestion
	decoder := json.NewDecoder(bytes.NewReader(d.raw["questions"]))
	decoder.DisallowUnknownFields()
	if d.style == apistyle.Decision {
		if err := decoder.Decode(&questions); err != nil {
			return nil, err
		}
		for i := range questions {
			questions[i].key = "q" + strconv.Itoa(i)
		}
	} else {
		var named map[string]decisionQuestion
		if err := decoder.Decode(&named); err != nil {
			return nil, err
		}
		keys := make([]string, 0, len(named))
		for key := range named {
			keys = append(keys, key)
		}
		sort.Strings(keys)
		for _, key := range keys {
			q := named[key]
			q.key = key
			q.Name = &key
			questions = append(questions, q)
		}
	}
	d.questions = questions
	named := make(map[string]decisionQuestion)
	ordered := make([]decisionQuestion, 0, len(questions))
	for _, q := range questions {
		translated, err := q.translate(d.style, dst)
		if err != nil {
			return nil, fmt.Errorf("question %s: %w", q.key, err)
		}
		if dst == apistyle.Decision {
			ordered = append(ordered, translated)
		} else {
			translated.Name = nil
			named[q.key] = translated
		}
	}
	if dst == apistyle.Decision {
		out["questions"] = ordered
	} else {
		out["questions"] = named
	}
	return json.Marshal(out)
}

func (q decisionQuestion) translate(src, dst apistyle.Style) (decisionQuestion, error) {
	var yesNo map[string]string
	if src == apistyle.Decision {
		switch q.Type {
		case "predicate":
			q.Type = "noul"
		case "choice":
			criteria := map[string]string{}
			for _, c := range q.Choices {
				switch c.Value.(type) {
				case string, bool:
				default:
					return q, fmt.Errorf("expected string or boolean choice")
				}
				k := fmt.Sprint(c.Value)
				if _, ok := criteria[k]; ok {
					return q, fmt.Errorf("duplicate choice key %q", k)
				}
				criteria[k] = c.Description
				if c.Description == "" {
					criteria[k] = k
				}
			}
			if len(criteria) < 2 {
				return q, fmt.Errorf("expected at least two choices")
			}
			q.Criteria, _ = json.Marshal(criteria)
			q.Choices = nil
		case "score":
			var criteria []string
			for _, l := range q.Levels {
				label := l.Label
				if l.Description != "" {
					label += ": " + l.Description
				}
				criteria = append(criteria, label)
			}
			if len(criteria) < 2 {
				return q, fmt.Errorf("expected at least two levels")
			}
			q.Criteria, _ = json.Marshal(criteria)
			q.Levels = nil
		default:
			return q, fmt.Errorf("unsupported decision type %q", q.Type)
		}
		return q, nil
	}
	switch q.Type {
	case "noul":
		if len(q.Criteria) > 0 {
			if err := json.Unmarshal(q.Criteria, &yesNo); err != nil {
				return q, err
			}
		}
		suffix := ""
		if src == apistyle.GeminiDecision {
			suffix = "_description"
		}
		yes, no := yesNo["true"+suffix], yesNo["false"+suffix]
		q.Criteria = nil
		if dst == apistyle.Decision {
			q.Type = "predicate"
			if yes != "" {
				q.Instructions += "\nTrue: " + yes
			}
			if no != "" {
				q.Instructions += "\nFalse: " + no
			}
		} else if yes != "" || no != "" {
			suffix = ""
			if dst == apistyle.GeminiDecision {
				suffix = "_description"
			}
			q.Criteria, _ = json.Marshal(map[string]string{"true" + suffix: yes, "false" + suffix: no})
		}
	case "choice":
		if dst != apistyle.Decision {
			return q, nil
		}
		var criteria map[string]string
		if json.Unmarshal(q.Criteria, &criteria) != nil || len(criteria) < 2 {
			return q, fmt.Errorf("expected choice criteria with text descriptions")
		}
		for key, desc := range criteria {
			q.Choices = append(q.Choices, decisionChoice{key, desc})
		}
		sort.Slice(q.Choices, func(i, j int) bool { return q.Choices[i].Value.(string) < q.Choices[j].Value.(string) })
		q.Criteria = nil
	case "score":
		if dst != apistyle.Decision {
			return q, nil
		}
		var criteria []string
		if json.Unmarshal(q.Criteria, &criteria) != nil || len(criteria) < 2 {
			return q, fmt.Errorf("expected at least two text score levels")
		}
		for _, label := range criteria {
			q.Levels = append(q.Levels, decisionLevel{Label: label})
		}
		q.Criteria = nil
	default:
		return q, fmt.Errorf("unsupported decision type %q", q.Type)
	}
	return q, nil
}

type decisionAnswer struct {
	Type          string          `json:"type"`
	Choice        any             `json:"choice"`
	Probability   *float64        `json:"probability"`
	Noul          *float64        `json:"noul"`
	Score         *float64        `json:"score"`
	Confidence    *float64        `json:"confidence"`
	Probabilities json.RawMessage `json:"probabilities"`
}
type decisionProbability struct {
	Value       any     `json:"value"`
	Label       string  `json:"label,omitempty"`
	Probability float64 `json:"probability"`
}

// DecisionResponse converts only successful non-streaming decision replies.
func DecisionResponse(ir Request, src apistyle.Style, body []byte) ([]byte, error) {
	d := ir.decision
	if d == nil {
		return nil, fmt.Errorf("missing decision request")
	}
	var reply struct {
		Answers json.RawMessage `json:"answers"`
		Usage   map[string]any  `json:"usage"`
		Model   string          `json:"model"`
	}
	if err := json.Unmarshal(body, &reply); err != nil {
		return nil, err
	}
	var list []decisionAnswer
	var named map[string]decisionAnswer
	var err error
	if src == apistyle.Decision {
		err = json.Unmarshal(reply.Answers, &list)
	} else {
		err = json.Unmarshal(reply.Answers, &named)
	}
	if err != nil || len(list)+len(named) != d.count {
		return nil, fmt.Errorf("invalid decision answers")
	}
	if src == d.style {
		return body, nil
	}
	if len(d.questions) != d.count {
		return nil, fmt.Errorf("decision answer count mismatch")
	}
	answers := map[string]any{}
	ordered := make([]any, 0, len(d.questions))
	for i, q := range d.questions {
		a := named[q.key]
		if src == apistyle.Decision {
			a = list[i]
		}
		result, err := q.answer(a, src, d.style)
		if err != nil {
			return nil, fmt.Errorf("answer %s: %w", q.key, err)
		}
		if d.style == apistyle.Decision {
			result["name"] = q.Name
			ordered = append(ordered, result)
		} else {
			answers[q.key] = result
		}
	}
	out := map[string]any{"answers": answers, "model": reply.Model}
	if reply.Model == "" {
		out["model"] = ir.Model
	}
	if d.style == apistyle.Decision {
		out["answers"] = ordered
	}
	if reply.Usage != nil {
		out["usage"] = decisionUsage(reply.Usage, src, d.style)
	}
	return json.Marshal(out)
}

func (q decisionQuestion) answer(a decisionAnswer, src, dst apistyle.Style) (map[string]any, error) {
	out := map[string]any{"type": q.Type}
	if q.Type == "predicate" || q.Type == "noul" {
		p := a.Noul
		if src == apistyle.Decision {
			p = a.Probability
		}
		if p == nil || *p < 0 || *p > 1 || (src == apistyle.Decision && a.Type != "predicate") || (src != apistyle.Decision && a.Type != "noul") {
			return nil, fmt.Errorf("invalid predicate response")
		}
		if dst == apistyle.Decision {
			out["probability"] = *p
		} else {
			out["noul"] = *p
			if dst == apistyle.GeminiDecision {
				if a.Confidence != nil {
					out["confidence"] = *a.Confidence
				} else {
					out["confidence"] = math.Max(*p, 1-*p)
				}
			}
		}
		return out, nil
	}
	if a.Type != q.Type || a.Confidence == nil || *a.Confidence < 0 || *a.Confidence > 1 {
		return nil, fmt.Errorf("missing or incompatible decision answer")
	}
	out["confidence"] = *a.Confidence
	probs := map[string]float64{}

	if src == apistyle.Decision {
		var values []decisionProbability
		if err := json.Unmarshal(a.Probabilities, &values); err != nil {
			return nil, err
		}
		for _, v := range values {
			k := fmt.Sprint(v.Value)
			if _, duplicate := probs[k]; duplicate {
				return nil, fmt.Errorf("duplicate probability value")
			}
			probs[k] = v.Probability
		}
	} else if err := json.Unmarshal(a.Probabilities, &probs); err != nil {
		return nil, err
	}
	if len(probs) == 0 {
		return nil, fmt.Errorf("missing probabilities")
	}
	for _, p := range probs {
		if p < 0 || p > 1 {
			return nil, fmt.Errorf("invalid probability")
		}
	}
	if a.Type == "choice" {
		choice, isString := a.Choice.(string)
		if _, ok := probs[choice]; !ok || !isString {
			return nil, fmt.Errorf("choice outside distribution")
		}
		out["choice"] = a.Choice
	} else {
		if a.Score == nil || *a.Score < 0 || *a.Score > float64(len(probs)-1) {
			return nil, fmt.Errorf("missing score")
		}
		out["score"] = *a.Score
	}
	if dst == apistyle.Decision {
		values := []decisionProbability{}
		for _, c := range q.Choices {
			k := fmt.Sprint(c.Value)
			p, ok := probs[k]
			if !ok {
				return nil, fmt.Errorf("missing choice probability")
			}
			if k == a.Choice {
				out["choice"] = c.Value
			}
			values = append(values, decisionProbability{Value: c.Value, Probability: p})
		}
		for i, l := range q.Levels {
			p, ok := probs[strconv.Itoa(i)]
			if !ok {
				return nil, fmt.Errorf("missing level probability")
			}
			values = append(values, decisionProbability{Value: i, Label: l.Label, Probability: p})
		}
		if len(values) != len(probs) {
			return nil, fmt.Errorf("unexpected decision options")
		}
		out["probabilities"] = values
	} else {
		out["probabilities"] = probs
		if a.Type == "score" {
			legend := map[string]string{}
			var levels []string
			if err := json.Unmarshal(q.Criteria, &levels); err != nil {
				return nil, err
			}
			if len(levels) != len(probs) {
				return nil, fmt.Errorf("score level count mismatch")
			}
			for i, label := range levels {
				key := strconv.Itoa(i)
				if _, ok := probs[key]; !ok {
					return nil, fmt.Errorf("missing level probability")
				}
				legend[key] = label
			}
			out["legend"] = legend
		} else {
			var choices map[string]json.RawMessage
			if err := json.Unmarshal(q.Criteria, &choices); err != nil {
				return nil, err
			}
			if len(choices) != len(probs) {
				return nil, fmt.Errorf("choice count mismatch")
			}
			for k := range probs {
				if _, ok := choices[k]; !ok {
					return nil, fmt.Errorf("unexpected choice")
				}
			}
		}
	}
	return out, nil
}

func decisionUsage(u map[string]any, src, dst apistyle.Style) map[string]any {
	prefix := ""
	if src == apistyle.GeminiDecision {
		prefix = "total_"
	}
	in, _ := u[prefix+"input_tokens"].(float64)
	output, _ := u[prefix+"output_tokens"].(float64)
	if dst == apistyle.GeminiDecision {
		return map[string]any{"total_input_tokens": in, "total_output_tokens": output, "total_tokens": in + output}
	}
	result := map[string]any{"input_tokens": in, "output_tokens": output}
	if dst == apistyle.Decision {
		result["total_tokens"] = in + output
		result["input_tokens_details"] = map[string]int{"cached_tokens": 0, "cache_write_tokens": 0}
		result["output_tokens_details"] = map[string]int{"reasoning_tokens": 0}
	}
	return result
}
