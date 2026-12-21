package usage

import (
	"encoding/json"
	"fmt"
	"github.com/clovapi/switcher/internal/profile"
	"io"
	"net/http"
	"strings"
	"time"
)

var usageTextNow = time.Now

const (
	SubscriptionClaudeCode = "claude-code"
	SubscriptionCodex      = "codex"
	SubscriptionGemini     = "gemini-cli"
	SubscriptionCopilot    = "copilot"

	tierSevenDay       = "seven_day"
	tierSevenDayOpus   = "seven_day_opus"
	tierSevenDaySonnet = "seven_day_sonnet"
)

type claudeUsageWindow struct {
	Utilization *float64 `json:"utilization"`
	ResetsAt    string   `json:"resets_at"`
}

func queryClaudeSubscriptionUsage(accessToken string) Result {
	body, status, err := httpGetJSON("https://api.anthropic.com/api/oauth/usage", map[string]string{
		"Authorization":  "Bearer " + strings.TrimSpace(accessToken),
		"anthropic-beta": "oauth-2025-04-20",
		"Accept":         "application/json",
	})
	if err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Network error: " + err.Error()}
	}
	if status == http.StatusUnauthorized || status == http.StatusForbidden {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("Authentication failed (HTTP %d)", status)}
	}
	if status < 200 || status >= 300 {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("API error (HTTP %d): %s", status, string(body))}
	}

	var payload map[string]json.RawMessage
	if err := json.Unmarshal(body, &payload); err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Failed to parse response: " + err.Error()}
	}

	tierNames := []string{tierFiveHour, tierSevenDay, tierSevenDayOpus, tierSevenDaySonnet}
	known := map[string]bool{"extra_usage": true}
	for _, name := range tierNames {
		known[name] = true
	}
	tiers := make([]Tier, 0)
	for _, name := range tierNames {
		if raw, ok := payload[name]; ok {
			if tier, ok := parseClaudeUsageTier(name, raw); ok {
				tiers = append(tiers, tier)
			}
		}
	}
	for name, raw := range payload {
		if known[name] {
			continue
		}
		if tier, ok := parseClaudeUsageTier(name, raw); ok {
			tiers = append(tiers, tier)
		}
	}
	return resultWithTiers("subscription", tiers)
}

func parseClaudeUsageTier(name string, raw json.RawMessage) (Tier, bool) {
	var window claudeUsageWindow
	if err := json.Unmarshal(raw, &window); err != nil || window.Utilization == nil {
		return Tier{}, false
	}
	return Tier{Name: name, Utilization: *window.Utilization, ResetsAt: strings.TrimSpace(window.ResetsAt)}, true
}

type codexUsageResponse struct {
	RateLimit *struct {
		PrimaryWindow   *codexUsageWindow `json:"primary_window"`
		SecondaryWindow *codexUsageWindow `json:"secondary_window"`
	} `json:"rate_limit"`
}

type codexUsageWindow struct {
	UsedPercent        *float64 `json:"used_percent"`
	LimitWindowSeconds *int64   `json:"limit_window_seconds"`
	ResetAt            *int64   `json:"reset_at"`
}

func queryCodexSubscriptionUsage(accessToken, accountID string) Result {
	headers := map[string]string{
		"Authorization": "Bearer " + strings.TrimSpace(accessToken),
		"User-Agent":    "codex-cli",
		"Accept":        "application/json",
	}
	if strings.TrimSpace(accountID) != "" {
		headers["ChatGPT-Account-Id"] = strings.TrimSpace(accountID)
	}
	body, status, err := httpGetJSON("https://chatgpt.com/backend-api/wham/usage", headers)
	if err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Network error: " + err.Error()}
	}
	if status == http.StatusUnauthorized || status == http.StatusForbidden {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("Authentication failed (HTTP %d)", status)}
	}
	if status < 200 || status >= 300 {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("API error (HTTP %d): %s", status, string(body))}
	}

	var payload codexUsageResponse
	if err := json.Unmarshal(body, &payload); err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Failed to parse response: " + err.Error()}
	}
	tiers := make([]Tier, 0, 2)
	if payload.RateLimit != nil {
		for _, window := range []*codexUsageWindow{payload.RateLimit.PrimaryWindow, payload.RateLimit.SecondaryWindow} {
			if window == nil || window.UsedPercent == nil {
				continue
			}
			name := "unknown"
			if window.LimitWindowSeconds != nil {
				name = windowSecondsToTierName(*window.LimitWindowSeconds)
			}
			tiers = append(tiers, Tier{Name: name, Utilization: *window.UsedPercent, ResetsAt: unixSecondsToRFC3339(window.ResetAt)})
		}
	}
	return resultWithTiers("subscription", tiers)
}

func windowSecondsToTierName(seconds int64) string {
	switch seconds {
	case 18000:
		return tierFiveHour
	case 604800:
		return tierSevenDay
	default:
		hours := seconds / 3600
		if hours >= 24 {
			return fmt.Sprintf("%d_day", hours/24)
		}
		return fmt.Sprintf("%d_hour", hours)
	}
}

func unixSecondsToRFC3339(seconds *int64) string {
	if seconds == nil || *seconds <= 0 {
		return ""
	}
	return time.Unix(*seconds, 0).UTC().Format(time.RFC3339)
}

func parseSubscriptionResetTime(raw string) (time.Time, bool) {
	return parseRFC3339ResetTime(raw)
}

func parseRFC3339ResetTime(raw string) (time.Time, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}, false
	}
	resetAt, err := time.Parse(time.RFC3339Nano, raw)
	if err != nil {
		return time.Time{}, false
	}
	return resetAt, true
}

func formatSubscriptionReset(tierName, raw string) string {
	resetAt, ok := parseSubscriptionResetTime(raw)
	if !ok {
		return ""
	}
	switch strings.ToLower(strings.TrimSpace(tierName)) {
	case tierFiveHour:
		return formatResetDuration(resetAt.Sub(usageTextNow()))
	case tierSevenDay, tierSevenDayOpus, tierSevenDaySonnet:
		return resetAt.Format("01-02")
	default:
		return ""
	}
}

func formatResetDuration(d time.Duration) string {
	if d < 0 {
		d = 0
	}
	d = d.Truncate(time.Minute)
	hours := int(d / time.Hour)
	minutes := int((d % time.Hour) / time.Minute)
	if hours > 0 {
		return fmt.Sprintf("%dh%dm", hours, minutes)
	}
	return fmt.Sprintf("%dm", minutes)
}

func formatSubscriptionUsageText(tiers []Tier) string {
	parts := make([]string, 0, len(tiers))
	for _, tier := range tiers {
		name := TierDisplayName(tier.Name)
		if name == "" {
			name = strings.TrimSpace(tier.Name)
		}
		if name == "" {
			continue
		}
		body := name + " " + formatNumber(tier.Utilization) + "%"
		if reset := formatSubscriptionReset(tier.Name, tier.ResetsAt); reset != "" {
			body += "（" + reset + "）"
		}
		parts = append(parts, body)
	}
	return strings.Join(parts, " · ")
}

func resultWithTiers(kind string, tiers []Tier) Result {
	res := Result{Success: true, Kind: kind, Text: formatSubscriptionUsageText(tiers), Tiers: tiers}
	if len(tiers) > 0 {
		res.Data = TiersToUsageData(tiers)
	}
	return res
}

// QuerySubscriptionUsage queries official OAuth subscription quota when supported.
func QuerySubscriptionUsage(providerID, accessToken, accountID string) Result {
	key := strings.TrimSpace(accessToken)
	if key == "" && strings.TrimSpace(accountID) == "" {
		return Result{Success: false, Kind: "subscription", Error: "subscription access token is empty"}
	}
	switch strings.TrimSpace(providerID) {
	case SubscriptionClaudeCode:
		return queryClaudeSubscriptionUsage(key)
	case SubscriptionCodex:
		return queryCodexSubscriptionUsage(key, accountID)
	case SubscriptionGemini:
		return queryGeminiSubscriptionUsage(key, accountID)
	case SubscriptionCopilot:
		return queryCopilotSubscriptionUsage(firstNonEmptyUsage(accountID, key))
	default:
		return Result{Success: false, Kind: "unsupported", Error: "Unsupported subscription usage provider: " + providerID}
	}
}

func firstNonEmptyUsage(values ...string) string {
	for _, v := range values {
		if s := strings.TrimSpace(v); s != "" {
			return s
		}
	}
	return ""
}

func httpPostJSON(url string, headers map[string]string, payload any) ([]byte, int, error) {
	raw, _ := json.Marshal(payload)
	client := &http.Client{Transport: profile.DefaultOutboundTransport(), Timeout: 10 * time.Second}
	req, err := http.NewRequest(http.MethodPost, url, strings.NewReader(string(raw)))
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	return body, resp.StatusCode, err
}

func queryGeminiSubscriptionUsage(accessToken, projectID string) Result {
	if strings.TrimSpace(accessToken) == "" {
		return Result{Success: false, Kind: "subscription", Error: "Gemini access token is empty"}
	}
	reqBody := map[string]any{}
	if pid := strings.TrimSpace(projectID); pid != "" {
		reqBody["project"] = pid
	}
	body, status, err := httpPostJSON("https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota", map[string]string{
		"Authorization": "Bearer " + strings.TrimSpace(accessToken),
	}, reqBody)
	if err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Network error: " + err.Error()}
	}
	if status == http.StatusUnauthorized || status == http.StatusForbidden {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("Authentication failed (HTTP %d)", status)}
	}
	if status < 200 || status >= 300 {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("API error (HTTP %d): %s", status, string(body))}
	}
	var payload struct {
		Buckets []struct {
			ModelID           string   `json:"modelId"`
			RemainingFraction *float64 `json:"remainingFraction"`
			ResetTime         string   `json:"resetTime"`
		} `json:"buckets"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Failed to parse response: " + err.Error()}
	}
	tiers := make([]Tier, 0, len(payload.Buckets))
	seen := map[string]bool{}
	for _, b := range payload.Buckets {
		mid := strings.TrimSpace(b.ModelID)
		if mid == "" || b.RemainingFraction == nil || seen[mid] {
			continue
		}
		seen[mid] = true
		used := (1 - *b.RemainingFraction) * 100
		if used < 0 {
			used = 0
		} else if used > 100 {
			used = 100
		}
		tiers = append(tiers, Tier{Name: mid, Utilization: used, ResetsAt: strings.TrimSpace(b.ResetTime)})
	}
	return resultWithTiers("subscription", tiers)
}

func queryCopilotSubscriptionUsage(githubToken string) Result {
	if strings.TrimSpace(githubToken) == "" {
		return Result{Success: false, Kind: "subscription", Error: "GitHub OAuth token is empty"}
	}
	body, status, err := httpGetJSON("https://api.github.com/copilot_internal/user", map[string]string{
		"Authorization":         "token " + strings.TrimSpace(githubToken),
		"Accept":                "application/json",
		"Editor-Version":        "vscode/1.99.3",
		"Editor-Plugin-Version": "copilot-chat/0.26.7",
		"User-Agent":            "GitHubCopilotChat/0.26.7",
		"X-Github-Api-Version":  "2025-04-01",
	})
	if err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Network error: " + err.Error()}
	}
	if status == http.StatusUnauthorized || status == http.StatusForbidden {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("Authentication failed (HTTP %d)", status)}
	}
	if status < 200 || status >= 300 {
		return Result{Success: false, Kind: "subscription", Error: fmt.Sprintf("API error (HTTP %d): %s", status, string(body))}
	}
	var payload struct {
		QuotaResetDate string `json:"quota_reset_date"`
		QuotaSnapshots map[string]struct {
			Entitlement      float64 `json:"entitlement"`
			PercentRemaining float64 `json:"percent_remaining"`
			Unlimited        bool    `json:"unlimited"`
			HasQuota         *bool   `json:"has_quota"`
		} `json:"quota_snapshots"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return Result{Success: false, Kind: "subscription", Error: "Failed to parse response: " + err.Error()}
	}
	tiers := make([]Tier, 0, 3)
	for _, key := range []string{"premium_interactions", "chat", "completions"} {
		snap, ok := payload.QuotaSnapshots[key]
		if !ok || snap.Unlimited {
			continue
		}
		if snap.HasQuota != nil && !*snap.HasQuota {
			continue
		}
		if snap.Entitlement <= 0 && snap.PercentRemaining >= 100 {
			continue
		}
		used := 100 - snap.PercentRemaining
		if used < 0 {
			used = 0
		} else if used > 100 {
			used = 100
		}
		tiers = append(tiers, Tier{Name: key, Utilization: used, ResetsAt: strings.TrimSpace(payload.QuotaResetDate)})
	}
	return resultWithTiers("subscription", tiers)
}
