package profile

import (
	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/netproxy"
)

const StoreVersion = 7

const (
	DefaultProxyHost = "0.0.0.0"
	DefaultProxyPort = 27483
)

// APIAccount represents one API key / endpoint account under an API vendor.
type APIAccount struct {
	ID            string `json:"id"`
	Label         string `json:"label,omitempty"`
	BaseURL       string `json:"base_url,omitempty"`
	APIKey        string `json:"api_key"`
	OutboundProxy string `json:"outbound_proxy,omitempty"`
}

// Profile is one saved upstream binding (API surface + endpoint + credentials).
type Profile struct {
	Name                   string         `json:"name,omitempty"`
	Kind                   string         `json:"kind,omitempty"`
	LocalProvider          string         `json:"local_provider,omitempty"`
	SubscriptionProviderID string         `json:"subscription_provider_id,omitempty"`
	ModelAdapter           string         `json:"model_adapter,omitempty"`
	APIStyle               apistyle.Style `json:"api_style"`
	BaseURL                string         `json:"base_url"`
	APIKey                 string         `json:"api_key"`
	AccountID              string         `json:"account_id,omitempty"` // ChatGPT account id for Codex subscription upstream
	Model                  string         `json:"model,omitempty"`      // required for new profiles; used for probes and proxy defaults
	Models                 []Model        `json:"models,omitempty"`
	DisabledModels         []string       `json:"disabled_models,omitempty"`
	Accounts               []APIAccount   `json:"accounts,omitempty"`
	OutboundProxy          string         `json:"outbound_proxy,omitempty"`
	UsageQuery             *UsageQuery    `json:"usage_query,omitempty"`
	CredentialRef          string         `json:"-"`
	RouteBackendID         string         `json:"-"`
	RouteSourceType        string         `json:"-"`
	RouteSourceID          string         `json:"-"`
	RouteSourceLabel       string         `json:"-"`
}

// UsageQuery configures optional upstream quota/balance polling for API vendors.
// TemplateType follows cc-switch usage_script.template_type: auto, balance, token_plan.
type UsageQuery struct {
	Enabled          bool   `json:"enabled,omitempty"`
	TemplateType     string `json:"template_type,omitempty"`
	AutoIntervalMins int    `json:"auto_interval_minutes,omitempty"`
}

// Model is a desktop-compatible model entry nested under a vendor profile.
type Model struct {
	ID            string         `json:"id,omitempty"`
	Label         string         `json:"label,omitempty"`
	Model         string         `json:"model,omitempty"`
	APIStyle      apistyle.Style `json:"api_style,omitempty"`
	BaseURL       string         `json:"base_url,omitempty"`
	APIKey        string         `json:"api_key,omitempty"`
	OutboundProxy string         `json:"outbound_proxy,omitempty"`
}

// SubscriptionAccount is one official subscription login/account. Credentials
// live outside profiles.json and are referenced by CredentialRef.
type SubscriptionAccount struct {
	ID            string  `json:"id"`
	ProviderID    string  `json:"provider_id"`
	Label         string  `json:"label,omitempty"`
	CredentialRef string  `json:"credential_ref,omitempty"`
	Status        string  `json:"status,omitempty"`
	Plan          string  `json:"plan,omitempty"`
	OutboundProxy string  `json:"outbound_proxy,omitempty"`
	Models        []Model `json:"models,omitempty"`
	CreatedAt     string  `json:"created_at,omitempty"`
	UpdatedAt     string  `json:"updated_at,omitempty"`
}

// RouteBackend stores optional routing preferences for a derived backend. The
// callable connection details are still derived from profiles/subscriptions.
type RouteBackend struct {
	ID       string `json:"id"`
	Enabled  *bool  `json:"enabled,omitempty"`
	Priority int    `json:"priority,omitempty"`
	Weight   int    `json:"weight,omitempty"`
}

// SmartRoute optionally pins an ordered set of backends for one route match.
type SmartRoute struct {
	ID              string   `json:"id"`
	ProviderID      string   `json:"provider_id,omitempty"`
	MatchModel      string   `json:"match_model,omitempty"`
	IngressAPIStyle string   `json:"ingress_api_style,omitempty"`
	Strategy        string   `json:"strategy,omitempty"`
	BackendIDs      []string `json:"backend_ids,omitempty"`
	Enabled         bool     `json:"enabled"`
}

// ProxyConfig describes the built-in local proxy/daemon endpoint.
type ProxyConfig struct {
	Enabled          bool   `json:"enabled"`
	Host             string `json:"host"`
	Port             int    `json:"port"`
	OutboundDisabled bool   `json:"outbound_disabled,omitempty"`
	OutboundProxy    string `json:"outbound_proxy,omitempty"`
	DebugLocalOnly   bool   `json:"debug_local_only,omitempty"`
}

type RoutingGroupMember struct {
	ID         string `json:"id"`
	ProviderID string `json:"provider_id"`
	ModelID    string `json:"model_id"`
	Enabled    bool   `json:"enabled"`
	Weight     int    `json:"weight,omitempty"`
}

// RoutingGroup configures an ordered pool of models for Agents to call as one model ID (`group/<id>` or `<id>`).
type RoutingGroup struct {
	ID          string               `json:"id"`
	Name        string               `json:"name"`
	Description string               `json:"description,omitempty"`
	Strategy    string               `json:"strategy"` // "priority" | "round_robin" | "manual"
	Pick        string               `json:"pick,omitempty"`
	Enabled     bool                 `json:"enabled"`
	Members     []RoutingGroupMember `json:"members"`
}

type ProxyCheck struct {
	netproxy.ExitInfo
	TestedAt      int64  `json:"testedAt"`
	LastSuccess   int64  `json:"lastSuccess,omitempty"`
	Detail        string `json:"detail"`
	SystemAddress string `json:"systemAddress,omitempty"`
}

// GoogleOneModel is a public entry returned by the local Antigravity agent.
type GoogleOneModel struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// Store is persisted JSON.
type Store struct {
	// Authentication stays entirely with agy.
	GoogleOne           bool                  `json:"google_one,omitempty"`
	GoogleOneModels     []GoogleOneModel      `json:"google_one_models,omitempty"`
	GoogleOneReset      int64                 `json:"google_one_reset,omitempty"`
	ProxyChecks         map[string]ProxyCheck `json:"proxy_checks,omitempty"`
	SavedProxies        map[string]string     `json:"saved_proxies,omitempty"`
	Version             int                   `json:"version"`
	List                []Profile             `json:"profiles"` // all saved vendor/API profiles
	Subscriptions       []SubscriptionAccount `json:"subscriptions,omitempty"`
	RouteBackends       []RouteBackend        `json:"route_backends,omitempty"`
	Routes              []SmartRoute          `json:"routes,omitempty"`
	RoutingGroups       []RoutingGroup        `json:"routing_groups,omitempty"`
	Proxy               ProxyConfig           `json:"proxy"`
	AutoImportedIDs     []string              `json:"auto_imported_ids,omitempty"`
	IgnoredDiscoveryIDs []string              `json:"ignored_discovery_ids,omitempty"`
}
