package discovery

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/provider"
)

// Source describes one locally discovered credential, CLI provider, or runtime.
type Source struct {
	ID            string          `json:"id"`
	Kind          string          `json:"kind"` // "subscription" | "api" | "local"
	ProviderID    string          `json:"providerId"`
	Name          string          `json:"name"`
	SourceTool    string          `json:"sourceTool"`
	SourcePath    string          `json:"sourcePath,omitempty"`
	EnvNames      []string        `json:"envNames,omitempty"`
	UserEnv       bool            `json:"userEnv,omitempty"`
	AccountName   string          `json:"accountName,omitempty"`
	Email         string          `json:"email,omitempty"`
	Plan          string          `json:"plan,omitempty"`
	CredentialRef string          `json:"credentialRef,omitempty"`
	BaseURL       string          `json:"baseUrl,omitempty"`
	APIStyle      apistyle.Style  `json:"apiStyle,omitempty"`
	APIKeyPreview string          `json:"apiKeyPreview,omitempty"`
	Models        []profile.Model `json:"models,omitempty"`
	AlreadyAdded  bool            `json:"alreadyAdded"`
	Ignored       bool            `json:"ignored,omitempty"`

	// internal unserialized secret for server-side import only
	apiKey         string
	envValues      map[string]string
	entryKey       string
	ManagedVendor  string `json:"managedVendor,omitempty"`
	ManagedAccount string `json:"managedAccount,omitempty"`
}

// Options customizes local discovery (primarily for sandboxed tests).
type Options struct {
	HomeDir          string
	EnvLookup        func(string) string
	HTTPClient       *http.Client
	Disable          bool
	DisableLocalHTTP bool
	ProxyPort        int
}

func envBoolTrue(val string) bool {
	switch strings.ToLower(strings.TrimSpace(val)) {
	case "1", "true", "yes", "on":
		return true
	default:
		return false
	}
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
	if opts.HTTPClient == nil {
		opts.HTTPClient = &http.Client{Transport: profile.DefaultOutboundTransport(), Timeout: 800 * time.Millisecond}
	}
	if opts.ProxyPort <= 0 {
		opts.ProxyPort = profile.DefaultProxyPort
	}
	return opts
}

// Scan inspects the local machine (read-only) for reusable OAuth subscriptions,
// CLI provider configs, local runtimes (Ollama / LM Studio), and environment API keys.
func Scan(store *profile.Store, opts Options) []Source {
	opts = defaultOptions(opts)
	if opts.Disable || envBoolTrue(opts.EnvLookup("CLOVAPI_DISABLE_LOCAL_DISCOVERY")) {
		return nil
	}
	if store != nil && opts.ProxyPort == profile.DefaultProxyPort && store.Proxy.Port > 0 {
		opts.ProxyPort = store.Proxy.Port
	}

	var found []Source
	seenIDs := map[string]bool{}
	ignoredSet := map[string]bool{}
	if store != nil {
		for _, id := range store.IgnoredDiscoveryIDs {
			if trimmed := strings.TrimSpace(id); trimmed != "" {
				ignoredSet[trimmed] = true
			}
		}
	}
	appendSource := func(src Source) {
		if src.ID == "" || seenIDs[src.ID] {
			return
		}
		seenIDs[src.ID] = true
		src.AlreadyAdded = isAlreadyInStore(store, src)
		if store != nil && (src.SourcePath != "" || len(src.EnvNames) > 0) && slices.Contains(store.AutoImportedIDs, src.ID) {
			if src.Kind == "subscription" {
				for _, a := range store.Subscriptions {
					if a.ProviderID == src.ProviderID && sameLocalPath(a.CredentialRef, src.SourcePath) {
						src.ManagedAccount = a.ID
						break
					}
				}
			} else {
				for _, p := range store.List {
					if p.Kind != "api" {
						continue
					}
					for _, a := range p.Accounts {
						if sameEndpointAndKey(firstNonEmpty(a.BaseURL, p.BaseURL), a.APIKey, src.BaseURL, src.apiKey) {
							src.ManagedVendor, src.ManagedAccount = p.Name, a.ID
							break
						}
					}
					if src.ManagedVendor != "" {
						break
					}
					if len(p.Accounts) == 0 && sameEndpointAndKey(p.BaseURL, p.APIKey, src.BaseURL, src.apiKey) {
						src.ManagedVendor, src.ManagedAccount = p.Name, "acc-1"
						break
					}
				}
			}
		}
		src.Ignored = !src.AlreadyAdded && ignoredSet[src.ID]
		found = append(found, src)
	}

	// 1. Native Claude Code OAuth credentials & settings.json
	for _, claudeDir := range discoverClaudeHomes(opts) {
		if src, ok := scanClaudeCredentials(claudeDir); ok {
			appendSource(src)
		}
		if src, ok := scanClaudeSettings(claudeDir, opts.ProxyPort); ok {
			appendSource(src)
		}
	}

	// 2. Native Codex CLI OAuth & config.toml
	for _, codexDir := range discoverCodexHomes(opts) {
		if sub, api, ok := scanCodexAuthAndConfig(codexDir, opts.ProxyPort); ok {
			if sub != nil {
				appendSource(*sub)
			}
			if api != nil {
				appendSource(*api)
			}
		}
	}

	// 3. OpenCode provider config & auth.json
	for _, src := range scanOpenCode(opts) {
		appendSource(src)
	}
	for _, src := range scanOpenCodeAuth(opts) {
		appendSource(src)
	}

	// 4. Local runtimes (Ollama & LM Studio)
	if !opts.DisableLocalHTTP {
		if src, ok := probeOllama(opts.HTTPClient); ok {
			appendSource(src)
		}
		if src, ok := probeLMStudio(opts.HTTPClient); ok {
			appendSource(src)
		}
	}

	// 5. Well-known API environment variables
	for _, src := range scanEnvProviders(opts) {
		appendSource(src)
	}

	return found
}

// Import applies the selected discovered sources (or all unadded, non-ignored
// sources if ids is empty) into the store without duplicating native credential files.
func Import(store *profile.Store, sources []Source, ids []string) (int, bool) {
	if store == nil || len(sources) == 0 {
		return 0, false
	}
	selected := map[string]bool{}
	for _, id := range ids {
		if trimmed := strings.TrimSpace(id); trimmed != "" {
			selected[trimmed] = true
		}
	}

	imported := 0
	changed := false
	for _, src := range sources {
		if len(selected) > 0 && !selected[src.ID] {
			continue
		}
		if len(selected) == 0 && (src.AlreadyAdded || src.Ignored) {
			continue
		}
		ok := false
		switch src.Kind {
		case "subscription":
			ok = importSubscriptionSource(store, src)
		case "api":
			ok = importAPISource(store, src)
		case "local":
			ok = importLocalSource(store, src)
		}
		if ok {
			imported++
			changed = true
			addUniqueID(&store.AutoImportedIDs, src.ID)
			removeID(&store.IgnoredDiscoveryIDs, src.ID)
		} else if len(selected) > 0 && removeID(&store.IgnoredDiscoveryIDs, src.ID) {
			changed = true
		}
	}
	if changed {
		profile.NormalizeDesktopStore(store)
	}
	return imported, changed
}

// ReconcileAfterUserSave checks which previously auto-imported sources were
// explicitly removed by the user and records them in IgnoredDiscoveryIDs so
// automatic startup scanning does not re-add them against the user's wishes.
func ReconcileAfterUserSave(store *profile.Store, opts Options) bool {
	if store == nil || len(store.AutoImportedIDs) == 0 {
		return false
	}
	sources := Scan(store, opts)
	byID := map[string]Source{}
	for _, src := range sources {
		byID[src.ID] = src
	}
	changed := false
	kept := make([]string, 0, len(store.AutoImportedIDs))
	for _, id := range store.AutoImportedIDs {
		src, ok := byID[id]
		if ok && !src.AlreadyAdded {
			addUniqueID(&store.IgnoredDiscoveryIDs, id)
			changed = true
			continue
		}
		kept = append(kept, id)
	}
	if changed {
		store.AutoImportedIDs = kept
	}
	return changed
}

func addUniqueID(list *[]string, id string) {
	trimmed := strings.TrimSpace(id)
	if trimmed == "" {
		return
	}
	for _, item := range *list {
		if item == trimmed {
			return
		}
	}
	*list = append(*list, trimmed)
}

func removeID(list *[]string, id string) bool {
	trimmed := strings.TrimSpace(id)
	if trimmed == "" || len(*list) == 0 {
		return false
	}
	out := (*list)[:0]
	removed := false
	for _, item := range *list {
		if item == trimmed {
			removed = true
			continue
		}
		out = append(out, item)
	}
	*list = out
	return removed
}

func importSubscriptionSource(store *profile.Store, src Source) bool {
	if strings.TrimSpace(src.CredentialRef) == "" || strings.TrimSpace(src.ProviderID) == "" {
		return false
	}
	if subscriptionAlreadyPresent(store, src) {
		return false
	}
	label := strings.TrimSpace(src.AccountName)
	if label == "" {
		label = strings.TrimSpace(src.Email)
	}
	if label == "" {
		label = strings.TrimSpace(src.Name)
	}
	sum := shortHash(src.CredentialRef)
	store.Subscriptions = append(store.Subscriptions, profile.SubscriptionAccount{
		ID:            fmt.Sprintf("%s-local-%s", src.ProviderID, sum),
		ProviderID:    src.ProviderID,
		Label:         label,
		CredentialRef: src.CredentialRef,
		Status:        "active",
		Plan:          src.Plan,
	})
	return true
}

func importAPISource(store *profile.Store, src Source) bool {
	if strings.TrimSpace(src.BaseURL) == "" && strings.TrimSpace(src.apiKey) == "" {
		return false
	}
	if apiSourceAlreadyPresent(store, src) {
		return false
	}
	name := uniqueVendorName(store, src.Name, src.BaseURL, src.apiKey)
	adapter := "openai-compatible"
	if src.APIStyle == apistyle.Claude || src.APIStyle == apistyle.Gemini {
		adapter = "openai-compatible"
	}
	models := src.Models
	if len(models) == 0 {
		for _, preset := range provider.Presets() {
			if strings.EqualFold(preset.ID, src.ProviderID) && preset.DefaultModel != "" {
				models = []profile.Model{{
					ID:       preset.DefaultModel,
					Label:    preset.DefaultModel,
					Model:    preset.DefaultModel,
					APIStyle: src.APIStyle,
				}}
				break
			}
		}
	}
	store.Upsert(profile.Profile{
		Name:         name,
		Kind:         "api",
		ModelAdapter: adapter,
		APIStyle:     src.APIStyle,
		BaseURL:      src.BaseURL,
		APIKey:       src.apiKey,
		Models:       models,
	})
	return true
}

func importLocalSource(store *profile.Store, src Source) bool {
	if src.ProviderID == provider.OllamaProviderID {
		idx := store.Index(profile.OllamaProfileName)
		if idx >= 0 {
			merged := profile.MergeVendorModels(store.List[idx].Models, src.Models)
			if len(merged) == len(store.List[idx].Models) {
				return false
			}
			store.List[idx].Models = merged
			if strings.TrimSpace(store.List[idx].BaseURL) == "" {
				store.List[idx].BaseURL = src.BaseURL
			}
			return true
		}
		store.Upsert(profile.Profile{
			Name:          profile.OllamaProfileName,
			Kind:          "local",
			LocalProvider: provider.OllamaProviderID,
			ModelAdapter:  "ollama",
			APIStyle:      apistyle.OpenAIChat,
			BaseURL:       src.BaseURL,
			Models:        src.Models,
		})
		return true
	}
	return importAPISource(store, src)
}

func uniqueVendorName(store *profile.Store, preferred, baseURL, apiKey string) string {
	name := strings.TrimSpace(preferred)
	if name == "" {
		name = "Imported API"
	}
	idx := store.Index(name)
	if idx < 0 {
		return name
	}
	existing := store.List[idx]
	if sameEndpointAndKey(existing.BaseURL, existing.APIKey, baseURL, apiKey) {
		return name
	}
	for n := 2; n < 50; n++ {
		candidate := fmt.Sprintf("%s (%d)", name, n)
		if store.Index(candidate) < 0 {
			return candidate
		}
	}
	return name + "-" + shortHash(baseURL+apiKey)
}

func isAlreadyInStore(store *profile.Store, src Source) bool {
	if store == nil {
		return false
	}
	switch src.Kind {
	case "subscription":
		return subscriptionAlreadyPresent(store, src)
	case "api":
		return apiSourceAlreadyPresent(store, src)
	case "local":
		if src.ProviderID == provider.OllamaProviderID {
			idx := store.Index(profile.OllamaProfileName)
			if idx < 0 {
				return false
			}
			if len(src.Models) == 0 {
				return len(store.List[idx].Models) > 0
			}
			existing := map[string]bool{}
			for _, m := range store.List[idx].Models {
				existing[strings.ToLower(strings.TrimSpace(m.ID))] = true
			}
			for _, m := range src.Models {
				if !existing[strings.ToLower(strings.TrimSpace(m.ID))] {
					return false
				}
			}
			return true
		}
		return apiSourceAlreadyPresent(store, src)
	default:
		return false
	}
}

func subscriptionAlreadyPresent(store *profile.Store, src Source) bool {
	if store == nil {
		return false
	}
	for _, acc := range store.Subscriptions {
		if !strings.EqualFold(strings.TrimSpace(acc.ProviderID), strings.TrimSpace(src.ProviderID)) {
			continue
		}
		if sameLocalPath(acc.CredentialRef, src.CredentialRef) {
			return true
		}
		meta := profile.ResolveSubscriptionAccountMeta(acc)
		if src.Email != "" && strings.EqualFold(strings.TrimSpace(meta.Email), strings.TrimSpace(src.Email)) {
			return true
		}
	}
	return false
}

func apiSourceAlreadyPresent(store *profile.Store, src Source) bool {
	if store == nil {
		return false
	}
	for _, p := range store.List {
		if !strings.EqualFold(strings.TrimSpace(p.Kind), "api") && p.Kind != "" {
			continue
		}
		if sameEndpointAndKey(p.BaseURL, p.APIKey, src.BaseURL, src.apiKey) {
			return true
		}
		for _, a := range p.Accounts {
			if sameEndpointAndKey(firstNonEmpty(a.BaseURL, p.BaseURL), a.APIKey, src.BaseURL, src.apiKey) {
				return true
			}
		}
		for _, m := range p.Models {
			if sameEndpointAndKey(m.BaseURL, m.APIKey, src.BaseURL, src.apiKey) {
				return true
			}
		}
	}
	return false
}

func sameEndpointAndKey(b1, k1, b2, k2 string) bool {
	nb1 := strings.TrimRight(strings.ToLower(strings.TrimSpace(b1)), "/")
	nb2 := strings.TrimRight(strings.ToLower(strings.TrimSpace(b2)), "/")
	return nb1 != "" && nb1 == nb2 && strings.TrimSpace(k1) == strings.TrimSpace(k2)
}

func sameLocalPath(a, b string) bool {
	ca := filepath.Clean(strings.TrimSpace(a))
	cb := filepath.Clean(strings.TrimSpace(b))
	if ca == "." || cb == "." || ca == "" || cb == "" {
		return false
	}
	if runtime.GOOS == "windows" {
		return strings.EqualFold(ca, cb)
	}
	return ca == cb
}

// --- Claude Code Discovery ---

func discoverClaudeHomes(opts Options) []string {
	var candidates []string
	seen := map[string]bool{}
	add := func(dir string) {
		if strings.TrimSpace(dir) == "" {
			return
		}
		clean := filepath.Clean(dir)
		key := clean
		if runtime.GOOS == "windows" {
			key = strings.ToLower(clean)
		}
		if seen[key] {
			return
		}
		if info, err := os.Stat(clean); err == nil && info.IsDir() {
			seen[key] = true
			candidates = append(candidates, clean)
		}
	}

	if envDir := strings.TrimSpace(opts.EnvLookup("CLAUDE_CONFIG_DIR")); envDir != "" {
		add(envDir)
	}
	if opts.HomeDir != "" {
		add(filepath.Join(opts.HomeDir, ".claude"))
		if entries, err := os.ReadDir(opts.HomeDir); err == nil {
			for _, entry := range entries {
				if !entry.IsDir() {
					continue
				}
				trimmed := strings.ToLower(strings.TrimPrefix(entry.Name(), "."))
				if !strings.HasPrefix(trimmed, "claude") {
					continue
				}
				full := filepath.Join(opts.HomeDir, entry.Name())
				add(full)
				if subs, err := os.ReadDir(full); err == nil {
					for _, sub := range subs {
						if sub.IsDir() {
							add(filepath.Join(full, sub.Name()))
						}
					}
				}
			}
		}
	}
	return candidates
}

func scanClaudeCredentials(dir string) (Source, bool) {
	credPath := filepath.Join(dir, ".credentials.json")
	data, err := os.ReadFile(credPath)
	if err != nil {
		return Source{}, false
	}
	var doc struct {
		ClaudeAiOauth *struct {
			AccessToken      string  `json:"accessToken"`
			RefreshToken     string  `json:"refreshToken"`
			ExpiresAt        float64 `json:"expiresAt"`
			Email            string  `json:"email"`
			DisplayName      string  `json:"displayName"`
			SubscriptionType string  `json:"subscriptionType"`
		} `json:"claudeAiOauth"`
	}
	if json.Unmarshal(data, &doc) != nil || doc.ClaudeAiOauth == nil {
		return Source{}, false
	}
	oauth := doc.ClaudeAiOauth
	if strings.TrimSpace(oauth.AccessToken) == "" && strings.TrimSpace(oauth.RefreshToken) == "" {
		return Source{}, false
	}
	if oauth.ExpiresAt > 0 && float64(time.Now().UnixMilli()) > oauth.ExpiresAt && strings.TrimSpace(oauth.RefreshToken) == "" {
		return Source{}, false
	}
	sub := strings.ToLower(strings.TrimSpace(oauth.SubscriptionType))
	if sub == "" || strings.Contains(sub, "free") || sub == "claude_ai" {
		return Source{}, false
	}

	abs, _ := filepath.Abs(credPath)
	meta := profile.ResolveSubscriptionAccountMeta(profile.SubscriptionAccount{
		ProviderID:    provider.ClaudeCodeProviderID,
		CredentialRef: abs,
	})
	return Source{
		ID:            "sub:claude-code:" + shortHash(abs),
		Kind:          "subscription",
		ProviderID:    provider.ClaudeCodeProviderID,
		Name:          provider.ClaudeCodeVendorName,
		SourceTool:    "Claude Code",
		SourcePath:    abs,
		AccountName:   meta.AccountName,
		Email:         meta.Email,
		Plan:          firstNonEmpty(meta.Plan, strings.TrimSpace(oauth.SubscriptionType)),
		CredentialRef: abs,
	}, true
}

func scanClaudeSettings(dir string, proxyPort int) (Source, bool) {
	settingsPath := filepath.Join(dir, "settings.json")
	data, err := os.ReadFile(settingsPath)
	if err != nil {
		return Source{}, false
	}
	var doc struct {
		Env map[string]string `json:"env"`
	}
	if json.Unmarshal(data, &doc) != nil || len(doc.Env) == 0 {
		return Source{}, false
	}
	baseURL := strings.TrimSpace(doc.Env["ANTHROPIC_BASE_URL"])
	apiKey := firstNonEmpty(doc.Env["ANTHROPIC_AUTH_TOKEN"], doc.Env["ANTHROPIC_API_KEY"])
	if baseURL == "" || apiKey == "" || isSelfGatewayURL(baseURL, proxyPort) {
		return Source{}, false
	}
	modelName := strings.TrimSpace(doc.Env["ANTHROPIC_MODEL"])
	var models []profile.Model
	if modelName != "" {
		models = []profile.Model{{
			ID:       modelName,
			Label:    modelName,
			Model:    modelName,
			APIStyle: apistyle.Claude,
		}}
	}
	displayName := "Claude Code API"
	if u, err := url.Parse(baseURL); err == nil && strings.Contains(strings.ToLower(u.Hostname()), "anthropic.com") {
		displayName = "Anthropic"
	}
	abs, _ := filepath.Abs(settingsPath)
	return Source{
		ID:            "api:claude-settings:" + shortHash(abs+baseURL),
		Kind:          "api",
		ProviderID:    provider.Slug(displayName),
		Name:          displayName,
		SourceTool:    "Claude Code settings.json",
		SourcePath:    abs,
		BaseURL:       strings.TrimRight(baseURL, "/"),
		APIStyle:      apistyle.Claude,
		APIKeyPreview: maskKey(apiKey),
		Models:        models,
		apiKey:        apiKey,
	}, true
}

// --- Codex CLI Discovery ---

func discoverCodexHomes(opts Options) []string {
	var candidates []string
	seen := map[string]bool{}
	add := func(dir string) {
		if strings.TrimSpace(dir) == "" {
			return
		}
		clean := filepath.Clean(dir)
		key := clean
		if runtime.GOOS == "windows" {
			key = strings.ToLower(clean)
		}
		if seen[key] {
			return
		}
		if info, err := os.Stat(clean); err == nil && info.IsDir() {
			seen[key] = true
			candidates = append(candidates, clean)
		}
	}

	if envDir := strings.TrimSpace(opts.EnvLookup("CODEX_HOME")); envDir != "" {
		add(envDir)
	}
	if opts.HomeDir != "" {
		add(filepath.Join(opts.HomeDir, ".codex"))
		if entries, err := os.ReadDir(opts.HomeDir); err == nil {
			for _, entry := range entries {
				if !entry.IsDir() {
					continue
				}
				trimmed := strings.ToLower(strings.TrimPrefix(entry.Name(), "."))
				if !strings.HasPrefix(trimmed, "codex") {
					continue
				}
				full := filepath.Join(opts.HomeDir, entry.Name())
				add(full)
				if subs, err := os.ReadDir(full); err == nil {
					for _, sub := range subs {
						if sub.IsDir() {
							add(filepath.Join(full, sub.Name()))
						}
					}
				}
			}
		}
	}
	return candidates
}

var (
	tomlBaseURLRe  = regexp.MustCompile(`(?m)^\s*base_url\s*=\s*["']([^"']+)["']`)
	tomlModelRe    = regexp.MustCompile(`(?m)^\s*model\s*=\s*["']([^"']+)["']`)
	tomlWireAPIRe  = regexp.MustCompile(`(?m)^\s*wire_api\s*=\s*["']([^"']+)["']`)
	tomlProviderRe = regexp.MustCompile(`(?m)^\s*model_provider\s*=\s*["']([^"']+)["']`)
)

func scanCodexAuthAndConfig(dir string, proxyPort int) (*Source, *Source, bool) {
	authPath := filepath.Join(dir, "auth.json")
	data, err := os.ReadFile(authPath)
	if err != nil {
		return nil, nil, false
	}
	var doc struct {
		OpenAIAPIKey string `json:"OPENAI_API_KEY"`
		Tokens       *struct {
			AccessToken string `json:"access_token"`
			AccessAlt   string `json:"accessToken"`
			AccountID   string `json:"account_id"`
		} `json:"tokens"`
	}
	if json.Unmarshal(data, &doc) != nil {
		return nil, nil, false
	}
	absAuth, _ := filepath.Abs(authPath)

	var subSrc *Source
	if doc.Tokens != nil && strings.TrimSpace(firstNonEmpty(doc.Tokens.AccessToken, doc.Tokens.AccessAlt)) != "" {
		meta := profile.ResolveSubscriptionAccountMeta(profile.SubscriptionAccount{
			ProviderID:    provider.CodexProviderID,
			CredentialRef: absAuth,
		})
		subSrc = &Source{
			ID:            "sub:codex:" + shortHash(absAuth),
			Kind:          "subscription",
			ProviderID:    provider.CodexProviderID,
			Name:          provider.CodexVendorName,
			SourceTool:    "Codex CLI",
			SourcePath:    absAuth,
			AccountName:   meta.AccountName,
			Email:         meta.Email,
			Plan:          meta.Plan,
			CredentialRef: absAuth,
		}
	}

	var apiSrc *Source
	if apiKey := strings.TrimSpace(doc.OpenAIAPIKey); apiKey != "" {
		baseURL := "https://api.openai.com/v1"
		style := apistyle.OpenAIResponses
		modelName := ""
		vendorName := "OpenAI"
		configPath := filepath.Join(dir, "config.toml")
		if cfgBytes, err := os.ReadFile(configPath); err == nil {
			cfgText := string(cfgBytes)
			if m := tomlBaseURLRe.FindStringSubmatch(cfgText); len(m) == 2 {
				baseURL = strings.TrimSpace(m[1])
			}
			if m := tomlModelRe.FindStringSubmatch(cfgText); len(m) == 2 {
				modelName = strings.TrimSpace(m[1])
			}
			if m := tomlWireAPIRe.FindStringSubmatch(cfgText); len(m) == 2 {
				if parsed, perr := apistyle.Parse(m[1]); perr == nil {
					style = parsed
				}
			}
			if m := tomlProviderRe.FindStringSubmatch(cfgText); len(m) == 2 && strings.TrimSpace(m[1]) != "" {
				vendorName = "Codex (" + strings.TrimSpace(m[1]) + ")"
			}
		}
		if !isSelfGatewayURL(baseURL, proxyPort) {
			var models []profile.Model
			if modelName != "" {
				models = []profile.Model{{
					ID:       modelName,
					Label:    modelName,
					Model:    modelName,
					APIStyle: style,
				}}
			}
			apiSrc = &Source{
				ID:            "api:codex-auth:" + shortHash(absAuth+baseURL),
				Kind:          "api",
				ProviderID:    provider.Slug(vendorName),
				Name:          vendorName,
				SourceTool:    "Codex CLI auth.json",
				SourcePath:    absAuth,
				BaseURL:       strings.TrimRight(baseURL, "/"),
				APIStyle:      style,
				APIKeyPreview: maskKey(apiKey),
				Models:        models,
				apiKey:        apiKey,
			}
		}
	}

	return subSrc, apiSrc, subSrc != nil || apiSrc != nil
}

// --- OpenCode Discovery ---

func scanOpenCode(opts Options) []Source {
	var paths []string
	if envDir := strings.TrimSpace(opts.EnvLookup("OPENCODE_CONFIG_DIR")); envDir != "" {
		paths = append(paths, filepath.Join(envDir, "opencode.json"))
	}
	if opts.HomeDir != "" {
		paths = append(paths, filepath.Join(opts.HomeDir, ".config", "opencode", "opencode.json"))
	}
	var out []Source
	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var doc struct {
			Provider map[string]struct {
				Name    string `json:"name"`
				NPM     string `json:"npm"`
				Options struct {
					BaseURL string `json:"baseURL"`
					APIKey  string `json:"apiKey"`
				} `json:"options"`
				Models map[string]struct {
					Name string `json:"name"`
				} `json:"models"`
			} `json:"provider"`
		}
		if json.Unmarshal(data, &doc) != nil || len(doc.Provider) == 0 {
			continue
		}
		abs, _ := filepath.Abs(p)
		for key, prov := range doc.Provider {
			baseURL := strings.TrimSpace(prov.Options.BaseURL)
			apiKey := strings.TrimSpace(prov.Options.APIKey)
			if baseURL == "" || apiKey == "" || isSelfGatewayURL(baseURL, opts.ProxyPort) {
				continue
			}
			// Ignore env placeholder syntax like "{env:FOO}"
			if strings.HasPrefix(apiKey, "{env:") {
				continue
			}
			name := firstNonEmpty(prov.Name, key)
			style := apistyle.OpenAIChat
			if strings.Contains(strings.ToLower(prov.NPM), "anthropic") {
				style = apistyle.Claude
			}
			var models []profile.Model
			for modelID, m := range prov.Models {
				models = append(models, profile.Model{
					ID:       modelID,
					Label:    firstNonEmpty(m.Name, modelID),
					Model:    modelID,
					APIStyle: style,
				})
			}
			out = append(out, Source{
				ID:         "api:opencode:" + shortHash(abs+key),
				Kind:       "api",
				ProviderID: provider.Slug(name),
				Name:       name,
				entryKey:   key, SourceTool: "OpenCode",
				SourcePath:    abs,
				BaseURL:       strings.TrimRight(baseURL, "/"),
				APIStyle:      style,
				APIKeyPreview: maskKey(apiKey),
				Models:        models,
				apiKey:        apiKey,
			})
		}
	}
	return out
}

var openCodeAuthPresetMap = map[string]string{
	"opencode-go":            "opencode-go",
	"opencode":               "opencode-zen",
	"openai":                 "openai",
	"anthropic":              "anthropic",
	"google":                 "gemini",
	"deepseek":               "deepseek",
	"xai":                    "xai",
	"mistral":                "mistral",
	"groq":                   "groq",
	"openrouter":             "openrouter",
	"togetherai":             "together",
	"fireworks-ai":           "fireworks",
	"siliconflow-cn":         "siliconflow",
	"nvidia":                 "nvidia",
	"modelscope":             "modelscope",
	"minimax":                "minimax",
	"minimax-coding-plan":    "minimax-code",
	"minimax-cn-coding-plan": "minimax-code",
	"moonshotai-cn":          "kimi",
	"kimi-code-plan-cn":      "kimi-code",
	"zhipuai":                "glm",
	"zhipuai-coding-plan":    "glm-coding",
	"volcengine-coding-plan": "ark-coding",
	"alibaba-cn":             "qwen",
	"alibaba-token-plan-cn":  "bailian-plan",
}

func scanOpenCodeAuth(opts Options) []Source {
	var paths []string
	if xdg := strings.TrimSpace(opts.EnvLookup("XDG_DATA_HOME")); xdg != "" {
		paths = append(paths, filepath.Join(xdg, "opencode", "auth.json"))
	}
	if opts.HomeDir != "" {
		paths = append(paths, filepath.Join(opts.HomeDir, ".local", "share", "opencode", "auth.json"))
	}
	presetByID := map[string]provider.Preset{}
	for _, p := range provider.Presets() {
		presetByID[p.ID] = p
	}
	var out []Source
	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var all map[string]struct {
			Type string `json:"type"`
			Key  string `json:"key"`
		}
		if json.Unmarshal(data, &all) != nil {
			continue
		}
		abs, _ := filepath.Abs(p)
		for id, entry := range all {
			if entry.Type != "api" || strings.TrimSpace(entry.Key) == "" {
				continue
			}
			presetID, ok := openCodeAuthPresetMap[strings.ToLower(strings.TrimSpace(id))]
			if !ok {
				continue
			}
			preset, ok := presetByID[presetID]
			if !ok || isSelfGatewayURL(preset.BaseURL, opts.ProxyPort) {
				continue
			}
			out = append(out, Source{
				ID:         "api:opencode-auth:" + shortHash(abs+id),
				Kind:       "api",
				ProviderID: preset.ID,
				Name:       preset.Name,
				entryKey:   id, SourceTool: "OpenCode auth.json",
				SourcePath:    abs,
				BaseURL:       strings.TrimRight(preset.BaseURL, "/"),
				APIStyle:      apistyle.Style(preset.APIStyle),
				APIKeyPreview: maskKey(entry.Key),
				apiKey:        strings.TrimSpace(entry.Key),
			})
		}
	}
	return out
}

// --- Local Runtime Probes (Ollama / LM Studio) ---

func probeOllama(client *http.Client) (Source, bool) {
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, "http://127.0.0.1:11434/api/tags", nil)
	if err != nil {
		return Source{}, false
	}
	resp, err := client.Do(req)
	if err != nil {
		return Source{}, false
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return Source{}, false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return Source{}, false
	}
	var payload struct {
		Models []struct {
			Name  string `json:"name"`
			Model string `json:"model"`
		} `json:"models"`
	}
	if json.Unmarshal(body, &payload) != nil || len(payload.Models) == 0 {
		return Source{}, false
	}
	models := make([]profile.Model, 0, len(payload.Models))
	for _, m := range payload.Models {
		id := firstNonEmpty(m.Name, m.Model)
		if id == "" {
			continue
		}
		models = append(models, profile.Model{
			ID:       id,
			Label:    id,
			Model:    id,
			APIStyle: apistyle.OpenAIChat,
		})
	}
	if len(models) == 0 {
		return Source{}, false
	}
	return Source{
		ID:         "local:ollama",
		Kind:       "local",
		ProviderID: provider.OllamaProviderID,
		Name:       profile.OllamaProfileName,
		SourceTool: "Ollama (127.0.0.1:11434)",
		BaseURL:    "http://127.0.0.1:11434/v1",
		APIStyle:   apistyle.OpenAIChat,
		Models:     models,
	}, true
}

func probeLMStudio(client *http.Client) (Source, bool) {
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, "http://127.0.0.1:1234/v1/models", nil)
	if err != nil {
		return Source{}, false
	}
	resp, err := client.Do(req)
	if err != nil {
		return Source{}, false
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return Source{}, false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return Source{}, false
	}
	var payload struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if json.Unmarshal(body, &payload) != nil || len(payload.Data) == 0 {
		return Source{}, false
	}
	models := make([]profile.Model, 0, len(payload.Data))
	for _, m := range payload.Data {
		id := strings.TrimSpace(m.ID)
		if id == "" {
			continue
		}
		models = append(models, profile.Model{
			ID:       id,
			Label:    id,
			Model:    id,
			APIStyle: apistyle.OpenAIChat,
		})
	}
	if len(models) == 0 {
		return Source{}, false
	}
	return Source{
		ID:         "api:lm-studio",
		Kind:       "api",
		ProviderID: "lm-studio",
		Name:       "LM Studio",
		SourceTool: "LM Studio (127.0.0.1:1234)",
		BaseURL:    "http://127.0.0.1:1234/v1",
		APIStyle:   apistyle.OpenAIChat,
		Models:     models,
		apiKey:     "lm-studio",
	}, true
}

// --- Environment Variable Discovery ---

type envProviderSpec struct {
	KeyEnv     string
	BaseURLEnv string
	PresetID   string
	Name       string
	BaseURL    string
	APIStyle   apistyle.Style
}

var envProviderSpecs = []envProviderSpec{
	{KeyEnv: "OPENAI_API_KEY", BaseURLEnv: "OPENAI_BASE_URL", PresetID: "openai", Name: "OpenAI", BaseURL: "https://api.openai.com/v1", APIStyle: apistyle.OpenAIResponses},
	{KeyEnv: "ANTHROPIC_API_KEY", BaseURLEnv: "ANTHROPIC_BASE_URL", PresetID: "anthropic", Name: "Anthropic", BaseURL: "https://api.anthropic.com", APIStyle: apistyle.Claude},
	{KeyEnv: "GEMINI_API_KEY", PresetID: "gemini", Name: "Google Gemini", BaseURL: "https://generativelanguage.googleapis.com/v1beta", APIStyle: apistyle.Gemini},
	{KeyEnv: "DEEPSEEK_API_KEY", PresetID: "deepseek", Name: "DeepSeek", BaseURL: "https://api.deepseek.com/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "OPENROUTER_API_KEY", PresetID: "openrouter", Name: "OpenRouter", BaseURL: "https://openrouter.ai/api/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "MOONSHOT_API_KEY", PresetID: "kimi", Name: "Kimi (Moonshot)", BaseURL: "https://api.moonshot.cn/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "ZHIPU_API_KEY", PresetID: "glm", Name: "Zhipu GLM", BaseURL: "https://open.bigmodel.cn/api/paas/v4", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "ARK_API_KEY", PresetID: "ark", Name: "Volcengine Ark", BaseURL: "https://ark.cn-beijing.volces.com/api/v3", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "DASHSCOPE_API_KEY", PresetID: "qwen", Name: "Qwen (DashScope)", BaseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "SILICONFLOW_API_KEY", PresetID: "siliconflow", Name: "SiliconFlow", BaseURL: "https://api.siliconflow.cn/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "GROQ_API_KEY", PresetID: "groq", Name: "Groq", BaseURL: "https://api.groq.com/openai/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "XAI_API_KEY", PresetID: "xai", Name: "xAI Grok", BaseURL: "https://api.x.ai/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "MINIMAX_API_KEY", PresetID: "minimax", Name: "MiniMax", BaseURL: "https://api.minimaxi.com/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "MISTRAL_API_KEY", PresetID: "mistral", Name: "Mistral", BaseURL: "https://api.mistral.ai/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "STEPFUN_API_KEY", PresetID: "stepfun", Name: "StepFun", BaseURL: "https://api.stepfun.com/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "TOGETHER_API_KEY", PresetID: "together", Name: "Together AI", BaseURL: "https://api.together.xyz/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "FIREWORKS_API_KEY", PresetID: "fireworks", Name: "Fireworks", BaseURL: "https://api.fireworks.ai/inference/v1", APIStyle: apistyle.OpenAIChat},
	{KeyEnv: "NVIDIA_API_KEY", PresetID: "nvidia", Name: "NVIDIA NIM", BaseURL: "https://integrate.api.nvidia.com/v1", APIStyle: apistyle.OpenAIChat},
}

func scanEnvProviders(opts Options) []Source {
	var out []Source
	for _, spec := range envProviderSpecs {
		apiKey := strings.TrimSpace(opts.EnvLookup(spec.KeyEnv))
		if apiKey == "" {
			continue
		}
		baseURL := spec.BaseURL
		names := []string{spec.KeyEnv}
		values := map[string]string{spec.KeyEnv: apiKey}
		if spec.BaseURLEnv != "" {
			if override := strings.TrimSpace(opts.EnvLookup(spec.BaseURLEnv)); override != "" {
				baseURL = override
				names = append(names, spec.BaseURLEnv)
				values[spec.BaseURLEnv] = override
			}
		}
		if isSelfGatewayURL(baseURL, opts.ProxyPort) {
			continue
		}
		out = append(out, Source{
			ID:            "api:env:" + spec.PresetID,
			Kind:          "api",
			ProviderID:    spec.PresetID,
			Name:          spec.Name,
			SourceTool:    "Env $" + spec.KeyEnv,
			EnvNames:      names,
			UserEnv:       matchesUserEnvironment(values),
			envValues:     values,
			BaseURL:       strings.TrimRight(baseURL, "/"),
			APIStyle:      spec.APIStyle,
			APIKeyPreview: maskKey(apiKey),
			apiKey:        apiKey,
		})
	}
	return out
}

func isSelfGatewayURL(raw string, proxyPort int) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	host := strings.ToLower(strings.TrimSpace(u.Hostname()))
	if host != "127.0.0.1" && host != "localhost" && host != "::1" {
		return false
	}
	portStr := u.Port()
	if portStr == "" {
		return false
	}
	port, err := strconv.Atoi(portStr)
	return err == nil && port == proxyPort
}

func maskKey(key string) string {
	trimmed := strings.TrimSpace(key)
	if len(trimmed) <= 8 {
		return "****"
	}
	return trimmed[:4] + "…" + trimmed[len(trimmed)-4:]
}

func shortHash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])[:8]
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
