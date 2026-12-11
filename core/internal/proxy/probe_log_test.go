package proxy

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/syslog"
)

func TestOnlyInvalidProbesReachSystemLog(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	s := NewServer(profile.ProxyConfig{Host: "127.0.0.1", Port: 27483})
	s.ProfileLoader = func() (*profile.Store, error) { return &profile.Store{Version: profile.StoreVersion}, nil }
	for _, tc := range []struct{ method, path string }{
		{http.MethodHead, "/claude-code/opus/claude"},
		{http.MethodGet, "/claude-code/opus/claude/v1/models"},
		{http.MethodGet, "/v1/unknown"},
		{http.MethodPost, "/unknown/nope"},
	} {
		req := httptest.NewRequest(tc.method, "http://127.0.0.1:27483"+tc.path, nil)
		s.Server.Handler.ServeHTTP(httptest.NewRecorder(), req)
	}

	entries, err := syslog.List(0)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Stream != "proxy" ||
		!strings.HasPrefix(entries[0].Message, "probe HEAD /claude-code/opus/claude -> HTTP 404") {
		t.Fatalf("system log entries = %+v", entries)
	}
}

func TestIsHostLevelLegacyV1Path(t *testing.T) {
	if !isHostLevelLegacyV1Path("/v1/messages") {
		t.Fatal("expected host-level /v1/messages")
	}
	if !isHostLevelLegacyV1Path("/v1/chat/completions") {
		t.Fatal("expected host-level /v1/chat/completions")
	}
	if isHostLevelLegacyV1Path("/claude-code/v1/messages") {
		t.Fatal("provider ingress path must not match host-level /v1")
	}
}
