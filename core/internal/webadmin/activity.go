package webadmin

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/clovapi/switcher/internal/profile"
)

type activityCounts struct {
	OK      bool `json:"ok"`
	Direct  int  `json:"direct"`
	Proxied int  `json:"proxied"`
}

func (s *Server) routeActivity(r *http.Request, body []byte) (activityCounts, error) {
	var previous struct{ Direct, Proxied *int }
	if err := json.Unmarshal(body, &previous); err != nil {
		return activityCounts{}, err
	}
	controller, ok := s.Proxy.(interface{ ActiveConfig() profile.ProxyConfig })
	if !ok {
		return activityCounts{}, nil
	}
	cfg := controller.ActiveConfig()
	target := fmt.Sprintf("http://127.0.0.1:%d/__debug/activity", cfg.Port)
	if previous.Direct != nil && previous.Proxied != nil {
		target += fmt.Sprintf("?direct=%d&proxied=%d", *previous.Direct, *previous.Proxied)
	}
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
	if err != nil {
		return activityCounts{}, err
	}
	client := http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return activityCounts{}, nil
	}
	defer resp.Body.Close()
	var counts activityCounts
	if resp.StatusCode != http.StatusOK || json.NewDecoder(resp.Body).Decode(&counts) != nil {
		return activityCounts{}, nil
	}
	return counts, nil
}
