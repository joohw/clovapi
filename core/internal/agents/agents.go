package agents

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"

	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
)

type AgentStatus struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	LaunchKind      string `json:"launchKind,omitempty"`
	Installed       bool   `json:"installed"`
	HasConfig       bool   `json:"hasConfig"`
	ConfigPath      string `json:"configPath"`
	Connected       bool   `json:"connected"`
	GroupID         string `json:"groupId,omitempty"`
	CurrentModelRaw string `json:"currentModelRaw,omitempty"`
	HasBackup       bool   `json:"hasBackup"`
}

type Options struct {
	HomeDir     string
	EnvLookup   func(string) string
	LookPath    func(string) (string, error)
	BackupRoot  string
	RefreshPath bool
}

type agentDef struct {
	ID             string
	Name           string
	BinaryNames    []string
	ExtensionID    string
	PreferredStyle string
}

var supportedAgents = []agentDef{
	{ID: "claude-code", Name: "Claude Code", BinaryNames: []string{"claude"}, PreferredStyle: "message"},
	{ID: "codex", Name: "Codex / Codex CLI", BinaryNames: []string{"codex"}, PreferredStyle: "responses"},
	{ID: "opencode", Name: "OpenCode", BinaryNames: []string{"opencode"}, PreferredStyle: "chat"},
	{ID: "antigravity", Name: "Antigravity", BinaryNames: []string{"agy", "antigravity"}, PreferredStyle: "gemini"},
	{ID: "gemini-cli", Name: "Gemini CLI", BinaryNames: []string{"gemini"}, PreferredStyle: "gemini"},
	{ID: "cursor", Name: "Cursor CLI", BinaryNames: []string{"cursor-agent"}, PreferredStyle: "chat"},
	{ID: "zed", Name: "Zed", BinaryNames: []string{"zed"}, PreferredStyle: "chat"},
	{ID: "vscode", Name: "VS Code", BinaryNames: []string{"code"}, PreferredStyle: "chat"},
	{ID: "copilot", Name: "Copilot CLI", BinaryNames: []string{"copilot"}, PreferredStyle: "chat"},
	{ID: "cline", Name: "Cline", ExtensionID: "saoudrizwan.claude-dev", BinaryNames: []string{"cline"}, PreferredStyle: "chat"},
	{ID: "kilocode", Name: "Kilo Code", ExtensionID: "kilocode.kilo-code", BinaryNames: []string{"kilocode", "kilo"}, PreferredStyle: "chat"},
	{ID: "roocode", Name: "Roo Code", ExtensionID: "rooveterinaryinc.roo-cline", PreferredStyle: "chat"},
	{ID: "goose", Name: "Goose", BinaryNames: []string{"goose"}, PreferredStyle: "chat"},
	{ID: "openclaw", Name: "OpenClaw", BinaryNames: []string{"openclaw"}, PreferredStyle: "chat"},
	{ID: "hermes", Name: "Hermes Agent", BinaryNames: []string{"hermes"}, PreferredStyle: "chat"},
	{ID: "dsh", Name: "DeepSeek Harness", BinaryNames: []string{"dsh"}, PreferredStyle: "chat"},
	{ID: "kimi-code", Name: "Kimi Code", BinaryNames: []string{"kimi", "kimi-code"}, PreferredStyle: "chat"},
	{ID: "qwen-code", Name: "Qwen Code", BinaryNames: []string{"qwen"}, PreferredStyle: "chat"},
	{ID: "qoder", Name: "Qoder", BinaryNames: []string{"qodercli", "qoder"}, PreferredStyle: "chat"},
	{ID: "droid", Name: "Factory Droid", BinaryNames: []string{"droid"}, PreferredStyle: "chat"},
	{ID: "codebuddy", Name: "CodeBuddy", BinaryNames: []string{"codebuddy", "cbc"}, PreferredStyle: "chat"},
	{ID: "nanobot", Name: "nanobot", BinaryNames: []string{"nanobot"}, PreferredStyle: "chat"},
	{ID: "pi", Name: "Pi", BinaryNames: []string{"pi"}, PreferredStyle: "chat"},
	{ID: "claude-desktop", Name: "Claude Desktop", PreferredStyle: "message"},
	{ID: "cherrystudio", Name: "Cherry Studio", PreferredStyle: "chat"},
}

func defaultOptions(opts Options) Options {
	if opts.EnvLookup == nil {
		opts.EnvLookup = os.Getenv
	}
	if opts.HomeDir == "" {
		if h, err := os.UserHomeDir(); err == nil {
			opts.HomeDir = h
		}
	}
	if opts.LookPath == nil {
		opts.LookPath = newCommandLookup(opts)
	}
	if opts.BackupRoot == "" {
		if dir, err := config.Dir(); err == nil {
			opts.BackupRoot = filepath.Join(dir, "agent-backups")
		}
	}
	return opts
}

func proxyPortAndURL(store *profile.Store) (int, string) {
	port := profile.DefaultProxyPort
	if store != nil && store.Proxy.Port > 0 {
		port = store.Proxy.Port
	}
	return port, fmt.Sprintf("http://127.0.0.1:%d", port)
}

func osAppConfigRoot(opts Options) string {
	switch runtime.GOOS {
	case "windows":
		if app := strings.TrimSpace(opts.EnvLookup("APPDATA")); app != "" {
			return app
		}
		return filepath.Join(opts.HomeDir, "AppData", "Roaming")
	case "darwin":
		return filepath.Join(opts.HomeDir, "Library", "Application Support")
	default:
		if xdg := strings.TrimSpace(opts.EnvLookup("XDG_CONFIG_HOME")); xdg != "" {
			return xdg
		}
		return filepath.Join(opts.HomeDir, ".config")
	}
}

func xdgConfigRoot(opts Options) string {
	if xdg := strings.TrimSpace(opts.EnvLookup("XDG_CONFIG_HOME")); xdg != "" {
		return xdg
	}
	return filepath.Join(opts.HomeDir, ".config")
}

func agentConfigPath(id string, opts Options) string {
	switch id {
	case "claude-code":
		if d := strings.TrimSpace(opts.EnvLookup("CLAUDE_CONFIG_DIR")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".claude", "settings.json")
	case "claude-desktop":
		return filepath.Join(osAppConfigRoot(opts), "Claude", "claude_desktop_config.json")
	case "codex":
		if d := strings.TrimSpace(opts.EnvLookup("CODEX_HOME")); d != "" {
			return filepath.Join(d, "config.toml")
		}
		return filepath.Join(opts.HomeDir, ".codex", "config.toml")
	case "opencode":
		if d := strings.TrimSpace(opts.EnvLookup("OPENCODE_CONFIG_DIR")); d != "" {
			return filepath.Join(d, "opencode.json")
		}
		return filepath.Join(xdgConfigRoot(opts), "opencode", "opencode.json")
	case "antigravity":
		p1 := filepath.Join(opts.HomeDir, ".antigravity", "settings.json")
		if _, err := os.Stat(p1); err == nil {
			return p1
		}
		p2 := filepath.Join(opts.HomeDir, ".gemini", "antigravity", "config.json")
		if _, err := os.Stat(p2); err == nil {
			return p2
		}
		return p1
	case "gemini-cli":
		if d := strings.TrimSpace(opts.EnvLookup("GEMINI_CLI_HOME")); d != "" {
			return filepath.Join(d, ".gemini", ".env")
		}
		return filepath.Join(opts.HomeDir, ".gemini", ".env")
	case "cursor":
		return filepath.Join(opts.HomeDir, ".cursor", "cli-config.json")
	case "zed":
		if d := strings.TrimSpace(opts.EnvLookup("MAGPIE_ZED_CONFIG_DIR")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		if runtime.GOOS == "darwin" {
			return filepath.Join(opts.HomeDir, ".config", "zed", "settings.json")
		}
		if runtime.GOOS == "windows" {
			return filepath.Join(osAppConfigRoot(opts), "Zed", "settings.json")
		}
		return filepath.Join(xdgConfigRoot(opts), "zed", "settings.json")
	case "vscode":
		return filepath.Join(osAppConfigRoot(opts), "Code", "User", "settings.json")
	case "copilot":
		if d := strings.TrimSpace(opts.EnvLookup("COPILOT_HOME")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".copilot", "settings.json")
	case "cline":
		if d := strings.TrimSpace(opts.EnvLookup("CLINE_DATA_DIR")); d != "" {
			return filepath.Join(d, "settings", "providers.json")
		}
		if d := strings.TrimSpace(opts.EnvLookup("CLINE_DIR")); d != "" {
			return filepath.Join(d, "data", "settings", "providers.json")
		}
		return filepath.Join(opts.HomeDir, ".cline", "data", "settings", "providers.json")
	case "kilocode":
		p1 := filepath.Join(opts.HomeDir, ".kilocode", "cli", "config.json")
		if _, err := os.Stat(p1); err == nil {
			return p1
		}
		return filepath.Join(xdgConfigRoot(opts), "kilocode", "config.json")
	case "roocode":
		p1 := filepath.Join(opts.HomeDir, ".roocode", "settings.json")
		if _, err := os.Stat(p1); err == nil {
			return p1
		}
		return filepath.Join(opts.HomeDir, ".roo-code", "settings.json")
	case "goose":
		if runtime.GOOS == "windows" {
			return filepath.Join(osAppConfigRoot(opts), "Block", "goose", "config", "config.yaml")
		}
		return filepath.Join(xdgConfigRoot(opts), "goose", "config.yaml")
	case "openclaw":
		return filepath.Join(opts.HomeDir, ".openclaw", "openclaw.json")
	case "hermes":
		if d := strings.TrimSpace(opts.EnvLookup("HERMES_HOME")); d != "" {
			return filepath.Join(d, "config.yaml")
		}
		return filepath.Join(opts.HomeDir, ".hermes", "config.yaml")
	case "dsh":
		return dshConfigPath(opts)
	case "kimi-code":
		if d := strings.TrimSpace(opts.EnvLookup("KIMI_CODE_HOME")); d != "" {
			return filepath.Join(d, "config.toml")
		}
		return filepath.Join(opts.HomeDir, ".kimi", "config.toml")
	case "qwen-code":
		if d := strings.TrimSpace(opts.EnvLookup("QWEN_HOME")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".qwen", "settings.json")
	case "qoder":
		if d := strings.TrimSpace(opts.EnvLookup("QODER_CONFIG_DIR")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".qoder", "settings.json")
	case "droid":
		if d := strings.TrimSpace(opts.EnvLookup("FACTORY_HOME_OVERRIDE")); d != "" {
			return filepath.Join(d, ".factory", "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".factory", "settings.json")
	case "codebuddy":
		if d := strings.TrimSpace(opts.EnvLookup("CODEBUDDY_CONFIG_DIR")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".codebuddy", "settings.json")
	case "nanobot":
		return filepath.Join(opts.HomeDir, ".nanobot", "config.json")
	case "pi":
		if d := strings.TrimSpace(opts.EnvLookup("PI_CODING_AGENT_DIR")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".pi", "agent", "settings.json")
	case "cherrystudio":
		return filepath.Join(osAppConfigRoot(opts), "CherryStudio", "config.json")
	default:
		return ""
	}
}

func hasAgentConfig(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular()
}

// AutoGroupMembers builds an initial ordered member list for an auto-created
// agent routing group, putting any model matching rawModel first, followed by
// native-protocol matches and other available backends.
func AutoGroupMembers(store *profile.Store, agentID, rawModel string) []profile.RoutingGroupMember {
	if store == nil {
		return nil
	}
	backends := store.DerivedRouteBackends()
	if len(backends) == 0 {
		return nil
	}
	cleanRaw := strings.TrimSpace(rawModel)
	if after, ok := strings.CutPrefix(strings.ToLower(cleanRaw), "magpie/"); ok {
		cleanRaw = strings.TrimSpace(cleanRaw[len(cleanRaw)-len(after):])
	}
	if after, ok := strings.CutPrefix(strings.ToLower(cleanRaw), "clovapi/"); ok {
		cleanRaw = strings.TrimSpace(cleanRaw[len(cleanRaw)-len(after):])
	}

	preferredStyle := ""
	if def, ok := findAgentDef(agentID); ok {
		preferredStyle = def.PreferredStyle
	}

	type ranked struct {
		backend profile.DerivedRouteBackend
		rank    int
	}
	var candidates []ranked
	seen := map[string]bool{}
	for _, b := range backends {
		if !b.Enabled {
			continue
		}
		key := strings.ToLower(b.ProviderID + "/" + b.ModelID)
		if seen[key] {
			continue
		}
		seen[key] = true

		rank := 3
		if cleanRaw != "" && (strings.EqualFold(key, cleanRaw) || strings.EqualFold(b.ModelID, cleanRaw) || strings.EqualFold(b.UpstreamModel, cleanRaw)) {
			rank = 0
		} else if preferredStyle != "" && strings.EqualFold(string(b.APIStyle), preferredStyle) {
			rank = 1
		} else if b.SourceType == "subscription" {
			rank = 2
		}
		candidates = append(candidates, ranked{backend: b, rank: rank})
	}
	slices.SortStableFunc(candidates, func(a, b ranked) int {
		if a.rank != b.rank {
			return a.rank - b.rank
		}
		return a.backend.Priority - b.backend.Priority
	})

	limit := len(candidates)
	if limit > 5 {
		limit = 5
	}
	members := make([]profile.RoutingGroupMember, 0, limit)
	for i := 0; i < limit; i++ {
		b := candidates[i].backend
		members = append(members, profile.RoutingGroupMember{
			ID:         b.ProviderID + "/" + b.ModelID,
			ProviderID: b.ProviderID,
			ModelID:    b.ModelID,
			Enabled:    true,
			Weight:     1,
		})
	}
	return members
}

// AgentDisplayName returns the human name for a supported agent ID.
func AgentDisplayName(agentID string) string {
	if d, ok := findAgentDef(agentID); ok {
		return d.Name
	}
	return agentID
}

// List returns live status for all supported local Agents.
func List(store *profile.Store, opts Options) []AgentStatus {
	opts = defaultOptions(opts)
	port, _ := proxyPortAndURL(store)
	out := make([]AgentStatus, 0, len(supportedAgents))
	for _, def := range supportedAgents {
		cfgPath := agentConfigPath(def.ID, opts)
		target := resolveLaunch(def, opts)
		st := AgentStatus{
			ID:         def.ID,
			Name:       def.Name,
			LaunchKind: target.kind,
			Installed:  target.path != "" || def.ExtensionID != "" && hasExtension(opts.HomeDir, def.ExtensionID),
			HasConfig:  hasAgentConfig(cfgPath),
			ConfigPath: cfgPath,
			HasBackup:  hasBackup(def.ID, opts),
		}
		connected, groupID, rawModel := inspectAgentConfig(def.ID, cfgPath, port)
		st.Connected = connected
		st.GroupID = groupID
		st.CurrentModelRaw = rawModel
		out = append(out, st)
	}
	return out
}

// Bind configures one Agent to call clovapi's local gateway using ONLY a
// configured RoutingGroup. Rejects raw provider/model IDs or disabled/unknown groups.
func Bind(store *profile.Store, agentID, groupID string, opts Options) (AgentStatus, error) {
	opts = defaultOptions(opts)
	def, ok := findAgentDef(agentID)
	if !ok {
		return AgentStatus{}, fmt.Errorf("unsupported agent %q", agentID)
	}
	if store == nil {
		return AgentStatus{}, fmt.Errorf("profile store unavailable")
	}
	cleanGroupID := strings.TrimPrefix(strings.TrimSpace(groupID), profile.GroupModelPrefix)
	group, ok := store.FindRoutingGroup(cleanGroupID)
	if !ok || !group.Enabled {
		return AgentStatus{}, fmt.Errorf("agent can only be bound to an enabled routing group (not found: %q)", groupID)
	}
	hasEnabledMember := false
	for _, m := range group.Members {
		if m.Enabled {
			hasEnabledMember = true
			break
		}
	}
	if !hasEnabledMember {
		return AgentStatus{}, fmt.Errorf("routing group %q has no enabled models", group.ID)
	}

	cfgPath := agentConfigPath(def.ID, opts)
	if err := ensureBackup(def.ID, cfgPath, opts); err != nil {
		return AgentStatus{}, fmt.Errorf("backup %s config: %w", def.ID, err)
	}
	if err := os.MkdirAll(filepath.Dir(cfgPath), 0o700); err != nil {
		return AgentStatus{}, err
	}

	port, baseRoot := proxyPortAndURL(store)
	groupModel := profile.GroupModelPrefix + group.ID
	if err := writeAgentConfig(def.ID, cfgPath, baseRoot+profile.AgentIngressPrefix, groupModel, group.Name); err != nil {
		return AgentStatus{}, err
	}

	connected, resolvedGroup, rawModel := inspectAgentConfig(def.ID, cfgPath, port)
	return AgentStatus{
		ID:              def.ID,
		Name:            def.Name,
		Installed:       isAgentInstalled(def, opts),
		HasConfig:       hasAgentConfig(cfgPath),
		ConfigPath:      cfgPath,
		Connected:       connected,
		GroupID:         resolvedGroup,
		CurrentModelRaw: rawModel,
		HasBackup:       hasBackup(def.ID, opts),
	}, nil
}

// Restore reverts an Agent's config file from clovapi's pre-bind backup,
// or detaches clovapi overrides if no backup exists.
func Restore(store *profile.Store, agentID string, opts Options) (AgentStatus, error) {
	opts = defaultOptions(opts)
	def, ok := findAgentDef(agentID)
	if !ok {
		return AgentStatus{}, fmt.Errorf("unsupported agent %q", agentID)
	}
	cfgPath := agentConfigPath(def.ID, opts)
	port, _ := proxyPortAndURL(store)
	if hasBackup(def.ID, opts) {
		if err := restoreBackup(def.ID, cfgPath, opts); err != nil {
			return AgentStatus{}, err
		}
	} else if connected, _, _ := inspectAgentConfig(def.ID, cfgPath, port); connected {
		if err := detachAgentConfig(def.ID, cfgPath); err != nil {
			return AgentStatus{}, err
		}
	}
	connected, resolvedGroup, rawModel := inspectAgentConfig(def.ID, cfgPath, port)
	return AgentStatus{
		ID:              def.ID,
		Name:            def.Name,
		Installed:       isAgentInstalled(def, opts),
		HasConfig:       hasAgentConfig(cfgPath),
		ConfigPath:      cfgPath,
		Connected:       connected,
		GroupID:         resolvedGroup,
		CurrentModelRaw: rawModel,
		HasBackup:       hasBackup(def.ID, opts),
	}, nil
}

func findAgentDef(id string) (agentDef, bool) {
	trimmed := strings.TrimSpace(id)
	for _, d := range supportedAgents {
		if d.ID == trimmed {
			return d, true
		}
	}
	return agentDef{}, false
}

// --- Backups ---

type backupMeta struct {
	Existed bool   `json:"existed"`
	Path    string `json:"path"`
}

func backupPaths(agentID string, opts Options) (metaPath, dataPath string) {
	return filepath.Join(opts.BackupRoot, agentID+".meta.json"), filepath.Join(opts.BackupRoot, agentID+".bak")
}

func hasBackup(agentID string, opts Options) bool {
	if opts.BackupRoot == "" {
		return false
	}
	metaPath, _ := backupPaths(agentID, opts)
	_, err := os.Stat(metaPath)
	return err == nil
}

func ensureBackup(agentID, cfgPath string, opts Options) error {
	if opts.BackupRoot == "" || hasBackup(agentID, opts) {
		return nil
	}
	if err := os.MkdirAll(opts.BackupRoot, 0o700); err != nil {
		return err
	}
	metaPath, dataPath := backupPaths(agentID, opts)
	raw, err := os.ReadFile(cfgPath)
	existed := err == nil
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	if existed {
		if err := os.WriteFile(dataPath, raw, 0o600); err != nil {
			return err
		}
	}
	metaBytes, _ := json.Marshal(backupMeta{Existed: existed, Path: cfgPath})
	return os.WriteFile(metaPath, metaBytes, 0o600)
}

func restoreBackup(agentID, cfgPath string, opts Options) error {
	if opts.BackupRoot == "" {
		return fmt.Errorf("backup directory unavailable")
	}
	metaPath, dataPath := backupPaths(agentID, opts)
	metaRaw, err := os.ReadFile(metaPath)
	if err != nil {
		return fmt.Errorf("no backup found for %s", agentID)
	}
	var meta backupMeta
	if err := json.Unmarshal(metaRaw, &meta); err != nil {
		return err
	}
	if meta.Existed {
		orig, err := os.ReadFile(dataPath)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(cfgPath), 0o700); err != nil {
			return err
		}
		if err := os.WriteFile(cfgPath, orig, 0o600); err != nil {
			return err
		}
	} else {
		if err := os.Remove(cfgPath); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	_ = os.Remove(dataPath)
	_ = os.Remove(metaPath)
	return nil
}

// --- Per-Agent Config Inspectors & Writers ---

func isLocalGatewayURL(raw string, proxyPort int) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	host := strings.ToLower(strings.TrimSpace(u.Hostname()))
	if host != "127.0.0.1" && host != "localhost" && host != "::1" {
		return false
	}
	p, err := strconv.Atoi(u.Port())
	return err == nil && p == proxyPort
}

func extractGroupID(model string) string {
	trimmed := strings.TrimSpace(model)
	if after, ok := strings.CutPrefix(strings.ToLower(trimmed), "clovapi/"); ok {
		trimmed = strings.TrimSpace(trimmed[len(trimmed)-len(after):])
	}
	if after, ok := strings.CutPrefix(strings.ToLower(trimmed), profile.GroupModelPrefix); ok {
		return strings.TrimSpace(trimmed[len(trimmed)-len(after):])
	}
	return ""
}

func inspectAgentConfig(id, cfgPath string, proxyPort int) (connected bool, groupID string, rawModel string) {
	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return false, "", ""
	}
	switch id {
	case "claude-code", "claude-desktop":
		doc := readJSONMap(data)
		env, _ := doc["env"].(map[string]any)
		baseURL, _ := env["ANTHROPIC_BASE_URL"].(string)
		model, _ := env["ANTHROPIC_MODEL"].(string)
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "codex":
		text := string(data)
		mp := matchTOMLValue(text, `(?m)^\s*model_provider\s*=\s*["']([^"']+)["']`)
		model := matchTOMLValue(text, `(?m)^\s*model\s*=\s*["']([^"']+)["']`)
		baseURL := extractTOMLSectionValue(text, "model_providers.clovapi", "base_url")
		connected = strings.EqualFold(mp, "clovapi") && isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, model

	case "kimi-code":
		text := string(data)
		model := matchTOMLValue(text, `(?m)^\s*default_model\s*=\s*["']([^"']+)["']`)
		baseURL := extractTOMLSectionValue(text, "providers.clovapi", "base_url")
		connected = isLocalGatewayURL(baseURL, proxyPort) && extractGroupID(model) != ""
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, model

	case "opencode":
		doc := readJSONMap(data)
		model, _ := doc["model"].(string)
		providers, _ := doc["provider"].(map[string]any)
		clov, _ := providers["clovapi"].(map[string]any)
		optsMap, _ := clov["options"].(map[string]any)
		baseURL, _ := optsMap["baseURL"].(string)
		connected = strings.HasPrefix(strings.ToLower(strings.TrimSpace(model)), "clovapi/") && isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "gemini-cli":
		kv := parseEnvFile(string(data))
		baseURL := kv["GOOGLE_GEMINI_BASE_URL"]
		model := kv["GEMINI_MODEL"]
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, model

	case "antigravity":
		doc := readJSONMap(data)
		baseURL, _ := doc["gatewayUrl"].(string)
		if baseURL == "" {
			if env, _ := doc["env"].(map[string]any); env != nil {
				baseURL, _ = env["GOOGLE_GEMINI_BASE_URL"].(string)
			}
		}
		model, _ := doc["model"].(string)
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "cursor":
		doc := readJSONMap(data)
		baseURL, _ := doc["openaiBaseUrl"].(string)
		m, _ := doc["model"].(map[string]any)
		modelID, _ := m["modelId"].(string)
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(modelID)
		}
		return connected, groupID, strings.TrimSpace(modelID)

	case "zed":
		doc := readJSONMap(data)
		lms, _ := doc["language_models"].(map[string]any)
		oc, _ := lms["openai_compatible"].(map[string]any)
		clov, _ := oc["clovapi"].(map[string]any)
		apiURL, _ := clov["api_url"].(string)
		asst, _ := doc["assistant"].(map[string]any)
		dm, _ := asst["default_model"].(map[string]any)
		model, _ := dm["model"].(string)
		prov, _ := dm["provider"].(string)
		connected = strings.EqualFold(prov, "clovapi") && isLocalGatewayURL(apiURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "vscode":
		doc := readJSONMap(data)
		baseURL, _ := doc["clovapi.gatewayUrl"].(string)
		model, _ := doc["clovapi.model"].(string)
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "copilot", "qwen-code":
		doc := readJSONMap(data)
		env, _ := doc["env"].(map[string]any)
		baseURL, _ := env["OPENAI_BASE_URL"].(string)
		model, _ := doc["model"].(string)
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "cline":
		doc := readJSONMap(data)
		last, _ := doc["lastUsedProvider"].(string)
		provs, _ := doc["providers"].(map[string]any)
		compat, _ := provs["openai-compatible"].(map[string]any)
		st, _ := compat["settings"].(map[string]any)
		baseURL, _ := st["openAiBaseUrl"].(string)
		model, _ := st["openAiModelId"].(string)
		connected = last == "openai-compatible" && isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "kilocode", "roocode":
		doc := readJSONMap(data)
		baseURL, _ := doc["openAiBaseUrl"].(string)
		model, _ := doc["openAiModelId"].(string)
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "goose":
		text := string(data)
		baseURL := matchYAMLKey(text, "OPENAI_HOST")
		model := matchYAMLKey(text, "GOOSE_MODEL")
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, model

	case "hermes":
		text := string(data)
		prov := matchYAMLKey(text, "provider")
		model := matchYAMLKey(text, "default")
		baseURL := matchYAMLKey(text, "base_url")
		connected = strings.EqualFold(prov, "clovapi") && isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, model

	case "dsh":
		return inspectDshYAML(string(data), proxyPort)

	case "openclaw":
		doc := readJSONMap(data)
		agentsMap, _ := doc["agents"].(map[string]any)
		defs, _ := agentsMap["defaults"].(map[string]any)
		modelObj, _ := defs["model"].(map[string]any)
		primary, _ := modelObj["primary"].(string)
		modelsMap, _ := doc["models"].(map[string]any)
		provs, _ := modelsMap["providers"].(map[string]any)
		clov, _ := provs["clovapi"].(map[string]any)
		baseURL, _ := clov["baseUrl"].(string)
		connected = strings.HasPrefix(strings.ToLower(strings.TrimSpace(primary)), "clovapi/") && isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(primary)
		}
		return connected, groupID, strings.TrimSpace(primary)

	case "qoder", "codebuddy":
		doc := readJSONMap(data)
		provs, _ := doc["providers"].(map[string]any)
		clov, _ := provs["clovapi"].(map[string]any)
		baseURL, _ := clov["baseUrl"].(string)
		model, _ := doc["model"].(string)
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "droid":
		doc := readJSONMap(data)
		model, _ := doc["model"].(string)
		customs, _ := doc["customModels"].([]any)
		baseURL := ""
		for _, item := range customs {
			row, _ := item.(map[string]any)
			if row != nil && strings.EqualFold(fmt.Sprint(row["id"]), "clovapi") {
				baseURL, _ = row["baseUrl"].(string)
				break
			}
		}
		connected = isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "nanobot":
		doc := readJSONMap(data)
		agentsMap, _ := doc["agents"].(map[string]any)
		defs, _ := agentsMap["defaults"].(map[string]any)
		prov, _ := defs["provider"].(string)
		model, _ := defs["model"].(string)
		provs, _ := doc["providers"].(map[string]any)
		clov, _ := provs["clovapi"].(map[string]any)
		apiBase, _ := clov["apiBase"].(string)
		connected = strings.EqualFold(prov, "clovapi") && isLocalGatewayURL(apiBase, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "pi":
		doc := readJSONMap(data)
		prov, _ := doc["defaultProvider"].(string)
		model, _ := doc["defaultModel"].(string)
		provs, _ := doc["customProviders"].(map[string]any)
		clov, _ := provs["clovapi"].(map[string]any)
		baseURL, _ := clov["baseUrl"].(string)
		connected = strings.EqualFold(prov, "clovapi") && isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)

	case "cherrystudio":
		doc := readJSONMap(data)
		provs, _ := doc["providers"].(map[string]any)
		clov, _ := provs["clovapi"].(map[string]any)
		apiHost, _ := clov["apiHost"].(string)
		model, _ := clov["model"].(string)
		connected = isLocalGatewayURL(apiHost, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, strings.TrimSpace(model)
	}
	return false, "", ""
}

func writeAgentConfig(id, cfgPath, baseRoot, groupModel, groupName string) error {
	baseV1 := baseRoot + "/v1"
	switch id {
	case "claude-code", "claude-desktop":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			env := ensureChildMap(doc, "env")
			env["ANTHROPIC_BASE_URL"] = baseRoot
			if tok, _ := env["ANTHROPIC_AUTH_TOKEN"].(string); strings.TrimSpace(tok) == "" {
				env["ANTHROPIC_AUTH_TOKEN"] = "clovapi"
			}
			env["ANTHROPIC_MODEL"] = groupModel
		})

	case "codex":
		return writeTOMLWithProviderSection(cfgPath, "model_provider", "model", "model_providers.clovapi", []string{
			`name = "clovapi"`,
			fmt.Sprintf("base_url = %q", baseV1),
			`wire_api = "responses"`,
			"requires_openai_auth = false",
			`experimental_bearer_token = "clovapi"`,
		}, groupModel)

	case "kimi-code":
		return writeTOMLWithProviderSection(cfgPath, "", "default_model", "providers.clovapi", []string{
			`type = "openai_legacy"`,
			fmt.Sprintf("base_url = %q", baseV1),
			`api_key = "clovapi"`,
		}, groupModel)

	case "opencode":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			if _, ok := doc["$schema"]; !ok {
				doc["$schema"] = "https://opencode.ai/config.json"
			}
			doc["model"] = "clovapi/" + groupModel
			providers := ensureChildMap(doc, "provider")
			clov := ensureChildMap(providers, "clovapi")
			clov["npm"] = "@ai-sdk/openai-compatible"
			clov["name"] = "clovapi"
			clov["options"] = map[string]any{"baseURL": baseV1, "apiKey": "clovapi"}
			models := ensureChildMap(clov, "models")
			models[groupModel] = map[string]any{"name": groupName}
		})

	case "gemini-cli":
		return writeGeminiEnv(cfgPath, baseRoot, groupModel)

	case "antigravity":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["gatewayUrl"] = baseRoot
			doc["model"] = groupModel
			env := ensureChildMap(doc, "env")
			env["GOOGLE_GEMINI_BASE_URL"] = baseRoot
			env["GEMINI_API_KEY"] = "clovapi"
			env["GEMINI_MODEL"] = groupModel
		})

	case "cursor":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["openaiBaseUrl"] = baseV1
			doc["hasChangedDefaultModel"] = true
			doc["model"] = map[string]any{
				"modelId":        groupModel,
				"displayModelId": groupModel,
				"displayName":    groupName,
			}
		})

	case "zed":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			lms := ensureChildMap(doc, "language_models")
			oc := ensureChildMap(lms, "openai_compatible")
			oc["clovapi"] = map[string]any{
				"api_url": baseV1,
				"available_models": []map[string]any{{
					"name":         groupModel,
					"display_name": groupName,
					"max_tokens":   200000,
				}},
			}
			asst := ensureChildMap(doc, "assistant")
			asst["default_model"] = map[string]any{"provider": "clovapi", "model": groupModel}
		})

	case "vscode":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["clovapi.gatewayUrl"] = baseV1
			doc["clovapi.model"] = groupModel
		})

	case "copilot", "qwen-code":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["model"] = groupModel
			env := ensureChildMap(doc, "env")
			env["OPENAI_BASE_URL"] = baseV1
			env["OPENAI_API_KEY"] = "clovapi"
		})

	case "cline":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["lastUsedProvider"] = "openai-compatible"
			provs := ensureChildMap(doc, "providers")
			compat := ensureChildMap(provs, "openai-compatible")
			compat["settings"] = map[string]any{
				"openAiBaseUrl": baseV1,
				"openAiApiKey":  "clovapi",
				"openAiModelId": groupModel,
			}
		})

	case "kilocode", "roocode":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["apiProvider"] = "openai"
			doc["openAiBaseUrl"] = baseV1
			doc["openAiApiKey"] = "clovapi"
			doc["openAiModelId"] = groupModel
		})

	case "goose":
		return writeGooseYAML(cfgPath, baseRoot, groupModel)

	case "hermes":
		return writeHermesYAML(cfgPath, baseV1, groupModel)

	case "dsh":
		return writeDshYAML(cfgPath, baseV1, groupModel, groupName)

	case "openclaw":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			agentsMap := ensureChildMap(doc, "agents")
			defs := ensureChildMap(agentsMap, "defaults")
			defs["model"] = map[string]any{"primary": "clovapi/" + groupModel}
			modelsMap := ensureChildMap(doc, "models")
			provs := ensureChildMap(modelsMap, "providers")
			provs["clovapi"] = map[string]any{
				"baseUrl": baseV1,
				"apiKey":  "clovapi",
				"api":     "openai-completions",
				"models":  []map[string]any{{"id": groupModel, "name": groupName}},
			}
		})

	case "qoder", "codebuddy":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["model"] = groupModel
			provs := ensureChildMap(doc, "providers")
			provs["clovapi"] = map[string]any{
				"baseUrl": baseV1,
				"apiKey":  "clovapi",
				"model":   groupModel,
			}
		})

	case "droid":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["model"] = groupModel
			var kept []any
			if cur, ok := doc["customModels"].([]any); ok {
				for _, item := range cur {
					if m, _ := item.(map[string]any); m != nil && strings.EqualFold(fmt.Sprint(m["id"]), "clovapi") {
						continue
					}
					kept = append(kept, item)
				}
			}
			kept = append(kept, map[string]any{
				"id":          "clovapi",
				"displayName": groupName,
				"model":       groupModel,
				"baseUrl":     baseV1,
				"apiKey":      "clovapi",
				"provider":    "openai",
			})
			doc["customModels"] = kept
		})

	case "nanobot":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			agentsMap := ensureChildMap(doc, "agents")
			defs := ensureChildMap(agentsMap, "defaults")
			defs["provider"] = "clovapi"
			defs["model"] = groupModel
			provs := ensureChildMap(doc, "providers")
			provs["clovapi"] = map[string]any{"apiBase": baseV1, "apiKey": "clovapi"}
		})

	case "pi":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			doc["defaultProvider"] = "clovapi"
			doc["defaultModel"] = groupModel
			provs := ensureChildMap(doc, "customProviders")
			provs["clovapi"] = map[string]any{
				"baseUrl": baseV1,
				"apiKey":  "clovapi",
				"models":  []string{groupModel},
			}
		})

	case "cherrystudio":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			provs := ensureChildMap(doc, "providers")
			provs["clovapi"] = map[string]any{
				"name":    "clovapi",
				"apiHost": baseRoot,
				"apiKey":  "clovapi",
				"model":   groupModel,
			}
		})
	}
	return fmt.Errorf("unsupported agent %q", id)
}

func detachAgentConfig(id, cfgPath string) error {
	data, err := os.ReadFile(cfgPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	switch id {
	case "claude-code", "claude-desktop":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			if env, ok := doc["env"].(map[string]any); ok {
				delete(env, "ANTHROPIC_BASE_URL")
				if tok, _ := env["ANTHROPIC_AUTH_TOKEN"].(string); tok == "clovapi" {
					delete(env, "ANTHROPIC_AUTH_TOKEN")
				}
				if m, _ := env["ANTHROPIC_MODEL"].(string); extractGroupID(m) != "" {
					delete(env, "ANTHROPIC_MODEL")
				}
				if len(env) == 0 {
					delete(doc, "env")
				}
			}
		})
	case "opencode":
		return updateJSONFile(cfgPath, func(doc map[string]any) {
			if m, _ := doc["model"].(string); strings.HasPrefix(strings.ToLower(m), "clovapi/") {
				delete(doc, "model")
			}
			if prov, ok := doc["provider"].(map[string]any); ok {
				delete(prov, "clovapi")
				if len(prov) == 0 {
					delete(doc, "provider")
				}
			}
		})
	case "codex", "kimi-code":
		lines := strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")
		out := make([]string, 0, len(lines))
		inClovapi := false
		for _, line := range lines {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "[") {
				inClovapi = strings.EqualFold(trimmed, "[model_providers.clovapi]") || strings.EqualFold(trimmed, "[providers.clovapi]")
				if inClovapi {
					continue
				}
			}
			if inClovapi {
				continue
			}
			if strings.Contains(trimmed, `"clovapi"`) && strings.HasPrefix(trimmed, "model_provider") {
				continue
			}
			if strings.Contains(trimmed, `"group/`) && (strings.HasPrefix(trimmed, "model") || strings.HasPrefix(trimmed, "default_model")) {
				continue
			}
			out = append(out, line)
		}
		return os.WriteFile(cfgPath, []byte(strings.Join(out, "\n")), 0o600)
	case "gemini-cli":
		lines := strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")
		out := make([]string, 0, len(lines))
		for _, line := range lines {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "GOOGLE_GEMINI_BASE_URL=") ||
				strings.HasPrefix(trimmed, "GEMINI_MODEL=group/") ||
				trimmed == "GEMINI_API_KEY=clovapi" {
				continue
			}
			out = append(out, line)
		}
		return os.WriteFile(cfgPath, []byte(strings.Join(out, "\n")), 0o600)
	case "dsh":
		updated := detachDshYAML(string(data))
		return os.WriteFile(cfgPath, []byte(updated), 0o600)
	default:
		// Generic JSON cleanup for remaining agents without backup
		if strings.HasSuffix(cfgPath, ".json") {
			return updateJSONFile(cfgPath, func(doc map[string]any) {
				delete(doc, "gatewayUrl")
				delete(doc, "openaiBaseUrl")
				delete(doc, "clovapi.gatewayUrl")
				delete(doc, "clovapi.model")
				if prov, ok := doc["providers"].(map[string]any); ok {
					delete(prov, "clovapi")
				}
				if prov, ok := doc["customProviders"].(map[string]any); ok {
					delete(prov, "clovapi")
				}
			})
		}
	}
	return nil
}

// --- File Helpers ---

func readJSONMap(data []byte) map[string]any {
	doc := map[string]any{}
	_ = json.Unmarshal(data, &doc)
	return doc
}

func updateJSONFile(cfgPath string, fn func(doc map[string]any)) error {
	doc := map[string]any{}
	if raw, err := os.ReadFile(cfgPath); err == nil && len(strings.TrimSpace(string(raw))) > 0 {
		if err := json.Unmarshal(raw, &doc); err != nil {
			return fmt.Errorf("parse %s: %w", cfgPath, err)
		}
	}
	fn(doc)
	return writePrettyJSON(cfgPath, doc)
}

func ensureChildMap(parent map[string]any, key string) map[string]any {
	if child, ok := parent[key].(map[string]any); ok && child != nil {
		return child
	}
	child := map[string]any{}
	parent[key] = child
	return child
}

func writeTOMLWithProviderSection(cfgPath, providerKey, modelKey, sectionName string, sectionLines []string, groupModel string) error {
	existing := ""
	if raw, err := os.ReadFile(cfgPath); err == nil {
		existing = string(raw)
	}
	lines := strings.Split(strings.ReplaceAll(existing, "\r\n", "\n"), "\n")
	filtered := make([]string, 0, len(lines))
	inSection := false
	targetHeader := "[" + sectionName + "]"
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "[") {
			inSection = strings.EqualFold(trimmed, targetHeader)
			if inSection {
				continue
			}
		}
		if inSection {
			continue
		}
		filtered = append(filtered, line)
	}
	if providerKey != "" {
		filtered = upsertTOMLTopKey(filtered, providerKey, `"clovapi"`)
	}
	if modelKey != "" {
		filtered = upsertTOMLTopKey(filtered, modelKey, fmt.Sprintf("%q", groupModel))
	}
	for len(filtered) > 0 && strings.TrimSpace(filtered[len(filtered)-1]) == "" {
		filtered = filtered[:len(filtered)-1]
	}
	if len(filtered) > 0 {
		filtered = append(filtered, "")
	}
	filtered = append(filtered, targetHeader)
	filtered = append(filtered, sectionLines...)
	filtered = append(filtered, "")
	return os.WriteFile(cfgPath, []byte(strings.Join(filtered, "\n")), 0o600)
}

func upsertTOMLTopKey(lines []string, key, valueLiteral string) []string {
	firstSection := len(lines)
	for i, line := range lines {
		if strings.HasPrefix(strings.TrimSpace(line), "[") {
			firstSection = i
			break
		}
	}
	prefixRe := regexp.MustCompile(`^\s*` + regexp.QuoteMeta(key) + `\s*=`)
	for i := 0; i < firstSection; i++ {
		if prefixRe.MatchString(lines[i]) {
			lines[i] = key + " = " + valueLiteral
			return lines
		}
	}
	return slices.Insert(lines, 0, key+" = "+valueLiteral)
}

func extractTOMLSectionValue(text, sectionName, key string) string {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	inTarget := false
	targetHeader := "[" + strings.ToLower(sectionName) + "]"
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "[") {
			inTarget = strings.EqualFold(trimmed, targetHeader)
			continue
		}
		if inTarget {
			if m := matchTOMLValue(line, `^\s*`+regexp.QuoteMeta(key)+`\s*=\s*["']([^"']+)["']`); m != "" {
				return m
			}
		}
	}
	return ""
}

func writeGooseYAML(cfgPath, baseRoot, groupModel string) error {
	existing := ""
	if raw, err := os.ReadFile(cfgPath); err == nil {
		existing = string(raw)
	}
	lines := strings.Split(strings.ReplaceAll(existing, "\r\n", "\n"), "\n")
	updates := map[string]string{
		"GOOSE_PROVIDER": "openai",
		"GOOSE_MODEL":    groupModel,
		"OPENAI_HOST":    baseRoot,
		"OPENAI_API_KEY": "clovapi",
	}
	seen := map[string]bool{}
	out := make([]string, 0, len(lines)+4)
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		k, _, ok := strings.Cut(trimmed, ":")
		if ok {
			key := strings.TrimSpace(k)
			if val, replace := updates[key]; replace {
				out = append(out, fmt.Sprintf("%s: %s", key, val))
				seen[key] = true
				continue
			}
		}
		out = append(out, line)
	}
	for _, k := range []string{"GOOSE_PROVIDER", "GOOSE_MODEL", "OPENAI_HOST", "OPENAI_API_KEY"} {
		if !seen[k] {
			out = append(out, fmt.Sprintf("%s: %s", k, updates[k]))
		}
	}
	return os.WriteFile(cfgPath, []byte(strings.Join(out, "\n")+"\n"), 0o600)
}

func writeHermesYAML(cfgPath, baseV1, groupModel string) error {
	content := fmt.Sprintf("model:\n  provider: clovapi\n  default: %s\nproviders:\n  clovapi:\n    base_url: %s\n    api_key: clovapi\n", groupModel, baseV1)
	if raw, err := os.ReadFile(cfgPath); err == nil && len(strings.TrimSpace(string(raw))) > 0 {
		// Append/replace cleanly while keeping backup for exact restore
		content = string(raw) + "\n" + content
	}
	return os.WriteFile(cfgPath, []byte(content), 0o600)
}

func leadingSpaces(line string) int {
	n := 0
	for n < len(line) && line[n] == ' ' {
		n++
	}
	return n
}

func yamlKeyMatch(trimmed, key string) bool {
	if !strings.HasPrefix(trimmed, key+":") {
		return false
	}
	rest := trimmed[len(key)+1:]
	return rest == "" || strings.HasPrefix(rest, " ") || strings.HasPrefix(rest, "\t")
}

// findYAMLKeyBlock locates a mapping key at the direct child level of [start, end).
// Returns (keyLine, blockEnd, keyIndent, found).
func findYAMLKeyBlock(lines []string, start, end int, key string) (int, int, int, bool) {
	siblingIndent := -1
	keyLine := -1
	for i := start; i < end; i++ {
		trimmed := strings.TrimSpace(lines[i])
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		ind := leadingSpaces(lines[i])
		if siblingIndent < 0 {
			siblingIndent = ind
		}
		if ind < siblingIndent {
			break
		}
		if ind == siblingIndent && yamlKeyMatch(trimmed, key) {
			keyLine = i
			break
		}
	}
	if keyLine < 0 {
		return 0, 0, 0, false
	}
	lastNonBlank := keyLine
	for j := keyLine + 1; j < end; j++ {
		trimmed := strings.TrimSpace(lines[j])
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		if leadingSpaces(lines[j]) <= siblingIndent {
			break
		}
		lastNonBlank = j
	}
	return keyLine, lastNonBlank + 1, siblingIndent, true
}

func replaceLineRange(lines []string, start, end int, replacement []string) []string {
	out := make([]string, 0, len(lines)-(end-start)+len(replacement))
	out = append(out, lines[:start]...)
	out = append(out, replacement...)
	out = append(out, lines[end:]...)
	return out
}

func dshProviderBlock(indent int, baseV1, groupModel, groupName string) []string {
	p0 := strings.Repeat(" ", indent)
	p1 := strings.Repeat(" ", indent+2)
	p2 := strings.Repeat(" ", indent+4)
	display := strings.TrimSpace(groupName)
	if display == "" {
		display = "clovapi"
	}
	return []string{
		p0 + "clovapi:",
		p1 + "displayName: " + strconv.Quote(display),
		p1 + "api: openai-completions",
		p1 + "baseURL: " + strconv.Quote(baseV1),
		p1 + "apiKeyEnv: CLOVAPI_API_KEY",
		p1 + "models:",
		p2 + "- id: " + strconv.Quote(groupModel),
	}
}

func dshHomeDir(opts Options) string {
	if d := strings.TrimSpace(opts.EnvLookup("DSH_HOME")); d != "" {
		return d
	}
	return filepath.Join(opts.HomeDir, ".dsh")
}

func dshConfigPath(opts Options) string {
	home := dshHomeDir(opts)
	for _, prof := range []string{"desktop", "cli", "web"} {
		p := filepath.Join(home, "profiles", prof, "cordis.patch.yml")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	if entries, err := os.ReadDir(filepath.Join(home, "profiles")); err == nil {
		for _, e := range entries {
			if !e.IsDir() {
				continue
			}
			p := filepath.Join(home, "profiles", e.Name(), "cordis.patch.yml")
			if _, err := os.Stat(p); err == nil {
				return p
			}
		}
	}
	homePatch := filepath.Join(home, "cordis.patch.yml")
	if _, err := os.Stat(homePatch); err == nil {
		return homePatch
	}
	settingsPath := filepath.Join(home, "settings.yaml")
	if _, err := os.Stat(settingsPath); err == nil {
		return settingsPath
	}
	return homePatch
}

func dshHomeDirFromConfigPath(cfgPath string) string {
	dir := filepath.Dir(cfgPath)
	if filepath.Base(cfgPath) == "cordis.patch.yml" && filepath.Base(filepath.Dir(dir)) == "profiles" {
		return filepath.Dir(filepath.Dir(dir))
	}
	return dir
}

func findCordisPatchEntry(lines []string, entryID string) (int, int, bool) {
	start := -1
	for i, line := range lines {
		trimmed := strings.TrimSpace(line)
		if leadingSpaces(line) == 0 && strings.HasPrefix(trimmed, "-") {
			rest := strings.TrimSpace(strings.TrimPrefix(trimmed, "-"))
			if yamlKeyMatch(rest, "id") {
				val := strings.Trim(strings.TrimSpace(strings.TrimPrefix(rest, "id:")), `"'`)
				if val == entryID {
					start = i
					break
				}
			}
		}
	}
	if start < 0 {
		return 0, 0, false
	}
	lastNonBlank := start
	for j := start + 1; j < len(lines); j++ {
		trimmed := strings.TrimSpace(lines[j])
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		if leadingSpaces(lines[j]) == 0 && strings.HasPrefix(trimmed, "-") {
			break
		}
		lastNonBlank = j
	}
	return start, lastNonBlank + 1, true
}

func upsertYAMLChildScalars(lines []string, start, end, indent int, updates map[string]string, order []string) []string {
	prefix := strings.Repeat(" ", indent)
	seen := map[string]bool{}
	out := make([]string, 0, end-start+len(order))
	for i := start; i < end; i++ {
		trimmed := strings.TrimSpace(lines[i])
		if leadingSpaces(lines[i]) == indent {
			replaced := false
			for _, k := range order {
				if yamlKeyMatch(trimmed, k) {
					out = append(out, prefix+k+": "+updates[k])
					seen[k] = true
					replaced = true
					break
				}
			}
			if replaced {
				continue
			}
		}
		out = append(out, lines[i])
	}
	for _, k := range order {
		if !seen[k] {
			out = append(out, prefix+k+": "+updates[k])
		}
	}
	return replaceLineRange(lines, start, end, out)
}

func inspectDshCordisPatchYAML(text string, proxyPort int) (bool, string, string) {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	var prov, model, baseURL string
	if s, e, ok := findCordisPatchEntry(lines, "agent-default-model"); ok {
		block := strings.Join(lines[s:e], "\n")
		prov = matchYAMLKey(block, "provider")
		model = matchYAMLKey(block, "model")
	}
	if ls, le, ok := findCordisPatchEntry(lines, "llm-pi-ai"); ok {
		if cs, ce, _, ok := findYAMLKeyBlock(lines, ls+1, le, "config"); ok {
			if ps, pe, _, ok := findYAMLKeyBlock(lines, cs+1, ce, "providers"); ok {
				if ps2, pe2, _, ok := findYAMLKeyBlock(lines, ps+1, pe, "clovapi"); ok {
					baseURL = matchYAMLKey(strings.Join(lines[ps2:pe2], "\n"), "baseURL")
				}
			}
		}
	}
	connected := strings.EqualFold(prov, "clovapi") && isLocalGatewayURL(baseURL, proxyPort)
	groupID := ""
	if connected {
		groupID = extractGroupID(model)
	}
	return connected, groupID, model
}

func updateDshCordisPatchYAML(existing, baseV1, groupModel, groupName string) string {
	normalized := strings.ReplaceAll(existing, "\r\n", "\n")
	var lines []string
	if strings.TrimSpace(normalized) != "" {
		lines = strings.Split(strings.TrimRight(normalized, "\n"), "\n")
	}
	if len(lines) == 1 && strings.TrimSpace(lines[0]) == "[]" {
		lines = nil
	}

	if s, e, ok := findCordisPatchEntry(lines, "agent-default-model"); ok {
		if cs, ce, cInd, ok := findYAMLKeyBlock(lines, s+1, e, "config"); ok {
			childInd := cInd + 2
			for i := cs + 1; i < ce; i++ {
				if t := strings.TrimSpace(lines[i]); t != "" && !strings.HasPrefix(t, "#") {
					childInd = leadingSpaces(lines[i])
					break
				}
			}
			lines = upsertYAMLChildScalars(lines, cs+1, ce, childInd, map[string]string{
				"provider": "clovapi",
				"model":    strconv.Quote(groupModel),
			}, []string{"provider", "model"})
		} else {
			lines = replaceLineRange(lines, e, e, []string{
				"  config:",
				"    provider: clovapi",
				"    model: " + strconv.Quote(groupModel),
			})
		}
	} else {
		lines = append(lines,
			"- id: agent-default-model",
			`  name: "@deepseek-ai/dsh-agent-default-model"`,
			"  config:",
			"    provider: clovapi",
			"    model: "+strconv.Quote(groupModel),
		)
	}

	if ls, le, ok := findCordisPatchEntry(lines, "llm-pi-ai"); ok {
		if cs, ce, cInd, ok := findYAMLKeyBlock(lines, ls+1, le, "config"); ok {
			if ps, pe, pInd, ok := findYAMLKeyBlock(lines, cs+1, ce, "providers"); ok {
				if ks, ke, kInd, ok := findYAMLKeyBlock(lines, ps+1, pe, "clovapi"); ok {
					lines = replaceLineRange(lines, ks, ke, dshProviderBlock(kInd, baseV1, groupModel, groupName))
				} else {
					childInd := pInd + 2
					for i := ps + 1; i < pe; i++ {
						if t := strings.TrimSpace(lines[i]); t != "" && !strings.HasPrefix(t, "#") {
							childInd = leadingSpaces(lines[i])
							break
						}
					}
					lines = replaceLineRange(lines, pe, pe, dshProviderBlock(childInd, baseV1, groupModel, groupName))
				}
			} else {
				provInd := cInd + 2
				insert := append([]string{strings.Repeat(" ", provInd) + "providers:"}, dshProviderBlock(provInd+2, baseV1, groupModel, groupName)...)
				lines = replaceLineRange(lines, ce, ce, insert)
			}
		} else {
			insert := append([]string{"  config:", "    providers:"}, dshProviderBlock(6, baseV1, groupModel, groupName)...)
			lines = replaceLineRange(lines, le, le, insert)
		}
	} else {
		lines = append(lines,
			"- id: llm-pi-ai",
			`  name: "@deepseek-ai/dsh-llm-pi-ai"`,
			"  config:",
			"    providers:",
		)
		lines = append(lines, dshProviderBlock(6, baseV1, groupModel, groupName)...)
	}

	return strings.Join(lines, "\n") + "\n"
}

func detachDshCordisPatchYAML(existing string) string {
	normalized := strings.ReplaceAll(existing, "\r\n", "\n")
	if strings.TrimSpace(normalized) == "" {
		return existing
	}
	lines := strings.Split(strings.TrimRight(normalized, "\n"), "\n")
	if s, e, ok := findCordisPatchEntry(lines, "agent-default-model"); ok {
		if strings.EqualFold(matchYAMLKey(strings.Join(lines[s:e], "\n"), "provider"), "clovapi") {
			lines = replaceLineRange(lines, s, e, nil)
		}
	}
	if ls, le, ok := findCordisPatchEntry(lines, "llm-pi-ai"); ok {
		if cs, ce, _, ok := findYAMLKeyBlock(lines, ls+1, le, "config"); ok {
			if ps, pe, _, ok := findYAMLKeyBlock(lines, cs+1, ce, "providers"); ok {
				if ks, ke, _, ok := findYAMLKeyBlock(lines, ps+1, pe, "clovapi"); ok {
					lines = replaceLineRange(lines, ks, ke, nil)
				}
			}
		}
	}
	for len(lines) > 0 && strings.TrimSpace(lines[len(lines)-1]) == "" {
		lines = lines[:len(lines)-1]
	}
	if len(lines) == 0 {
		return "[]\n"
	}
	return strings.Join(lines, "\n") + "\n"
}

func inspectDshYAML(text string, proxyPort int) (bool, string, string) {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	if _, _, ok := findCordisPatchEntry(lines, "agent-default-model"); ok {
		return inspectDshCordisPatchYAML(text, proxyPort)
	}
	if _, _, ok := findCordisPatchEntry(lines, "llm-pi-ai"); ok {
		return inspectDshCordisPatchYAML(text, proxyPort)
	}
	var prov, model, baseURL string
	if s, e, _, ok := findYAMLKeyBlock(lines, 0, len(lines), "agent-default-model"); ok {
		block := strings.Join(lines[s:e], "\n")
		prov = matchYAMLKey(block, "provider")
		model = matchYAMLKey(block, "model")
	}
	if ls, le, _, ok := findYAMLKeyBlock(lines, 0, len(lines), "llm-pi-ai"); ok {
		if ps, pe, _, ok := findYAMLKeyBlock(lines, ls+1, le, "providers"); ok {
			if cs, ce, _, ok := findYAMLKeyBlock(lines, ps+1, pe, "clovapi"); ok {
				baseURL = matchYAMLKey(strings.Join(lines[cs:ce], "\n"), "baseURL")
			}
		}
	}
	connected := strings.EqualFold(prov, "clovapi") && isLocalGatewayURL(baseURL, proxyPort)
	groupID := ""
	if connected {
		groupID = extractGroupID(model)
	}
	return connected, groupID, model
}

func updateDshSettingsYAML(existing, baseV1, groupModel, groupName string) string {
	normalized := strings.ReplaceAll(existing, "\r\n", "\n")
	var lines []string
	if strings.TrimSpace(normalized) != "" {
		lines = strings.Split(strings.TrimRight(normalized, "\n"), "\n")
	}

	defaultBlock := []string{
		"agent-default-model:",
		"  provider: clovapi",
		"  model: " + strconv.Quote(groupModel),
	}
	if s, e, _, ok := findYAMLKeyBlock(lines, 0, len(lines), "agent-default-model"); ok {
		lines = replaceLineRange(lines, s, e, defaultBlock)
	} else {
		if len(lines) > 0 {
			lines = append(lines, "")
		}
		lines = append(lines, defaultBlock...)
	}

	if ls, le, lInd, ok := findYAMLKeyBlock(lines, 0, len(lines), "llm-pi-ai"); ok {
		if ps, pe, pInd, ok := findYAMLKeyBlock(lines, ls+1, le, "providers"); ok {
			if cs, ce, cInd, ok := findYAMLKeyBlock(lines, ps+1, pe, "clovapi"); ok {
				lines = replaceLineRange(lines, cs, ce, dshProviderBlock(cInd, baseV1, groupModel, groupName))
			} else {
				childIndent := pInd + 2
				for i := ps + 1; i < pe; i++ {
					if strings.TrimSpace(lines[i]) != "" && !strings.HasPrefix(strings.TrimSpace(lines[i]), "#") {
						childIndent = leadingSpaces(lines[i])
						break
					}
				}
				lines = replaceLineRange(lines, pe, pe, dshProviderBlock(childIndent, baseV1, groupModel, groupName))
			}
		} else {
			provIndent := lInd + 2
			for i := ls + 1; i < le; i++ {
				if strings.TrimSpace(lines[i]) != "" && !strings.HasPrefix(strings.TrimSpace(lines[i]), "#") {
					provIndent = leadingSpaces(lines[i])
					break
				}
			}
			insert := append([]string{strings.Repeat(" ", provIndent) + "providers:"}, dshProviderBlock(provIndent+2, baseV1, groupModel, groupName)...)
			lines = replaceLineRange(lines, le, le, insert)
		}
	} else {
		if len(lines) > 0 {
			lines = append(lines, "")
		}
		lines = append(lines, "llm-pi-ai:", "  providers:")
		lines = append(lines, dshProviderBlock(4, baseV1, groupModel, groupName)...)
	}

	return strings.Join(lines, "\n") + "\n"
}

func detachDshYAML(existing string) string {
	normalized := strings.ReplaceAll(existing, "\r\n", "\n")
	if strings.TrimSpace(normalized) == "" {
		return existing
	}
	lines := strings.Split(strings.TrimRight(normalized, "\n"), "\n")
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		if leadingSpaces(line) == 0 && strings.HasPrefix(trimmed, "-") {
			return detachDshCordisPatchYAML(existing)
		}
		break
	}
	if s, e, _, ok := findYAMLKeyBlock(lines, 0, len(lines), "agent-default-model"); ok {
		if strings.EqualFold(matchYAMLKey(strings.Join(lines[s:e], "\n"), "provider"), "clovapi") {
			lines = replaceLineRange(lines, s, e, nil)
		}
	}
	if ls, le, _, ok := findYAMLKeyBlock(lines, 0, len(lines), "llm-pi-ai"); ok {
		if ps, pe, _, ok := findYAMLKeyBlock(lines, ls+1, le, "providers"); ok {
			if cs, ce, _, ok := findYAMLKeyBlock(lines, ps+1, pe, "clovapi"); ok {
				lines = replaceLineRange(lines, cs, ce, nil)
			}
		}
	}
	for len(lines) > 0 && strings.TrimSpace(lines[len(lines)-1]) == "" {
		lines = lines[:len(lines)-1]
	}
	if len(lines) == 0 {
		return ""
	}
	return strings.Join(lines, "\n") + "\n"
}

func ensureDshCredential(credPath string) error {
	existing := ""
	if raw, err := os.ReadFile(credPath); err == nil {
		existing = string(raw)
	} else if !os.IsNotExist(err) {
		return err
	}
	normalized := strings.ReplaceAll(existing, "\r\n", "\n")
	if strings.TrimSpace(normalized) == "" {
		return os.WriteFile(credPath, []byte("version: 1\n\nrefs:\n  CLOVAPI_API_KEY: clovapi\n"), 0o600)
	}
	lines := strings.Split(strings.TrimRight(normalized, "\n"), "\n")
	if rs, re, rInd, ok := findYAMLKeyBlock(lines, 0, len(lines), "refs"); ok {
		if matchYAMLKey(strings.Join(lines[rs:re], "\n"), "CLOVAPI_API_KEY") != "" {
			return nil
		}
		childInd := rInd + 2
		for i := rs + 1; i < re; i++ {
			if t := strings.TrimSpace(lines[i]); t != "" && !strings.HasPrefix(t, "#") {
				childInd = leadingSpaces(lines[i])
				break
			}
		}
		lines = replaceLineRange(lines, re, re, []string{strings.Repeat(" ", childInd) + "CLOVAPI_API_KEY: clovapi"})
		return os.WriteFile(credPath, []byte(strings.Join(lines, "\n")+"\n"), 0o600)
	}
	if vs, _, _, ok := findYAMLKeyBlock(lines, 0, len(lines), "version"); ok {
		lines = replaceLineRange(lines, vs+1, vs+1, []string{"refs:", "  CLOVAPI_API_KEY: clovapi"})
		return os.WriteFile(credPath, []byte(strings.Join(lines, "\n")+"\n"), 0o600)
	}
	// Legacy flat .credentials.yaml
	if matchYAMLKey(normalized, "CLOVAPI_API_KEY") != "" {
		return nil
	}
	lines = append(lines, "CLOVAPI_API_KEY: clovapi")
	return os.WriteFile(credPath, []byte(strings.Join(lines, "\n")+"\n"), 0o600)
}

func writeDshYAML(cfgPath, baseV1, groupModel, groupName string) error {
	existing := ""
	if raw, err := os.ReadFile(cfgPath); err == nil {
		existing = string(raw)
	}
	var updated string
	if strings.HasSuffix(strings.ToLower(cfgPath), "cordis.patch.yml") {
		updated = updateDshCordisPatchYAML(existing, baseV1, groupModel, groupName)
	} else {
		updated = updateDshSettingsYAML(existing, baseV1, groupModel, groupName)
	}
	if err := os.WriteFile(cfgPath, []byte(updated), 0o600); err != nil {
		return err
	}
	return ensureDshCredential(filepath.Join(dshHomeDirFromConfigPath(cfgPath), ".credentials.yaml"))
}

func matchYAMLKey(text, key string) string {
	re := regexp.MustCompile(`(?m)^\s*` + regexp.QuoteMeta(key) + `:\s*["']?([^"'\r\n]+)["']?`)
	if m := re.FindStringSubmatch(text); len(m) == 2 {
		return strings.TrimSpace(m[1])
	}
	return ""
}

func writeGeminiEnv(cfgPath, baseRoot, groupModel string) error {
	existing := ""
	if raw, err := os.ReadFile(cfgPath); err == nil {
		existing = string(raw)
	}
	lines := strings.Split(strings.ReplaceAll(existing, "\r\n", "\n"), "\n")
	updates := map[string]string{
		"GOOGLE_GEMINI_BASE_URL": baseRoot,
		"GEMINI_MODEL":           groupModel,
	}
	if parseEnvFile(existing)["GEMINI_API_KEY"] == "" {
		updates["GEMINI_API_KEY"] = "clovapi"
	}
	seen := map[string]bool{}
	out := make([]string, 0, len(lines)+len(updates))
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			out = append(out, line)
			continue
		}
		k, _, ok := strings.Cut(trimmed, "=")
		if !ok {
			out = append(out, line)
			continue
		}
		key := strings.TrimSpace(k)
		if newVal, replace := updates[key]; replace {
			out = append(out, key+"="+newVal)
			seen[key] = true
			continue
		}
		out = append(out, line)
	}
	for _, k := range []string{"GOOGLE_GEMINI_BASE_URL", "GEMINI_API_KEY", "GEMINI_MODEL"} {
		if val, ok := updates[k]; ok && !seen[k] {
			out = append(out, k+"="+val)
		}
	}
	for len(out) > 0 && strings.TrimSpace(out[len(out)-1]) == "" {
		out = out[:len(out)-1]
	}
	out = append(out, "")
	return os.WriteFile(cfgPath, []byte(strings.Join(out, "\n")), 0o600)
}

func parseEnvFile(text string) map[string]string {
	out := map[string]string{}
	for _, line := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		k, v, ok := strings.Cut(trimmed, "=")
		if !ok {
			continue
		}
		out[strings.TrimSpace(k)] = strings.Trim(strings.TrimSpace(v), `"'`)
	}
	return out
}

func matchTOMLValue(text, pattern string) string {
	re := regexp.MustCompile(pattern)
	if m := re.FindStringSubmatch(text); len(m) == 2 {
		return strings.TrimSpace(m[1])
	}
	return ""
}

func writePrettyJSON(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(data, '\n'), 0o600)
}
