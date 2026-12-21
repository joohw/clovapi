package webadmin

import (
	"encoding/json"

	"github.com/clovapi/switcher/internal/syslog"
)

func logs(body []byte, clear bool) (any, error) {
	var p struct {
		Category string `json:"category"`
		Limit    int    `json:"limit"`
	}
	if err := json.Unmarshal(body, &p); err != nil {
		return nil, err
	}
	if p.Limit <= 0 {
		p.Limit = syslog.DefaultListLimit
	}
	if p.Limit > 200 {
		p.Limit = 200
	}
	if clear {
		if err := syslog.Clear(); err != nil {
			return nil, err
		}
	}
	entries, err := syslog.ListCategory(p.Limit, p.Category)
	if err != nil {
		return nil, err
	}
	return map[string]any{"ok": true, "entries": entries}, nil
}
