package protocol

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
)

func TestDecisionOrderTypesAndBounds(t *testing.T) {
	body := []byte(`{"model":"alias","input":"a","questions":[
 {"type":"choice","name":"flag","instructions":"Flag?","choices":[{"value":false},{"value":true}]},
 {"type":"score","instructions":"Rate","levels":[{"label":"bad"},{"label":"good","description":"positive"}]}]}`)
	for _, dst := range []apistyle.Style{apistyle.SystemOne, apistyle.GeminiDecision} {
		encoded, ir, err := PrepareUpstreamRequest(apistyle.Decision, dst, body, PrepareOptions{Model: "wire"})
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(encoded), `"criteria":["bad","good: positive"]`) {
			t.Fatal(string(encoded))
		}
		reply := `{"model":"wire","answers":{"q1":{"type":"score","score":0.7,"confidence":0.7,"probabilities":{"1":0.7,"0":0.3}},"q0":{"type":"choice","choice":"false","confidence":0.8,"probabilities":{"true":0.2,"false":0.8}}}}`
		result, err := DecisionResponse(ir, dst, []byte(reply))
		if err != nil {
			t.Fatal(err)
		}
		var response struct{ Answers []map[string]any }
		if err := json.Unmarshal(result, &response); err != nil {
			t.Fatal(err)
		}
		if len(response.Answers) != 2 || response.Answers[0]["choice"] != false || response.Answers[0]["name"] != "flag" || response.Answers[1]["name"] != nil || response.Answers[1]["score"] != 0.7 || !strings.Contains(string(result), `"label":"good"`) {
			t.Fatal(string(result))
		}
		for _, bad := range []string{strings.ReplaceAll(reply, "false", "maybe"), strings.Replace(reply, "0.7", "2", 1), strings.Replace(reply, "0.2", "-0.2", 1), `{"answers":{}}`} {
			if _, err := DecisionResponse(ir, dst, []byte(bad)); err == nil {
				t.Errorf("accepted %s", bad)
			}
		}
	}
}

func TestDecisionNamedQuestions(t *testing.T) {
	for _, style := range []apistyle.Style{apistyle.GeminiDecision, apistyle.SystemOne} {
		body := []byte(`{"model":"alias","` + decisionInput(style) + `":"x","questions":{
 "team":{"type":"choice","instructions":"Route","criteria":{"dev":"bugs","ops":"other"}},
 "rank":{"type":"score","instructions":"Rate","criteria":["low","high"]}}}`)
		encoded, ir, err := PrepareUpstreamRequest(style, apistyle.Decision, body, PrepareOptions{})
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(encoded), `"levels":[{"label":"low"},{"label":"high"}]`) {
			t.Fatal(string(encoded))
		}
		reply := `{"answers":[{"type":"score","name":"rank","score":0.9,"confidence":0.9,"probabilities":[{"label":"high","value":1,"probability":0.9},{"label":"low","value":0,"probability":0.1}]},{"type":"choice","name":"team","choice":"ops","confidence":0.8,"probabilities":[{"value":"ops","probability":0.8},{"value":"dev","probability":0.2}]}],"usage":{"input_tokens":7,"output_tokens":0}}`
		result, err := DecisionResponse(ir, apistyle.Decision, []byte(reply))
		if err != nil {
			t.Fatal(err)
		}
		for _, want := range []string{`"legend":{"0":"low","1":"high"}`, `"choice":"ops"`, `"probabilities":{"dev":0.2,"ops":0.8}`, `input_tokens":7`} {
			if !strings.Contains(string(result), want) {
				t.Errorf("missing %s: %s", want, result)
			}
		}
	}
}

func TestDecisionNativeAndInvalid(t *testing.T) {
	native := `{"model":"alias","input":[{"role":"user","content":"x"}],"questions":[{"type":"predicate","instructions":"x?"}],"prompt_cache_options":{"mode":"auto"}}`
	encoded, _, err := PrepareUpstreamRequest(apistyle.Decision, apistyle.Decision, []byte(native), PrepareOptions{Model: "wire"})
	if err != nil || !strings.Contains(string(encoded), `"model":"wire"`) || !strings.Contains(string(encoded), "prompt_cache_options") {
		t.Fatal(string(encoded), err)
	}
	for _, bad := range []string{native, `{"model":"m","input":"x","questions":[]}`, `{"model":"m","input":"x","questions":[{"type":"predicate"}],"stream":true}`, `{"model":"m","input":"x","questions":[{"type":"choice","choices":[{"value":"a"},{"value":"a"}]}]}`} {
		if _, _, err := PrepareUpstreamRequest(apistyle.Decision, apistyle.SystemOne, []byte(bad), PrepareOptions{}); err == nil {
			t.Errorf("accepted %s", bad)
		}
	}
}
