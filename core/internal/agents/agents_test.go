package agents

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/profile"
)

func TestBindRejectsNonRoutingGroupAndAllowsValidGroupWithBackupRestore(t *testing.T) {
	home := t.TempDir()
	backupRoot := filepath.Join(t.TempDir(), "agent-backups")
	claudeDir := filepath.Join(home, ".claude")
	if err := os.MkdirAll(claudeDir, 0o700); err != nil {
		t.Fatal(err)
	}
	claudeSettings := filepath.Join(claudeDir, "settings.json")
	origContent := "{\n  \"permissions\": {\"allow\": [\"Read\"]},\n  \"env\": {\"CUSTOM_FLAG\": \"1\"}\n}\n"
	if err := os.WriteFile(claudeSettings, []byte(origContent), 0o600); err != nil {
		t.Fatal(err)
	}

	store := profile.NormalizeDesktopStore(&profile.Store{
		Proxy: profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483},
		RoutingGroups: []profile.RoutingGroup{
			{
				ID:       "coding",
				Name:     "Coding Pool",
				Strategy: profile.RoutingStrategyPriority,
				Enabled:  true,
				Members: []profile.RoutingGroupMember{
					{ProviderID: "deepseek", ModelID: "deepseek-chat", Enabled: true},
				},
			},
		},
	})

	opts := Options{
		HomeDir:    home,
		EnvLookup:  func(string) string { return "" },
		LookPath:   func(string) (string, error) { return "", os.ErrNotExist },
		BackupRoot: backupRoot,
	}

	// 1. Binding to a raw provider/model must fail (agents can ONLY bind to a RoutingGroup).
	if _, err := Bind(store, "claude-code", "deepseek/deepseek-chat", opts); err == nil {
		t.Fatal("expected Bind to reject raw provider/model")
	}

	// 2. Binding Claude Code to routing group "coding" updates settings.json and preserves unrelated fields.
	st, err := Bind(store, "claude-code", "coding", opts)
	if err != nil {
		t.Fatalf("Bind claude-code failed: %v", err)
	}
	if !st.Connected || st.GroupID != "coding" || !st.HasBackup {
		t.Fatalf("unexpected bound status: %+v", st)
	}
	updated, err := os.ReadFile(claudeSettings)
	if err != nil {
		t.Fatal(err)
	}
	text := string(updated)
	if !strings.Contains(text, `"CUSTOM_FLAG": "1"`) ||
		!strings.Contains(text, `"ANTHROPIC_BASE_URL": "http://127.0.0.1:27483"`) ||
		!strings.Contains(text, `"ANTHROPIC_MODEL": "group/coding"`) {
		t.Fatalf("unexpected claude settings.json:\n%s", text)
	}

	// 3. Binding Codex CLI writes config.toml cleanly.
	codexSt, err := Bind(store, "codex", "group/coding", opts)
	if err != nil {
		t.Fatalf("Bind codex failed: %v", err)
	}
	if !codexSt.Connected || codexSt.GroupID != "coding" {
		t.Fatalf("unexpected codex status: %+v", codexSt)
	}
	codexTOML, _ := os.ReadFile(codexSt.ConfigPath)
	if !strings.Contains(string(codexTOML), `model = "group/coding"`) ||
		!strings.Contains(string(codexTOML), `base_url = "http://127.0.0.1:27483/v1"`) ||
		!strings.Contains(string(codexTOML), `requires_openai_auth = false`) {
		t.Fatalf("unexpected codex config.toml:\n%s", string(codexTOML))
	}

	// 4. Restore puts Claude Code back to its exact original settings.json and removes Codex config created from scratch.
	restoredClaude, err := Restore(store, "claude-code", opts)
	if err != nil {
		t.Fatalf("Restore claude-code failed: %v", err)
	}
	if restoredClaude.Connected || restoredClaude.HasBackup {
		t.Fatalf("expected claude-code disconnected after restore: %+v", restoredClaude)
	}
	afterRestore, _ := os.ReadFile(claudeSettings)
	if string(afterRestore) != origContent {
		t.Fatalf("restored claude settings mismatch:\ngot:\n%s\nwant:\n%s", string(afterRestore), origContent)
	}

	restoredCodex, err := Restore(store, "codex", opts)
	if err != nil {
		t.Fatalf("Restore codex failed: %v", err)
	}
	if restoredCodex.Connected || restoredCodex.HasBackup {
		t.Fatalf("expected codex disconnected after restore: %+v", restoredCodex)
	}
	if _, err := os.Stat(codexSt.ConfigPath); !os.IsNotExist(err) {
		t.Fatalf("expected newly-created codex config.toml to be removed on restore, stat err=%v", err)
	}
}

func TestAutoGroupMembersPrioritizesCurrentModel(t *testing.T) {
	store := profile.NormalizeDesktopStore(&profile.Store{
		List: []profile.Profile{
			{
				Name:    "OpenAI",
				Kind:    "api",
				BaseURL: "https://api.openai.com/v1",
				APIKey:  "sk-oai",
				Models:  []profile.Model{{ID: "gpt-4.1", Model: "gpt-4.1", APIStyle: "responses"}},
			},
			{
				Name:    "DeepSeek",
				Kind:    "api",
				BaseURL: "https://api.deepseek.com/v1",
				APIKey:  "sk-ds",
				Models:  []profile.Model{{ID: "deepseek-chat", Model: "deepseek-chat", APIStyle: "chat"}},
			},
		},
	})
	members := AutoGroupMembers(store, "claude-code", "deepseek-chat")
	if len(members) != 2 || members[0].ProviderID != "deepseek" || members[0].ModelID != "deepseek-chat" {
		t.Fatalf("expected deepseek-chat first when matched raw model, got %+v", members)
	}
}

func TestTwentyFourAgentsSupportedAndBindable(t *testing.T) {
	home := t.TempDir()
	backupRoot := filepath.Join(t.TempDir(), "agent-backups")
	store := profile.NormalizeDesktopStore(&profile.Store{
		Proxy: profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483},
		RoutingGroups: []profile.RoutingGroup{
			{
				ID:       "coding",
				Name:     "Coding",
				Strategy: profile.RoutingStrategyPriority,
				Enabled:  true,
				Members:  []profile.RoutingGroupMember{{ProviderID: "deepseek", ModelID: "deepseek-chat", Enabled: true}},
			},
		},
	})
	opts := Options{
		HomeDir:    home,
		EnvLookup:  func(string) string { return "" },
		LookPath:   func(string) (string, error) { return "", os.ErrNotExist },
		BackupRoot: backupRoot,
	}

	all := List(store, opts)
	if len(all) < 20 {
		t.Fatalf("expected at least 20 mainstream agents, got %d", len(all))
	}

	for _, id := range []string{"antigravity", "cursor", "openclaw", "cline", "zed", "kimi-code", "qwen-code"} {
		st, err := Bind(store, id, "coding", opts)
		if err != nil {
			t.Fatalf("Bind(%s) failed: %v", id, err)
		}
		if !st.Connected || st.GroupID != "coding" {
			t.Fatalf("Bind(%s) status not connected: %+v", id, st)
		}
		restored, err := Restore(store, id, opts)
		if err != nil {
			t.Fatalf("Restore(%s) failed: %v", id, err)
		}
		if restored.Connected {
			t.Fatalf("Restore(%s) still connected: %+v", id, restored)
		}
	}
}
