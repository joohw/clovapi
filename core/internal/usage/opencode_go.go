package usage

import (
	"encoding/json"
	"fmt"
)

func queryOpenCodeGo(key, outboundProxy string) Result {
	body, status, err := httpGetJSONWithProxy("https://opencode.ai/inference/go/v1/usage", map[string]string{
		"Authorization": "Bearer " + key,
		"Accept":        "application/json",
	}, outboundProxy)
	if err != nil {
		return Result{Kind: "token_plan", Error: "OpenCode Go usage: " + err.Error()}
	}
	if status < 200 || status >= 300 {
		return Result{Kind: "token_plan", Error: fmt.Sprintf("OpenCode Go usage (HTTP %d)", status)}
	}
	return parseOpenCodeGoUsage(body)
}

func parseOpenCodeGoUsage(body []byte) Result {
	var payload struct {
		Usage map[string]struct {
			Percent  *float64 `json:"percent"`
			Status   string   `json:"status"`
			ResetsAt string   `json:"resetsAt"`
		} `json:"usage"`
	}
	invalid := Result{Kind: "token_plan", Error: "Invalid OpenCode Go usage response"}
	if json.Unmarshal(body, &payload) != nil {
		return invalid
	}
	tiers := make([]Tier, 0, 3)
	for _, window := range []struct{ key, name string }{
		{"rolling", tierFiveHour}, {"weekly", tierWeeklyLimit}, {"monthly", tierMonthlyLimit},
	} {
		meter, ok := payload.Usage[window.key]
		if !ok {
			continue
		}
		used := 100.0
		if meter.Status != "rate-limited" {
			if meter.Percent == nil || *meter.Percent < 0 || *meter.Percent > 100 {
				continue
			}
			used = *meter.Percent
		}
		tiers = append(tiers, Tier{Name: window.name, Utilization: used, ResetsAt: meter.ResetsAt})
	}
	if len(tiers) == 0 {
		return invalid
	}
	return resultWithCodingPlanTiers(tiers)
}
