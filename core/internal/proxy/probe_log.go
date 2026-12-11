package proxy

import (
	"net/http"
	"strings"

	"github.com/clovapi/switcher/internal/syslog"
)

func isProbeMethod(method string) bool {
	switch strings.ToUpper(strings.TrimSpace(method)) {
	case http.MethodGet, http.MethodHead:
		return true
	default:
		return false
	}
}

// logProxyProbeIfNeeded records GET/HEAD probes that hit a path which is not a
// valid proxy ingress. Valid ingress requests are never logged.
func logProxyProbeIfNeeded(r *http.Request, pathOK bool, status int, detail string) {
	if r == nil || pathOK {
		return
	}
	if isHostLevelLegacyV1Path(inboundRequestPath(r)) {
		return
	}
	if !isProbeMethod(r.Method) {
		return
	}
	syslog.LogProxyProbe(r.Method, inboundRequestPath(r), status, detail)
}

// isHostLevelLegacyV1Path matches bare /v1/... requests (no /{providerId} prefix).
// Connectivity fallbacks used to hit these against the local proxy; they are not logged.
func isHostLevelLegacyV1Path(path string) bool {
	parts := strings.Split(strings.Trim(strings.TrimSpace(path), "/"), "/")
	return len(parts) >= 2 && strings.EqualFold(parts[0], "v1")
}

func inboundRequestPath(r *http.Request) string {
	if r == nil || r.URL == nil {
		return ""
	}
	path := r.URL.EscapedPath()
	if path == "" {
		path = r.URL.Path
	}
	if r.URL.RawQuery != "" {
		return path + "?" + r.URL.RawQuery
	}
	return path
}
