package agents

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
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
		!strings.Contains(text, `"ANTHROPIC_BASE_URL": "http://127.0.0.1:27483/_clovapi/agent"`) ||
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
		!strings.Contains(string(codexTOML), `base_url = "http://127.0.0.1:27483/_clovapi/agent/v1"`) ||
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

func TestAutoGroupMembersCapsAtFive(t *testing.T) {
	models := make([]profile.Model, 0, 8)
	for i := 1; i <= 8; i++ {
		id := string(rune('a'+i-1)) + "-model"
		models = append(models, profile.Model{ID: id, Model: id, APIStyle: apistyle.OpenAIChat})
	}
	store := profile.NormalizeDesktopStore(&profile.Store{
		List: []profile.Profile{{
			Name:     "DeepSeek",
			Kind:     "api",
			BaseURL:  "https://api.deepseek.com/v1",
			APIKey:   "sk-ds",
			APIStyle: apistyle.OpenAIChat,
			Models:   models,
		}},
	})
	members := AutoGroupMembers(store, "dsh", "")
	if len(members) != 5 {
		t.Fatalf("expected AutoGroupMembers to cap at 5, got %d", len(members))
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

	for _, id := range []string{"antigravity", "cursor", "openclaw", "cline", "zed", "kimi-code", "qwen-code", "dsh"} {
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

func TestDshBindInspectRestoreAndDetach(t *testing.T) {
	dshHome := filepath.Join(t.TempDir(), "custom-dsh")
	if err := os.MkdirAll(dshHome, 0o700); err != nil {
		t.Fatal(err)
	}
	settingsPath := filepath.Join(dshHome, "settings.yaml")
	origSettings := strings.Join([]string{
		"agent-default-model:",
		"  provider: other-gw",
		"  model: deepseek-chat",
		"",
		"llm-pi-ai:",
		"  providers:",
		"    other-gw:",
		"      apiKeyEnv: OTHER_KEY",
		"      api: openai-completions",
		"      baseURL: https://example.com/v1",
		"",
		"permission:",
		"  defaultPreset: danger-full-access",
		"",
	}, "\n")
	if err := os.WriteFile(settingsPath, []byte(origSettings), 0o600); err != nil {
		t.Fatal(err)
	}
	credPath := filepath.Join(dshHome, ".credentials.yaml")
	if err := os.WriteFile(credPath, []byte("OTHER_KEY: sk-other\n"), 0o600); err != nil {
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
				Members:  []profile.RoutingGroupMember{{ProviderID: "deepseek", ModelID: "deepseek-chat", Enabled: true}},
			},
			{
				ID:       "fast",
				Name:     "Fast Pool",
				Strategy: profile.RoutingStrategyPriority,
				Enabled:  true,
				Members:  []profile.RoutingGroupMember{{ProviderID: "deepseek", ModelID: "deepseek-chat", Enabled: true}},
			},
		},
	})
	opts := Options{
		HomeDir: t.TempDir(),
		EnvLookup: func(k string) string {
			if k == "DSH_HOME" {
				return dshHome
			}
			return ""
		},
		LookPath:   func(string) (string, error) { return "", os.ErrNotExist },
		BackupRoot: filepath.Join(t.TempDir(), "agent-backups"),
	}

	// Config exists under DSH_HOME without a binary, not connected (other-gw points to external URL).
	before := List(store, opts)
	var dshStatus AgentStatus
	for _, a := range before {
		if a.ID == "dsh" {
			dshStatus = a
			break
		}
	}
	if dshStatus.Installed || !dshStatus.HasConfig || dshStatus.Connected || dshStatus.ConfigPath != settingsPath {
		t.Fatalf("unexpected initial dsh status: %+v", dshStatus)
	}

	// Bind to "coding" and verify existing YAML sections & credentials are preserved.
	st, err := Bind(store, "dsh", "coding", opts)
	if err != nil {
		t.Fatalf("Bind dsh failed: %v", err)
	}
	if !st.Connected || st.GroupID != "coding" || !st.HasBackup {
		t.Fatalf("unexpected bound dsh status: %+v", st)
	}
	updatedBytes, err := os.ReadFile(settingsPath)
	if err != nil {
		t.Fatal(err)
	}
	updated := string(updatedBytes)
	for _, want := range []string{
		"other-gw:",
		"https://example.com/v1",
		"defaultPreset: danger-full-access",
		"clovapi:",
		`baseURL: "http://127.0.0.1:27483/_clovapi/agent/v1"`,
		"apiKeyEnv: CLOVAPI_API_KEY",
		`- id: "group/coding"`,
	} {
		if !strings.Contains(updated, want) {
			t.Fatalf("expected %q in updated settings.yaml:\n%s", want, updated)
		}
	}
	credBytes, err := os.ReadFile(credPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(credBytes), "OTHER_KEY: sk-other") || !strings.Contains(string(credBytes), "CLOVAPI_API_KEY: clovapi") {
		t.Fatalf("unexpected .credentials.yaml:\n%s", string(credBytes))
	}

	// Re-bind to "fast" should update in place without duplicating clovapi blocks.
	st2, err := Bind(store, "dsh", "fast", opts)
	if err != nil {
		t.Fatalf("re-Bind dsh failed: %v", err)
	}
	if !st2.Connected || st2.GroupID != "fast" {
		t.Fatalf("unexpected re-bound dsh status: %+v", st2)
	}
	reboundBytes, err := os.ReadFile(settingsPath)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Count(string(reboundBytes), "    clovapi:") != 1 {
		t.Fatalf("expected single clovapi block after re-bind:\n%s", string(reboundBytes))
	}

	// Test detachDshYAML when no backup exists.
	detached := detachDshYAML(string(reboundBytes))
	if strings.Contains(detached, "clovapi:") || !strings.Contains(detached, "other-gw:") || !strings.Contains(detached, "permission:") {
		t.Fatalf("unexpected detached settings.yaml:\n%s", detached)
	}

	// Restore from backup reverts to original settings.yaml.
	restored, err := Restore(store, "dsh", opts)
	if err != nil {
		t.Fatalf("Restore dsh failed: %v", err)
	}
	if restored.Connected || restored.HasBackup {
		t.Fatalf("unexpected restored dsh status: %+v", restored)
	}
	finalBytes, err := os.ReadFile(settingsPath)
	if err != nil {
		t.Fatal(err)
	}
	if string(finalBytes) != origSettings {
		t.Fatalf("expected exact original settings.yaml, got:\n%s", string(finalBytes))
	}
}

func TestDshCordisPatchBindInspectRestoreAndDetach(t *testing.T) {
	dshHome := filepath.Join(t.TempDir(), "custom-dsh")
	patchDir := filepath.Join(dshHome, "profiles", "desktop")
	if err := os.MkdirAll(patchDir, 0o700); err != nil {
		t.Fatal(err)
	}
	patchPath := filepath.Join(patchDir, "cordis.patch.yml")
	origPatch := strings.Join([]string{
		"- id: agent-default-model",
		`  name: "@deepseek-ai/dsh-agent-default-model"`,
		"  config:",
		"    provider: deepseek-official",
		"    model: deepseek-v4-flash",
		"    reasoningEffort: high",
		"- id: ui-theme",
		`  name: "@deepseek-ai/dsh-client-ui-theme"`,
		"  config:",
		"    preference: light",
		"- id: llm-pi-ai",
		`  name: "@deepseek-ai/dsh-llm-pi-ai"`,
		"  config:",
		"    providers:",
		"      other-gw:",
		"        apiKeyEnv: OTHER_KEY",
		"        api: openai-completions",
		"        baseURL: https://example.com/v1",
		"",
	}, "\n")
	if err := os.WriteFile(patchPath, []byte(origPatch), 0o600); err != nil {
		t.Fatal(err)
	}
	credPath := filepath.Join(dshHome, ".credentials.yaml")
	origCreds := strings.Join([]string{
		"version: 1",
		"records:",
		"  deepseek-account-platform/device:",
		"    kind: grant",
		"    payload:",
		"      id: dev-1",
		"",
	}, "\n")
	if err := os.WriteFile(credPath, []byte(origCreds), 0o600); err != nil {
		t.Fatal(err)
	}

	store := profile.NormalizeDesktopStore(&profile.Store{
		Proxy: profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483},
		RoutingGroups: []profile.RoutingGroup{
			{
				ID:       "dsh",
				Name:     "DSH Pool",
				Strategy: profile.RoutingStrategyPriority,
				Enabled:  true,
				Members:  []profile.RoutingGroupMember{{ProviderID: "deepseek", ModelID: "deepseek-chat", Enabled: true}},
			},
		},
	})
	opts := Options{
		HomeDir: t.TempDir(),
		EnvLookup: func(k string) string {
			if k == "DSH_HOME" {
				return dshHome
			}
			return ""
		},
		LookPath:   func(string) (string, error) { return "", os.ErrNotExist },
		BackupRoot: filepath.Join(t.TempDir(), "agent-backups"),
	}

	st, err := Bind(store, "dsh", "dsh", opts)
	if err != nil {
		t.Fatalf("Bind dsh cordis.patch.yml failed: %v", err)
	}
	if !st.Connected || st.GroupID != "dsh" || st.ConfigPath != patchPath {
		t.Fatalf("unexpected bound dsh status: %+v", st)
	}

	updatedBytes, err := os.ReadFile(patchPath)
	if err != nil {
		t.Fatal(err)
	}
	updated := string(updatedBytes)
	for _, want := range []string{
		"reasoningEffort: high",
		"preference: light",
		"other-gw:",
		"clovapi:",
		`baseURL: "http://127.0.0.1:27483/_clovapi/agent/v1"`,
		"apiKeyEnv: CLOVAPI_API_KEY",
		`- id: "group/dsh"`,
	} {
		if !strings.Contains(updated, want) {
			t.Fatalf("expected %q in updated cordis.patch.yml:\n%s", want, updated)
		}
	}

	credBytes, err := os.ReadFile(credPath)
	if err != nil {
		t.Fatal(err)
	}
	credText := string(credBytes)
	if !strings.Contains(credText, "refs:\n  CLOVAPI_API_KEY: clovapi\n") || !strings.Contains(credText, "records:") {
		t.Fatalf("expected CLOVAPI_API_KEY under refs: in .credentials.yaml:\n%s", credText)
	}

	detached := detachDshYAML(updated)
	if strings.Contains(detached, "clovapi:") || !strings.Contains(detached, "other-gw:") || !strings.Contains(detached, "preference: light") {
		t.Fatalf("unexpected detached cordis.patch.yml:\n%s", detached)
	}

	restored, err := Restore(store, "dsh", opts)
	if err != nil {
		t.Fatalf("Restore dsh cordis.patch.yml failed: %v", err)
	}
	if restored.Connected {
		t.Fatalf("expected restored dsh disconnected: %+v", restored)
	}
}

func TestCursorCLINotDetectedFromCursorIDEDir(t *testing.T) {
	home := t.TempDir()
	// Cursor IDE creates ~/.cursor without Cursor CLI's cli-config.json or cursor-agent binary.
	if err := os.MkdirAll(filepath.Join(home, ".cursor", "projects"), 0o700); err != nil {
		t.Fatal(err)
	}
	store := profile.NormalizeDesktopStore(&profile.Store{
		Proxy: profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483},
	})
	opts := Options{
		HomeDir:    home,
		EnvLookup:  func(string) string { return "" },
		LookPath:   func(string) (string, error) { return "", os.ErrNotExist },
		BackupRoot: filepath.Join(t.TempDir(), "agent-backups"),
	}
	for _, a := range List(store, opts) {
		if a.ID == "cursor" {
			if a.Installed || a.HasConfig {
				t.Fatalf("expected cursor CLI not to be marked installed just from ~/.cursor IDE dir: %+v", a)
			}
			return
		}
	}
	t.Fatal("cursor agent missing from List")
}

func TestVSCodeNotDetectedFromCursorCodeShim(t *testing.T) {
	home := t.TempDir()
	appData := filepath.Join(home, "AppData", "Roaming")
	opts := Options{
		HomeDir: home,
		EnvLookup: func(k string) string {
			if k == "APPDATA" || k == "XDG_CONFIG_HOME" {
				return appData
			}
			return ""
		},
		LookPath: func(bin string) (string, error) {
			if bin == "code" {
				return filepath.Join(home, "AppData", "Local", "Programs", "cursor", "resources", "app", "codeBin", "code.cmd"), nil
			}
			return "", os.ErrNotExist
		},
		BackupRoot: filepath.Join(t.TempDir(), "agent-backups"),
	}
	store := profile.NormalizeDesktopStore(&profile.Store{
		Proxy: profile.ProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 27483},
	})
	for _, a := range List(store, opts) {
		if a.ID == "vscode" {
			if a.Installed {
				t.Fatalf("expected vscode not to be marked installed from Cursor's code shim: %+v", a)
			}
			return
		}
	}
	t.Fatal("vscode agent missing from List")
}
