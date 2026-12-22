package agents

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

func TestAgyStreamOnlyForwardsResponseDeltas(t *testing.T) {
	input := `{"event":"init","init":{"cwd":"private"}}
{"event":"step_update","step_update":{"step_type":"tool","text_delta":"private"}}
{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"hel"}}
{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"lo"}}
{"event":"result","result":{"status":"SUCCESS","response":"hello","usage":{"input_tokens":11,"output_tokens":2}}}`
	var text strings.Builder
	result, err := readAgyTask(strings.NewReader(input), func(part string) error { _, err := text.WriteString(part); return err })
	if err != nil || text.String() != "hello" || result.Response != "hello" || result.Usage.Input != 11 || result.Usage.Output != 2 {
		t.Fatalf("got %+v %s %v", result, text.String(), err)
	}
	stop := errors.New("client gone")
	if _, err = readAgyTask(strings.NewReader(input), func(string) error { return stop }); !errors.Is(err, stop) {
		t.Fatal(err)
	}
	if _, err = readAgyTask(strings.NewReader(`{"event":"result","result":{"status":"ERROR","error":"quota exhausted for test@example.com"}}`), nil); !errors.Is(err, ErrGoogleOneQuota) {
		t.Fatal(err)
	}
	if _, err = readAgyTask(strings.NewReader(`{"event":"init"}`), nil); err == nil {
		t.Fatal("accepted truncated stream")
	}
}

func TestAgyRequiresPersonalGoogleSignIn(t *testing.T) {
	for _, tc := range []struct{ output, state, email string }{
		{"Signed in as Person@gmail.com (Google OAuth).\r\n", "signed-in", "person@gmail.com"},
		{"Signed in as user@googlemail.com (Google OAuth).", "signed-in", "user@googlemail.com"},
		{"Signed in via Gemini API key (GEMINI_API_KEY).", "other", ""},
		{"Signed in as employee@company.example (Google OAuth).", "other", ""},
		{"Signed in as user@gmail.com.example (Google OAuth).", "other", ""},
		{"Signed in as user@gmail.com (Enterprise).", "other", ""},
	} {
		status, err := parseAgyLogin([]byte(tc.output), nil)
		if err != nil || status.State != tc.state || status.Email != tc.email {
			t.Errorf("%q: got %+v, %v", tc.output, status, err)
		}
	}
	if _, err := parseAgyLogin(nil, errors.New("unexpected failure")); err == nil {
		t.Fatal("ignored CLI failure")
	}
}

func TestGeminiModelsKeepsDistinctEfforts(t *testing.T) {
	data := "gemini-4-neon-high\tGemini Neon (High)\r\n" +
		"claude-opus\tClaude\n" +
		"gemini-4-neon-xhigh\tGemini Neon (XHigh)\n" +
		"gemini-4-neon-high\tDuplicate\n" +
		"gemini-invalid id\tInvalid\n" +
		"gemini-missing-label\n" +
		"gemini-pro-orchestrator\tOrchestrator (Carbon)"
	want := []GeminiModel{
		{ID: "gemini-4-neon-high", Label: "Gemini Neon (High)"},
		{ID: "gemini-4-neon-xhigh", Label: "Gemini Neon (XHigh)"},
		{ID: "gemini-pro-orchestrator", Label: "Orchestrator (Carbon)"},
	}
	if got := geminiModels([]byte(data)); !slices.Equal(got, want) {
		t.Fatalf("unexpected Gemini options: %+v", got)
	}
}

func TestGeminiQuotaFiltersOtherFamiliesAndInvalidBuckets(t *testing.T) {
	data := []byte(`{"status":"SUCCESS","command":{"data":{"groups":[
		{"buckets":[{"id":"3p-weekly","window":"weekly","remaining_fraction":0.7}]},
		{"buckets":[
			{"id":"gemini-weekly","window":"weekly","remaining_fraction":0.75,"reset_time":"2026-12-23T00:00:00Z"},
			{"id":"gemini-5h","window":"5h","remaining_fraction":0},
			{"id":"gemini-unknown","window":"weekly"},
			{"id":"gemini-invalid","window":"5h","remaining_fraction":2}
		]}
	]}}}`)
	got := geminiQuota(data)
	if len(got) != 2 || got[0].Name != "weekly_limit" || got[0].Utilization != 25 ||
		got[0].ResetsAt != "2026-12-23T00:00:00Z" || got[1].Name != "five_hour" || got[1].Utilization != 100 {
		t.Fatalf("unexpected tiers: %+v", got)
	}
	if len(geminiQuota([]byte("not JSON"))) != 0 {
		t.Fatal("invalid response produced quota")
	}
}
