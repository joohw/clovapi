package syslog

import (
	"fmt"
	"strings"
)

func LogProxyProbe(method, url string, status int, detail string) {
	method = strings.TrimSpace(method)
	url = strings.TrimSpace(url)
	detail = strings.TrimSpace(detail)
	msg := fmt.Sprintf("probe %s %s -> HTTP %d", method, url, status)
	if detail != "" {
		msg += ": " + detail
	}
	Write("proxy", msg)
}

// SafeID only allows compact route identifiers, never URLs or arbitrary text.
func SafeID(id string) string {
	if id == "" || len(id) > 128 || strings.Contains(id, "://") || strings.Contains(strings.ToLower(id), "sk-") {
		return "-"
	}
	for _, r := range id {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune("-_./:", r)) {
			return "-"
		}
	}
	return id
}
