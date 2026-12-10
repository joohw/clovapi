package agents

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
)

type AgentStatus struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	Installed       bool   `json:"installed"`
	ConfigPath      string `json:"configPath"`
	Connected       bool   `json:"connected"`
	GroupID         string `json:"groupId,omitempty"`
	CurrentModelRaw string `json:"currentModelRaw,omitempty"`
	HasBackup       bool   `json:"hasBackup"`
}

type Options struct {
	HomeDir    string
	EnvLookup  func(string) string
	LookPath   func(string) (string, error)
	BackupRoot string
}

type agentDef struct {
	ID         string
	Name       string
	BinaryName string
}

var supportedAgents = []agentDef{
	{ID: "claude-code", Name: "Claude Code", BinaryName: "claude"},
	{ID: "codex", Name: "Codex CLI", BinaryName: "codex"},
	{ID: "opencode", Name: "OpenCode", BinaryName: "opencode"},
	{ID: "gemini-cli", Name: "Gemini CLI", BinaryName: "gemini"},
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
		opts.LookPath = exec.LookPath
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

func agentConfigPath(id string, opts Options) string {
	switch id {
	case "claude-code":
		if d := strings.TrimSpace(opts.EnvLookup("CLAUDE_CONFIG_DIR")); d != "" {
			return filepath.Join(d, "settings.json")
		}
		return filepath.Join(opts.HomeDir, ".claude", "settings.json")
	case "codex":
		if d := strings.TrimSpace(opts.EnvLookup("CODEX_HOME")); d != "" {
			return filepath.Join(d, "config.toml")
		}
		return filepath.Join(opts.HomeDir, ".codex", "config.toml")
	case "opencode":
		if d := strings.TrimSpace(opts.EnvLookup("OPENCODE_CONFIG_DIR")); d != "" {
			return filepath.Join(d, "opencode.json")
		}
		return filepath.Join(opts.HomeDir, ".config", "opencode", "opencode.json")
	case "gemini-cli":
		if d := strings.TrimSpace(opts.EnvLookup("GEMINI_CLI_HOME")); d != "" {
			return filepath.Join(d, ".gemini", ".env")
		}
		return filepath.Join(opts.HomeDir, ".gemini", ".env")
	default:
		return ""
	}
}

func isAgentInstalled(def agentDef, cfgPath string, opts Options) bool {
	if cfgPath != "" {
		if _, err := os.Stat(cfgPath); err == nil {
			return true
		}
		if info, err := os.Stat(filepath.Dir(cfgPath)); err == nil && info.IsDir() {
			return true
		}
	}
	if def.BinaryName != "" {
		if _, err := opts.LookPath(def.BinaryName); err == nil {
			return true
		}
	}
	return false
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
	switch agentID {
	case "claude-code":
		preferredStyle = "message"
	case "codex":
		preferredStyle = "responses"
	case "gemini-cli":
		preferredStyle = "gemini"
	case "opencode":
		preferredStyle = "chat"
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
	if limit > 8 {
		limit = 8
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
		st := AgentStatus{
			ID:         def.ID,
			Name:       def.Name,
			Installed:  isAgentInstalled(def, cfgPath, opts),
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
	var err error
	switch def.ID {
	case "claude-code":
		err = writeClaudeSettings(cfgPath, baseRoot, groupModel)
	case "codex":
		err = writeCodexConfig(cfgPath, baseRoot+"/v1", groupModel)
	case "opencode":
		err = writeOpenCodeConfig(cfgPath, baseRoot+"/v1", groupModel, group.Name)
	case "gemini-cli":
		err = writeGeminiEnv(cfgPath, baseRoot, groupModel)
	}
	if err != nil {
		return AgentStatus{}, err
	}

	connected, resolvedGroup, rawModel := inspectAgentConfig(def.ID, cfgPath, port)
	return AgentStatus{
		ID:              def.ID,
		Name:            def.Name,
		Installed:       true,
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
		Installed:       isAgentInstalled(def, cfgPath, opts),
		ConfigPath:      cfgPath,
		Connected:       connected,
		GroupID:         resolvedGroup,
		CurrentModelRaw: rawModel,
		HasBackup:       hasBackup(def.ID, opts),
	}, nil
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
	case "claude-code":
		var doc map[string]any
		if json.Unmarshal(data, &doc) != nil {
			return nil
		}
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
		return writePrettyJSON(cfgPath, doc)
	case "opencode":
		var doc map[string]any
		if json.Unmarshal(data, &doc) != nil {
			return nil
		}
		if m, _ := doc["model"].(string); strings.HasPrefix(strings.ToLower(m), "clovapi/") {
			delete(doc, "model")
		}
		if prov, ok := doc["provider"].(map[string]any); ok {
			delete(prov, "clovapi")
			if len(prov) == 0 {
				delete(doc, "provider")
			}
		}
		return writePrettyJSON(cfgPath, doc)
	case "codex":
		lines := strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")
		out := make([]string, 0, len(lines))
		inClovapi := false
		for _, line := range lines {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "[") {
				inClovapi = strings.EqualFold(trimmed, "[model_providers.clovapi]")
				if inClovapi {
					continue
				}
			}
			if inClovapi {
				continue
			}
			if strings.HasPrefix(trimmed, "model_provider") && strings.Contains(trimmed, `"clovapi"`) {
				continue
			}
			if strings.HasPrefix(trimmed, "model") && strings.Contains(trimmed, `"group/`) {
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
	}
	return nil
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
	case "claude-code":
		var doc map[string]any
		if json.Unmarshal(data, &doc) != nil {
			return false, "", ""
		}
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
		baseURL := extractCodexProviderBaseURL(text, "clovapi")
		connected = strings.EqualFold(mp, "clovapi") && isLocalGatewayURL(baseURL, proxyPort)
		if connected {
			groupID = extractGroupID(model)
		}
		return connected, groupID, model

	case "opencode":
		var doc map[string]any
		if json.Unmarshal(data, &doc) != nil {
			return false, "", ""
		}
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
	}
	return false, "", ""
}

func writeClaudeSettings(cfgPath, baseRoot, groupModel string) error {
	doc := map[string]any{}
	if raw, err := os.ReadFile(cfgPath); err == nil && len(strings.TrimSpace(string(raw))) > 0 {
		if err := json.Unmarshal(raw, &doc); err != nil {
			return fmt.Errorf("parse %s: %w", cfgPath, err)
		}
	}
	env, _ := doc["env"].(map[string]any)
	if env == nil {
		env = map[string]any{}
	}
	env["ANTHROPIC_BASE_URL"] = baseRoot
	if tok, _ := env["ANTHROPIC_AUTH_TOKEN"].(string); strings.TrimSpace(tok) == "" {
		env["ANTHROPIC_AUTH_TOKEN"] = "clovapi"
	}
	env["ANTHROPIC_MODEL"] = groupModel
	doc["env"] = env
	return writePrettyJSON(cfgPath, doc)
}

func writeOpenCodeConfig(cfgPath, baseV1, groupModel, groupName string) error {
	doc := map[string]any{}
	if raw, err := os.ReadFile(cfgPath); err == nil && len(strings.TrimSpace(string(raw))) > 0 {
		if err := json.Unmarshal(raw, &doc); err != nil {
			return fmt.Errorf("parse %s: %w", cfgPath, err)
		}
	}
	if _, ok := doc["$schema"]; !ok {
		doc["$schema"] = "https://opencode.ai/config.json"
	}
	doc["model"] = "clovapi/" + groupModel

	providers, _ := doc["provider"].(map[string]any)
	if providers == nil {
		providers = map[string]any{}
	}
	clov, _ := providers["clovapi"].(map[string]any)
	if clov == nil {
		clov = map[string]any{}
	}
	clov["npm"] = "@ai-sdk/openai-compatible"
	clov["name"] = "clovapi"
	clov["options"] = map[string]any{
		"baseURL": baseV1,
		"apiKey":  "clovapi",
	}
	modelsMap, _ := clov["models"].(map[string]any)
	if modelsMap == nil {
		modelsMap = map[string]any{}
	}
	modelsMap[groupModel] = map[string]any{"name": groupName}
	clov["models"] = modelsMap
	providers["clovapi"] = clov
	doc["provider"] = providers
	return writePrettyJSON(cfgPath, doc)
}

func writeCodexConfig(cfgPath, baseV1, groupModel string) error {
	existing := ""
	if raw, err := os.ReadFile(cfgPath); err == nil {
		existing = string(raw)
	}
	lines := strings.Split(strings.ReplaceAll(existing, "\r\n", "\n"), "\n")

	// Strip existing [model_providers.clovapi] block if present
	filtered := make([]string, 0, len(lines))
	inClovapiSection := false
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "[") {
			inClovapiSection = strings.EqualFold(trimmed, "[model_providers.clovapi]")
			if inClovapiSection {
				continue
			}
		}
		if inClovapiSection {
			continue
		}
		filtered = append(filtered, line)
	}

	// Update or prepend top-level model_provider & model before first [section]
	filtered = upsertTOMLTopKey(filtered, "model_provider", `"clovapi"`)
	filtered = upsertTOMLTopKey(filtered, "model", fmt.Sprintf("%q", groupModel))

	// Trim trailing blank lines and append [model_providers.clovapi]
	for len(filtered) > 0 && strings.TrimSpace(filtered[len(filtered)-1]) == "" {
		filtered = filtered[:len(filtered)-1]
	}
	if len(filtered) > 0 {
		filtered = append(filtered, "")
	}
	filtered = append(filtered,
		"[model_providers.clovapi]",
		`name = "clovapi"`,
		fmt.Sprintf("base_url = %q", baseV1),
		`wire_api = "responses"`,
		"requires_openai_auth = false",
		`experimental_bearer_token = "clovapi"`,
		"",
	)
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

func extractCodexProviderBaseURL(text, sectionName string) string {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	inTarget := false
	targetHeader := "[model_providers." + strings.ToLower(sectionName) + "]"
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "[") {
			inTarget = strings.EqualFold(trimmed, targetHeader)
			continue
		}
		if inTarget {
			if m := matchTOMLValue(line, `^\s*base_url\s*=\s*["']([^"']+)["']`); m != "" {
				return m
			}
		}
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
