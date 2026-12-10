package desktop

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/agents"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
)

func TestAgentToggleAutoCreatesAndRemovesRoutingGroup(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	home := t.TempDir()
	backupRoot := filepath.Join(t.TempDir(), "agent-backups")
	claudeDir := filepath.Join(home, ".claude")
	if err := os.MkdirAll(claudeDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(claudeDir, "settings.json"), []byte(`{"theme":"dark"}`), 0o600); err != nil {
		t.Fatal(err)
	}

	if err := profile.SaveDesktop(&profile.Store{
		Proxy: profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483},
		List: []profile.Profile{
			{
				Name:    "DeepSeek",
				Kind:    "api",
				BaseURL: "https://api.deepseek.com/v1",
				APIKey:  "sk-ds",
				Models:  []profile.Model{{ID: "deepseek-chat", Model: "deepseek-chat", APIStyle: apistyle.OpenAIChat}},
			},
		},
	}); err != nil {
		t.Fatal(err)
	}

	opts := agents.Options{
		HomeDir:    home,
		EnvLookup:  func(string) string { return "" },
		LookPath:   func(string) (string, error) { return "", os.ErrNotExist },
		BackupRoot: backupRoot,
	}

	// 1. Turning ON with empty groupId auto-creates group/claude-code and binds Claude Code.
	on := bindAgentRoutingGroupWithOptions("claude-code", "", opts)
	if !on.OK || on.Agent == nil || !on.Agent.Connected || on.Agent.GroupID != "claude-code" {
		t.Fatalf("expected auto-created claude-code group, got %+v", on)
	}
	if len(on.RoutingGroups) != 1 || on.RoutingGroups[0].ID != "claude-code" {
		t.Fatalf("expected routing group claude-code persisted, got %+v", on.RoutingGroups)
	}

	// 2. Turning OFF restores original settings.json AND removes auto-created group/claude-code.
	off := restoreAgentConfigWithOptions("claude-code", opts)
	if !off.OK || off.Agent == nil || off.Agent.Connected {
		t.Fatalf("expected disconnected agent after restore, got %+v", off)
	}
	if len(off.RoutingGroups) != 0 {
		t.Fatalf("expected auto-created routing group removed on restore, got %+v", off.RoutingGroups)
	}
}
