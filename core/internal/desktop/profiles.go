package desktop

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/discovery"
	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/usage"
)

// RefreshGoogleOneCatalog stores only public agent selections and a known
// quota deadline. Login state and account credentials remain with agy.
func RefreshGoogleOneCatalog(models []profile.GoogleOneModel, tiers []usage.Tier) error {
	_, err := profile.WithLockedStore(func(s *profile.Store) (bool, error) {
		if !s.GoogleOne {
			return false, nil
		}
		var reset int64
		for _, tier := range tiers {
			if tier.Utilization >= 100 {
				if at, err := time.Parse(time.RFC3339, tier.ResetsAt); err == nil {
					reset = max(reset, at.Unix())
				}
			}
		}
		if len(tiers) == 0 && len(models) > 0 {
			reset = s.GoogleOneReset
		}
		if slices.Equal(s.GoogleOneModels, models) && s.GoogleOneReset == reset {
			return false, nil
		}
		s.GoogleOneModels, s.GoogleOneReset = models, reset
		return true, nil
	})
	return err
}

func boolPtr(v bool) *bool {
	return &v
}

type UIModel struct {
	ID            string `json:"id"`
	Label         string `json:"label"`
	Model         string `json:"model"`
	APIStyle      string `json:"apiStyle"`
	BaseURL       string `json:"baseUrl,omitempty"`
	APIKey        string `json:"apiKey,omitempty"`
	OutboundProxy string `json:"outboundProxy,omitempty"`
}

type UIAPIAccount struct {
	ID            string `json:"id"`
	Label         string `json:"label,omitempty"`
	BaseURL       string `json:"baseUrl,omitempty"`
	APIKey        string `json:"apiKey"`
	OutboundProxy string `json:"outboundProxy,omitempty"`
}

type UIVendor struct {
	Name                   string         `json:"name"`
	Kind                   string         `json:"kind"`
	LocalProvider          string         `json:"localProvider,omitempty"`
	SubscriptionProviderID string         `json:"subscriptionProviderId,omitempty"`
	ModelAdapter           string         `json:"modelAdapter"`
	APIStyle               string         `json:"apiStyle,omitempty"`
	BaseURL                string         `json:"baseUrl,omitempty"`
	APIKey                 string         `json:"apiKey,omitempty"`
	OutboundProxy          string         `json:"outboundProxy,omitempty"`
	Accounts               []UIAPIAccount `json:"accounts,omitempty"`
	UsageQuery             *UsageQueryUI  `json:"usageQuery,omitempty"`
	Usage                  any            `json:"usage,omitempty"`
	UsageSupported         bool           `json:"usageSupported,omitempty"`
	Models                 []UIModel      `json:"models"`
	DisabledModels         []string       `json:"disabledModels,omitempty"`
}

type UISubscriptionAccount struct {
	ID               string    `json:"id"`
	ProviderID       string    `json:"providerId"`
	Label            string    `json:"label"`
	AccountName      string    `json:"accountName,omitempty"`
	Email            string    `json:"email,omitempty"`
	CredentialRef    string    `json:"credentialRef"`
	NativeCredential bool      `json:"nativeCredential,omitempty"`
	Status           string    `json:"status,omitempty"`
	Plan             string    `json:"plan,omitempty"`
	OutboundProxy    string    `json:"outboundProxy,omitempty"`
	Models           []UIModel `json:"models,omitempty"`
}

type UIRouteBackend struct {
	ID            string `json:"id"`
	SourceType    string `json:"sourceType"`
	SourceID      string `json:"sourceId,omitempty"`
	SourceLabel   string `json:"sourceLabel,omitempty"`
	ProviderID    string `json:"providerId"`
	ModelID       string `json:"modelId"`
	UpstreamModel string `json:"upstreamModel"`
	APIStyle      string `json:"apiStyle"`
	Enabled       bool   `json:"enabled"`
	Priority      int    `json:"priority"`
	Weight        int    `json:"weight"`
}

type UIRoutingGroupMember struct {
	ID         string `json:"id"`
	ProviderID string `json:"providerId"`
	ModelID    string `json:"modelId"`
	Enabled    bool   `json:"enabled"`
	Weight     int    `json:"weight,omitempty"`
}

type UIRoutingGroup struct {
	ID          string                 `json:"id"`
	Name        string                 `json:"name"`
	Description string                 `json:"description,omitempty"`
	Strategy    string                 `json:"strategy"`
	Pick        string                 `json:"pick,omitempty"`
	Enabled     bool                   `json:"enabled"`
	Members     []UIRoutingGroupMember `json:"members"`
}

type UIProxyConfig struct {
	Enabled          bool   `json:"enabled"`
	Host             string `json:"host"`
	Port             int    `json:"port"`
	OutboundDisabled bool   `json:"outboundDisabled"`
	OutboundProxy    string `json:"outboundProxy,omitempty"`
	DebugLocalOnly   *bool  `json:"debugLocalOnly,omitempty"`
}

type LoadResult struct {
	GoogleOne            bool                          `json:"googleOne,omitempty"`
	ProxyChecks          map[string]profile.ProxyCheck `json:"proxyChecks,omitempty"`
	SavedProxies         map[string]string             `json:"savedProxies"`
	OK                   bool                          `json:"ok"`
	Path                 string                        `json:"path,omitempty"`
	Version              int                           `json:"version,omitempty"`
	Proxy                UIProxyConfig                 `json:"proxy,omitempty"`
	Profiles             []UIVendor                    `json:"profiles,omitempty"`
	SubscriptionAccounts []UISubscriptionAccount       `json:"subscriptionAccounts,omitempty"`
	RouteBackends        []UIRouteBackend              `json:"routeBackends,omitempty"`
	RoutingGroups        []UIRoutingGroup              `json:"routingGroups,omitempty"`
	Error                string                        `json:"error,omitempty"`
}

type SaveInput struct {
	GoogleOne            *bool                   `json:"googleOne,omitempty"`
	DeleteLocalSources   []string                `json:"deleteLocalSources,omitempty"`
	IgnoreLocalSources   []string                `json:"ignoreLocalSources,omitempty"`
	Profiles             []UIVendor              `json:"profiles"`
	Proxy                *UIProxyConfig          `json:"proxy"`
	SubscriptionAccounts []UISubscriptionAccount `json:"subscriptionAccounts,omitempty"`
	RouteBackends        []UIRouteBackend        `json:"routeBackends,omitempty"`
	RoutingGroups        []UIRoutingGroup        `json:"routingGroups,omitempty"`
}

type SaveResult struct {
	GoogleOne            bool                          `json:"googleOne,omitempty"`
	ProxyChecks          map[string]profile.ProxyCheck `json:"proxyChecks,omitempty"`
	SavedProxies         map[string]string             `json:"savedProxies"`
	OK                   bool                          `json:"ok"`
	Path                 string                        `json:"path,omitempty"`
	Version              int                           `json:"version,omitempty"`
	Proxy                UIProxyConfig                 `json:"proxy,omitempty"`
	Profiles             []UIVendor                    `json:"profiles,omitempty"`
	SubscriptionAccounts []UISubscriptionAccount       `json:"subscriptionAccounts,omitempty"`
	RouteBackends        []UIRouteBackend              `json:"routeBackends,omitempty"`
	RoutingGroups        []UIRoutingGroup              `json:"routingGroups,omitempty"`
	Error                string                        `json:"error,omitempty"`
}

func vendorToUI(p profile.Profile) UIVendor {
	models := make([]UIModel, 0, len(p.Models))
	for _, m := range p.Models {
		models = append(models, UIModel{
			ID:            m.ID,
			Label:         m.Label,
			Model:         m.Model,
			APIStyle:      string(m.APIStyle),
			BaseURL:       m.BaseURL,
			APIKey:        m.APIKey,
			OutboundProxy: m.OutboundProxy,
		})
	}
	adapter := strings.TrimSpace(p.ModelAdapter)
	if adapter == "" {
		adapter = "openai-compatible"
	}
	usageSupported := false
	if strings.EqualFold(strings.TrimSpace(p.Kind), "api") {
		if baseURL, _, tmpl, err := resolveVendorCredentials(p); err == nil {
			usageSupported = usage.SupportsVendorUsage(baseURL, tmpl)
		}
		if !usageSupported {
			tmpl := "auto"
			if p.UsageQuery != nil && strings.TrimSpace(p.UsageQuery.TemplateType) != "" {
				tmpl = strings.TrimSpace(p.UsageQuery.TemplateType)
			}
			for _, acc := range p.Accounts {
				if base := strings.TrimSpace(acc.BaseURL); base != "" && usage.SupportsVendorUsage(base, tmpl) {
					usageSupported = true
					break
				}
			}
		}
	}
	var accounts []UIAPIAccount
	if len(p.Accounts) > 0 {
		accounts = make([]UIAPIAccount, 0, len(p.Accounts))
		for _, a := range p.Accounts {
			accounts = append(accounts, UIAPIAccount{
				ID:            a.ID,
				Label:         a.Label,
				BaseURL:       a.BaseURL,
				APIKey:        a.APIKey,
				OutboundProxy: a.OutboundProxy,
			})
		}
	}
	return UIVendor{
		Name:                   p.Name,
		Kind:                   p.Kind,
		LocalProvider:          p.LocalProvider,
		SubscriptionProviderID: p.SubscriptionProviderID,
		ModelAdapter:           adapter,
		DisabledModels:         p.DisabledModels,
		APIStyle:               string(p.APIStyle),
		BaseURL:                p.BaseURL,
		APIKey:                 p.APIKey,
		OutboundProxy:          p.OutboundProxy,
		Accounts:               accounts,
		UsageQuery:             usageQueryToUI(p.UsageQuery),
		UsageSupported:         usageSupported,
		Models:                 models,
	}
}

func vendorFromUI(v UIVendor) profile.Profile {
	models := make([]profile.Model, 0, len(v.Models))
	for _, m := range v.Models {
		models = append(models, profile.Model{
			OutboundProxy: m.OutboundProxy,
			ID:            m.ID,
			Label:         m.Label,
			Model:         m.Model,
			APIStyle:      profile.NormalizeAPIStyle(m.APIStyle),
			BaseURL:       m.BaseURL,
			APIKey:        m.APIKey,
		})
	}
	var accounts []profile.APIAccount
	if len(v.Accounts) > 0 {
		accounts = make([]profile.APIAccount, 0, len(v.Accounts))
		for _, a := range v.Accounts {
			accounts = append(accounts, profile.APIAccount{
				ID:            strings.TrimSpace(a.ID),
				Label:         strings.TrimSpace(a.Label),
				BaseURL:       strings.TrimSpace(a.BaseURL),
				APIKey:        strings.TrimSpace(a.APIKey),
				OutboundProxy: strings.TrimSpace(a.OutboundProxy),
			})
		}
	}
	var vendorStyle apistyle.Style
	if strings.TrimSpace(v.APIStyle) != "" {
		vendorStyle = profile.NormalizeAPIStyle(v.APIStyle)
	}
	return profile.NormalizeVendorProfile(profile.Profile{
		Name:                   v.Name,
		Kind:                   v.Kind,
		LocalProvider:          v.LocalProvider,
		SubscriptionProviderID: v.SubscriptionProviderID,
		ModelAdapter:           v.ModelAdapter,
		DisabledModels:         v.DisabledModels,
		APIStyle:               vendorStyle,
		BaseURL:                v.BaseURL,
		APIKey:                 v.APIKey,
		OutboundProxy:          strings.TrimSpace(v.OutboundProxy),
		Accounts:               accounts,
		UsageQuery:             usageQueryFromUI(v.UsageQuery),
		Models:                 models,
	}, 0)
}

func subscriptionAccountToUI(account profile.SubscriptionAccount) UISubscriptionAccount {
	models := make([]UIModel, 0, len(account.Models))
	for _, m := range account.Models {
		models = append(models, UIModel{
			ID:       m.ID,
			Label:    m.Label,
			Model:    m.Model,
			APIStyle: string(m.APIStyle),
			BaseURL:  m.BaseURL,
			APIKey:   m.APIKey,
		})
	}
	meta := profile.ResolveSubscriptionAccountMeta(account)
	plan := strings.TrimSpace(account.Plan)
	if plan == "" {
		plan = meta.Plan
	}
	return UISubscriptionAccount{
		ID:               account.ID,
		ProviderID:       account.ProviderID,
		Label:            account.Label,
		AccountName:      meta.AccountName,
		Email:            meta.Email,
		CredentialRef:    account.CredentialRef,
		NativeCredential: isExternalCredentialRef(account.CredentialRef),
		Status:           account.Status,
		Plan:             plan,
		OutboundProxy:    account.OutboundProxy,
		Models:           models,
	}
}

func subscriptionAccountFromUI(input UISubscriptionAccount) profile.SubscriptionAccount {
	models := make([]profile.Model, 0, len(input.Models))
	for _, m := range input.Models {
		models = append(models, profile.Model{
			ID:       m.ID,
			Label:    m.Label,
			Model:    m.Model,
			APIStyle: profile.NormalizeAPIStyle(m.APIStyle),
			BaseURL:  m.BaseURL,
			APIKey:   m.APIKey,
		})
	}
	return profile.SubscriptionAccount{
		ID:            strings.TrimSpace(input.ID),
		ProviderID:    strings.TrimSpace(input.ProviderID),
		Label:         strings.TrimSpace(input.Label),
		CredentialRef: strings.TrimSpace(input.CredentialRef),
		Status:        strings.TrimSpace(input.Status),
		Plan:          strings.TrimSpace(input.Plan),
		OutboundProxy: strings.TrimSpace(input.OutboundProxy),
		Models:        models,
	}
}

func removedSubscriptionAccounts(before []profile.SubscriptionAccount, after []profile.SubscriptionAccount) []profile.SubscriptionAccount {
	// A replacement keeps its account ID but changes the credential file.
	pathKey := func(account profile.SubscriptionAccount) string {
		path, err := resolveAuthCredentialRef(account.CredentialRef)
		if err != nil || path == "" {
			return ""
		}
		return strings.ToLower(filepath.Clean(path))
	}
	remaining := map[string]struct{}{}
	for _, account := range after {
		remaining[pathKey(account)] = struct{}{}
	}
	var removed []profile.SubscriptionAccount
	for _, account := range before {
		key := pathKey(account)
		if key == "" || account.ID == "" {
			continue
		}
		if _, ok := remaining[key]; !ok {
			removed = append(removed, account)
		}
	}
	return removed
}

func isExternalCredentialRef(ref string) bool {
	trimmed := strings.TrimSpace(ref)
	if trimmed == "" || !filepath.IsAbs(trimmed) {
		return false
	}
	subDir, err := config.SubscriptionDir()
	if err != nil || strings.TrimSpace(subDir) == "" {
		return true
	}
	rel, err := filepath.Rel(filepath.Clean(subDir), filepath.Clean(trimmed))
	if err != nil {
		return true
	}
	return rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func removeSubscriptionCredential(account profile.SubscriptionAccount) {
	if isExternalCredentialRef(account.CredentialRef) {
		// Never delete native CLI credentials (e.g. ~/.claude/.credentials.json or ~/.codex/auth.json).
		return
	}
	path, err := resolveAuthCredentialRef(account.CredentialRef)
	if err != nil || strings.TrimSpace(path) == "" {
		return
	}
	_ = os.Remove(path)
}

func routeBackendToUI(backend profile.DerivedRouteBackend) UIRouteBackend {
	return UIRouteBackend{
		ID:            backend.ID,
		SourceType:    backend.SourceType,
		SourceID:      backend.SourceID,
		SourceLabel:   backend.SourceLabel,
		ProviderID:    backend.ProviderID,
		ModelID:       backend.ModelID,
		UpstreamModel: backend.UpstreamModel,
		APIStyle:      string(backend.APIStyle),
		Enabled:       backend.Enabled,
		Priority:      backend.Priority,
		Weight:        backend.Weight,
	}
}

func routingGroupToUI(g profile.RoutingGroup) UIRoutingGroup {
	members := make([]UIRoutingGroupMember, 0, len(g.Members))
	for _, m := range g.Members {
		members = append(members, UIRoutingGroupMember{
			ID:         m.ID,
			ProviderID: m.ProviderID,
			ModelID:    m.ModelID,
			Enabled:    m.Enabled,
			Weight:     m.Weight,
		})
	}
	return UIRoutingGroup{
		ID:          g.ID,
		Name:        g.Name,
		Description: g.Description,
		Strategy:    g.Strategy,
		Pick:        g.Pick,
		Enabled:     g.Enabled,
		Members:     members,
	}
}

func routingGroupFromUI(g UIRoutingGroup) profile.RoutingGroup {
	members := make([]profile.RoutingGroupMember, 0, len(g.Members))
	for _, m := range g.Members {
		members = append(members, profile.RoutingGroupMember{
			ID:         strings.TrimSpace(m.ID),
			ProviderID: strings.TrimSpace(m.ProviderID),
			ModelID:    strings.TrimSpace(m.ModelID),
			Enabled:    m.Enabled,
			Weight:     m.Weight,
		})
	}
	return profile.RoutingGroup{
		ID:          strings.TrimSpace(g.ID),
		Name:        strings.TrimSpace(g.Name),
		Description: strings.TrimSpace(g.Description),
		Strategy:    strings.TrimSpace(g.Strategy),
		Pick:        strings.TrimSpace(g.Pick),
		Enabled:     g.Enabled,
		Members:     members,
	}
}

func storeToUI(s *profile.Store) LoadResult {
	path, _ := config.ProfilesPath()
	profiles := make([]UIVendor, 0, len(s.List))
	for _, p := range s.List {
		if strings.HasPrefix(strings.TrimSpace(p.Name), "__") {
			continue
		}
		profiles = append(profiles, vendorToUI(p))
	}
	accounts := make([]UISubscriptionAccount, 0, len(s.Subscriptions))
	for _, account := range s.Subscriptions {
		accounts = append(accounts, subscriptionAccountToUI(account))
	}
	backends := make([]UIRouteBackend, 0)
	for _, backend := range s.DerivedRouteBackends() {
		backends = append(backends, routeBackendToUI(backend))
	}
	groups := make([]UIRoutingGroup, 0, len(s.RoutingGroups))
	for _, g := range s.RoutingGroups {
		groups = append(groups, routingGroupToUI(g))
	}
	return LoadResult{
		GoogleOne:    s.GoogleOne,
		OK:           true,
		Path:         path,
		Version:      s.Version,
		SavedProxies: proxyCatalog(s),
		ProxyChecks:  s.ProxyChecks,
		Proxy: UIProxyConfig{
			Enabled:          s.Proxy.Enabled,
			Host:             s.Proxy.Host,
			Port:             s.Proxy.Port,
			OutboundDisabled: s.Proxy.OutboundDisabled,
			OutboundProxy:    s.Proxy.OutboundProxy,
			DebugLocalOnly:   boolPtr(s.Proxy.DebugLocalOnly),
		},
		Profiles:             profiles,
		SubscriptionAccounts: accounts,
		RouteBackends:        backends,
		RoutingGroups:        groups,
	}
}

// LoadProfiles automatically syncs local configs/credentials and loads profiles.json for the UI.
func LoadProfiles() LoadResult {
	SyncLocalSources()
	s, err := profile.WithLockedDesktopStore(func(s *profile.Store) (bool, error) {
		return profile.EnsureDefaultOllamaProfile(s), nil
	})
	if err != nil {
		return LoadResult{OK: false, Error: err.Error()}
	}
	return storeToUI(s)
}

// SaveProfiles merges UI payload into the on-disk store.
func SaveProfiles(input SaveInput) SaveResult {
	return saveProfilesWithOptions(input, discovery.Options{DisableLocalHTTP: true})
}

func saveProfilesWithOptions(input SaveInput, opts discovery.Options) SaveResult {
	if len(input.DeleteLocalSources) > 0 && len(input.IgnoreLocalSources) > 0 {
		return SaveResult{OK: false, Error: "choose one local removal scope"}
	}
	sourceIDs := input.IgnoreLocalSources
	if len(input.DeleteLocalSources) > 0 {
		sourceIDs = input.DeleteLocalSources
	}
	incoming := make([]profile.Profile, 0, len(input.Profiles))
	incomingNames := map[string]struct{}{}
	for _, v := range input.Profiles {
		if _, _, perr := netproxy.ParseChoice(v.OutboundProxy); perr != nil {
			return SaveResult{OK: false, Error: perr.Error()}
		}
		for _, model := range v.Models {
			if _, _, err := netproxy.ParseChoice(model.OutboundProxy); err != nil {
				return SaveResult{OK: false, Error: err.Error()}
			}
		}
		p := vendorFromUI(v)
		if !profile.IsAllowedStoreProfile(p) {
			continue
		}
		incoming = append(incoming, p)
		incomingNames[strings.ToLower(p.Name)] = struct{}{}
	}

	var removed []profile.SubscriptionAccount
	current, err := profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		before, err := json.Marshal(current)
		if err != nil {
			return false, err
		}
		if err := checkProxyChoices(current, input); err != nil {
			return false, err
		}
		var localSources []discovery.Source
		if len(sourceIDs) > 0 {
			scanned := discovery.Scan(current, opts)
			for _, id := range sourceIDs {
				found := false
				for _, s := range scanned {
					if s.ID == id && s.ManagedAccount != "" {
						localSources = append(localSources, s)
						found = true
						break
					}
				}
				if !found {
					return false, fmt.Errorf("local configuration changed; reopen the delete dialog")
				}
			}
		}
		preserved := make([]profile.Profile, 0)
		for _, p := range current.List {
			name := strings.TrimSpace(p.Name)
			if strings.HasPrefix(name, "__") {
				if _, seen := incomingNames[strings.ToLower(name)]; !seen {
					preserved = append(preserved, p)
				}
			}
		}
		current.List = append(incoming, preserved...)
		if input.GoogleOne != nil {
			current.GoogleOne = *input.GoogleOne
		}

		if input.Proxy != nil {
			if _, _, perr := netproxy.ParseChoice(input.Proxy.OutboundProxy); perr != nil {
				return false, perr
			}
			preserveDefaultProxy(current, input.Proxy.OutboundProxy)
			current.Proxy = profile.ProxyConfig{
				Enabled:          input.Proxy.Enabled,
				Host:             strings.TrimSpace(input.Proxy.Host),
				Port:             input.Proxy.Port,
				OutboundDisabled: input.Proxy.OutboundDisabled,
				OutboundProxy:    strings.TrimSpace(input.Proxy.OutboundProxy),
				DebugLocalOnly:   current.Proxy.DebugLocalOnly,
			}
			if input.Proxy.DebugLocalOnly != nil {
				current.Proxy.DebugLocalOnly = *input.Proxy.DebugLocalOnly
			}
		}
		if input.SubscriptionAccounts != nil {
			beforeAccounts := append([]profile.SubscriptionAccount(nil), current.Subscriptions...)
			current.Subscriptions = current.Subscriptions[:0]
			for _, item := range input.SubscriptionAccounts {
				if _, _, perr := netproxy.ParseChoice(item.OutboundProxy); perr != nil {
					return false, perr
				}
				account := subscriptionAccountFromUI(item)
				if account.ID == "" || account.ProviderID == "" {
					continue
				}
				current.Subscriptions = append(current.Subscriptions, account)
			}
			removed = removedSubscriptionAccounts(beforeAccounts, current.Subscriptions)
		}
		if input.RouteBackends != nil {
			current.RouteBackends = current.RouteBackends[:0]
			for _, item := range input.RouteBackends {
				id := strings.TrimSpace(item.ID)
				if id == "" {
					continue
				}
				enabled := item.Enabled
				current.RouteBackends = append(current.RouteBackends, profile.RouteBackend{
					ID:       id,
					Enabled:  &enabled,
					Priority: item.Priority,
					Weight:   item.Weight,
				})
			}
		}
		if input.RoutingGroups != nil {
			const maxModels = 6
			existing := make(map[string]int, len(current.RoutingGroups))
			for _, group := range current.RoutingGroups {
				existing[group.ID] = len(group.Members)
			}
			current.RoutingGroups = make([]profile.RoutingGroup, 0, len(input.RoutingGroups))
			for _, g := range input.RoutingGroups {
				if len(g.Members) > max(maxModels, existing[g.ID]) {
					return false, fmt.Errorf("routing group %q supports at most %d models", g.ID, maxModels)
				}
				current.RoutingGroups = append(current.RoutingGroups, routingGroupFromUI(g))
			}
		}
		profile.NormalizeDesktopStore(current)
		if !autoSyncDisabled() || len(localSources) > 0 {
			discovery.ReconcileAfterUserSave(current, opts)
		}
		after, err := json.Marshal(current)
		if err != nil {
			return false, err
		}
		for _, s := range localSources {
			if !slices.Contains(current.IgnoredDiscoveryIDs, s.ID) {
				return false, fmt.Errorf("local configuration is still in use")
			}
		}
		if len(input.DeleteLocalSources) > 0 {
			for _, s := range localSources {
				if err := s.RemoveLocalEntry(); err != nil {
					return false, err
				}
			}
		}
		return string(before) != string(after), nil
	})
	if err != nil {
		return SaveResult{OK: false, Error: err.Error()}
	}
	for _, account := range removed {
		removeSubscriptionCredential(account)
	}
	out := storeToUI(current)
	return SaveResult{
		GoogleOne:            out.GoogleOne,
		OK:                   true,
		Path:                 out.Path,
		SavedProxies:         out.SavedProxies,
		ProxyChecks:          out.ProxyChecks,
		Version:              out.Version,
		Proxy:                out.Proxy,
		Profiles:             out.Profiles,
		SubscriptionAccounts: out.SubscriptionAccounts,
		RouteBackends:        out.RouteBackends,
		RoutingGroups:        out.RoutingGroups,
	}
}

type ProxyConfigResult struct {
	DirectProviders int           `json:"-"`
	OK              bool          `json:"ok"`
	Proxy           UIProxyConfig `json:"proxy,omitempty"`
	Error           string        `json:"error,omitempty"`
}

func proxyConfigFromStore(s *profile.Store) UIProxyConfig {
	if s == nil {
		return UIProxyConfig{}
	}
	return UIProxyConfig{
		Enabled:          s.Proxy.Enabled,
		Host:             s.Proxy.Host,
		Port:             s.Proxy.Port,
		OutboundDisabled: s.Proxy.OutboundDisabled,
		OutboundProxy:    s.Proxy.OutboundProxy,
		DebugLocalOnly:   boolPtr(s.Proxy.DebugLocalOnly),
	}
}

// LoadProxyConfig returns normalized proxy bind settings from profiles.json.
func LoadProxyConfig() ProxyConfigResult {
	s, err := profile.LoadDesktop()
	if err != nil {
		return ProxyConfigResult{OK: false, Error: err.Error()}
	}
	return ProxyConfigResult{OK: true, Proxy: proxyConfigFromStore(s), DirectProviders: s.DirectProviderCount()}
}

// SaveProxyConfig merges proxy settings into profiles.json.
func SaveProxyConfig(input UIProxyConfig) ProxyConfigResult {
	if _, _, perr := netproxy.ParseChoice(input.OutboundProxy); perr != nil {
		return ProxyConfigResult{OK: false, Error: perr.Error()}
	}
	saved, err := profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		if err := checkProxyChoices(current, SaveInput{Proxy: &input}); err != nil {
			return false, err
		}
		preserveDefaultProxy(current, input.OutboundProxy)
		current.Proxy = profile.ProxyConfig{
			Enabled:          input.Enabled,
			Host:             strings.TrimSpace(input.Host),
			Port:             input.Port,
			OutboundDisabled: input.OutboundDisabled,
			OutboundProxy:    strings.TrimSpace(input.OutboundProxy),
			DebugLocalOnly:   current.Proxy.DebugLocalOnly,
		}
		if input.DebugLocalOnly != nil {
			current.Proxy.DebugLocalOnly = *input.DebugLocalOnly
		}
		return true, nil
	})
	if err != nil {
		return ProxyConfigResult{OK: false, Error: err.Error()}
	}
	return ProxyConfigResult{OK: true, Proxy: proxyConfigFromStore(saved)}
}

// ParseSaveInput decodes stdin JSON for profiles save.
func ParseSaveInput(data []byte) (SaveInput, error) {
	var input SaveInput
	if err := json.Unmarshal(data, &input); err != nil {
		return SaveInput{}, fmt.Errorf("parse save payload: %w", err)
	}
	return input, nil
}
