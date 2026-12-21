package desktop

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
)

// PreviewCustomModels reads a draft endpoint without persisting credentials or
// merging anything into the shared Custom API profile.
func PreviewCustomModels(ctx context.Context, baseURL, key, style, outboundProxy string) ListModelsResult {
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	key = strings.TrimSpace(key)
	u, err := url.Parse(baseURL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return ListModelsResult{Error: "Invalid HTTP(S) Base URL"}
	}
	if key == "" {
		return ListModelsResult{Error: "API key required"}
	}
	store, err := profile.Load()
	if err != nil {
		return ListModelsResult{Error: err.Error()}
	}
	if strings.TrimSpace(style) == "" {
		style = "chat"
	}
	style = string(profile.NormalizeAPIStyle(style))
	switch strings.ToLower(u.Hostname()) {
	case "generativelanguage.googleapis.com":
		style = "gemini"
		if u.Path == "" {
			baseURL += "/v1beta"
		}
	case "api.anthropic.com":
		style = "message"
	}
	headers := vendorModelFetchHeaders(profile.Profile{APIKey: key, BaseURL: baseURL}, style)
	client := *netproxy.ClientFor(store.Proxy.ResolveOutbound(outboundProxy, ""), store.Proxy.Port)
	client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if req.URL.Scheme != u.Scheme || !strings.EqualFold(req.URL.Host, u.Host) || len(via) > 4 {
			return http.ErrUseLastResponse
		}
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, fetchTimeout)
	defer cancel()
	var lastErr error
	for _, endpoint := range modelsURLCandidates(baseURL) {
		models, err := previewModelPages(ctx, &client, endpoint, headers, style)
		if err == nil {
			return ListModelsResult{OK: true, Models: models}
		}
		lastErr = err
		if ctx.Err() != nil {
			break
		}
	}
	return ListModelsResult{Error: lastErr.Error()}
}

func previewModelPages(ctx context.Context, client *http.Client, endpoint string, headers map[string]string, style string) ([]UIModel, error) {
	var result []UIModel
	seen := map[string]bool{}
	target := endpoint
	for {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
		if err != nil {
			return nil, err
		}
		for name, value := range headers {
			req.Header.Set(name, value)
		}
		resp, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
		resp.Body.Close()
		if err != nil {
			return nil, err
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
		}
		models, err := parseOpenAIModels(body, style)
		if err != nil {
			return nil, err
		}
		before := len(result)
		for _, m := range models {
			id := strings.ToLower(m.Model)
			if seen[id] {
				continue
			}
			seen[id] = true
			result = append(result, UIModel{ID: m.ID, Label: m.Label, Model: m.Model, APIStyle: string(m.APIStyle)})
		}
		var page struct {
			Next string `json:"nextPageToken"`
			More bool   `json:"has_more"`
			Last string `json:"last_id"`
		}
		if err := json.Unmarshal(body, &page); err != nil {
			return nil, err
		}
		switch {
		case page.Next != "":
			target = endpoint + "?pageToken=" + url.QueryEscape(page.Next)
		case page.More && page.Last != "":
			target = endpoint + "?after_id=" + url.QueryEscape(page.Last)
		default:
			return result, nil
		}
		if len(result) == before {
			return nil, fmt.Errorf("repeated model page")
		}
	}
}
