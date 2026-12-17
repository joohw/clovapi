package desktop

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/usage"
)

var syncVendorModels = ListVendorModelsWithCredential

var (
	subscriptionModelSyncMu       sync.Mutex
	subscriptionModelSyncLast     = map[string]time.Time{}
	subscriptionModelSyncCooldown = 2 * time.Minute
)

type UsageQueryUI struct {
	Enabled          bool   `json:"enabled"`
	TemplateType     string `json:"templateType"`
	AutoIntervalMins int    `json:"autoIntervalMinutes,omitempty"`
}

type VendorUsageResult struct {
	OK       bool         `json:"ok"`
	Vendor   string       `json:"vendor,omitempty"`
	Template string       `json:"templateType,omitempty"`
	Text     string       `json:"text,omitempty"`
	Usage    usage.Result `json:"usage,omitempty"`
	Error    string       `json:"error,omitempty"`
}

func usageQueryToUI(q *profile.UsageQuery) *UsageQueryUI {
	if q == nil {
		return &UsageQueryUI{Enabled: true, TemplateType: usage.TemplateAuto}
	}
	return &UsageQueryUI{
		Enabled:          q.Enabled,
		TemplateType:     strings.TrimSpace(q.TemplateType),
		AutoIntervalMins: q.AutoIntervalMins,
	}
}

func usageQueryFromUI(q *UsageQueryUI) *profile.UsageQuery {
	if q == nil {
		return nil
	}
	return &profile.UsageQuery{
		Enabled:          q.Enabled,
		TemplateType:     strings.TrimSpace(q.TemplateType),
		AutoIntervalMins: q.AutoIntervalMins,
	}
}

func resolveVendorCredentials(vendor profile.Profile) (baseURL, apiKey, templateType string, err error) {
	if strings.ToLower(strings.TrimSpace(vendor.Kind)) != "api" {
		return "", "", "", fmt.Errorf("usage query is only supported for API vendors")
	}
	baseURL = strings.TrimSpace(vendor.BaseURL)
	apiKey = strings.TrimSpace(vendor.APIKey)
	if baseURL == "" || apiKey == "" {
		for _, model := range vendor.Models {
			modelBaseURL := strings.TrimSpace(model.BaseURL)
			modelAPIKey := strings.TrimSpace(model.APIKey)
			if modelBaseURL != "" && modelAPIKey != "" {
				baseURL = modelBaseURL
				apiKey = modelAPIKey
				break
			}
		}
	}
	if baseURL == "" || apiKey == "" {
		return "", "", "", fmt.Errorf("vendor base URL and API key are required")
	}
	templateType = usage.TemplateAuto
	if vendor.UsageQuery != nil {
		if !vendor.UsageQuery.Enabled {
			return "", "", "", fmt.Errorf("usage query is disabled for this vendor")
		}
		if t := strings.TrimSpace(vendor.UsageQuery.TemplateType); t != "" {
			templateType = t
		}
	}
	return baseURL, apiKey, templateType, nil
}

func querySubscriptionVendorUsage(vendor profile.Profile) usage.Result {
	return querySubscriptionVendorUsageWithCredential(vendor, "")
}

func querySubscriptionVendorUsageWithCredential(vendor profile.Profile, credentialRef string) usage.Result {
	flat := vendor
	if strings.TrimSpace(credentialRef) != "" {
		profile.HydrateSubscriptionAccountCredentials(&flat, profile.SubscriptionAccount{
			ProviderID:    vendor.SubscriptionProviderID,
			CredentialRef: credentialRef,
		})
	} else {
		profile.HydrateSubscriptionCredentials(&flat)
	}
	if strings.TrimSpace(flat.APIKey) == "" {
		return usage.Result{Success: false, Kind: "subscription", Error: "subscription not logged in"}
	}
	return usage.QuerySubscriptionUsage(flat.SubscriptionProviderID, flat.APIKey, flat.AccountID)
}

// QueryVendorUsage queries upstream quota/balance for one persisted API or subscription vendor.
func QueryVendorUsage(vendorName string) VendorUsageResult {
	return QueryVendorUsageWithCredential(vendorName, "")
}

func subscriptionNeedsModelSync(s *profile.Store, vendor profile.Profile, credentialRef string) bool {
	ref := strings.TrimSpace(credentialRef)
	if ref != "" && s != nil {
		for _, acc := range s.Subscriptions {
			if strings.EqualFold(strings.TrimSpace(acc.ProviderID), strings.TrimSpace(vendor.SubscriptionProviderID)) &&
				strings.EqualFold(strings.TrimSpace(acc.CredentialRef), ref) {
				return len(acc.Models) == 0
			}
		}
	}
	return len(vendor.Models) == 0
}

func maybeSyncSubscriptionModels(vendorName, credentialRef string) {
	key := strings.ToLower(strings.TrimSpace(vendorName)) + "\x00" + strings.ToLower(strings.TrimSpace(credentialRef))
	now := time.Now()
	subscriptionModelSyncMu.Lock()
	if last, ok := subscriptionModelSyncLast[key]; ok && now.Sub(last) < subscriptionModelSyncCooldown {
		subscriptionModelSyncMu.Unlock()
		return
	}
	subscriptionModelSyncLast[key] = now
	subscriptionModelSyncMu.Unlock()

	_ = syncVendorModels(vendorName, credentialRef)
}

// SyncSubscriptionAfterLogin imports any newly authorized subscription account
// and ensures its model list is populated.
func SyncSubscriptionAfterLogin(providerID, credentialRef string) {
	SyncLocalSources()
	s, err := profile.LoadDesktop()
	if err != nil {
		return
	}
	pid := strings.TrimSpace(providerID)
	ref := strings.TrimSpace(credentialRef)
	for _, p := range s.List {
		if strings.EqualFold(p.Kind, "subscription") && strings.EqualFold(strings.TrimSpace(p.SubscriptionProviderID), pid) {
			if subscriptionNeedsModelSync(s, p, ref) {
				maybeSyncSubscriptionModels(p.Name, ref)
			}
			return
		}
	}
}

// QueryVendorUsageWithCredential queries one vendor, using an explicit
// subscription account credential when provided.
func QueryVendorUsageWithCredential(vendorName, credentialRef string) VendorUsageResult {
	name := strings.TrimSpace(vendorName)
	if name == "" {
		return VendorUsageResult{OK: false, Error: "vendorName is required"}
	}
	s, err := profile.LoadDesktop()
	if err != nil {
		return VendorUsageResult{OK: false, Error: err.Error()}
	}
	vendor, ok := profile.FindStoreVendorProfile(s, name)
	if !ok {
		return VendorUsageResult{OK: false, Error: fmt.Sprintf("vendor not found: %s", name)}
	}
	if strings.EqualFold(strings.TrimSpace(vendor.Kind), "subscription") || strings.TrimSpace(vendor.SubscriptionProviderID) != "" {
		result := querySubscriptionVendorUsageWithCredential(vendor, credentialRef)
		if result.Success && subscriptionNeedsModelSync(s, vendor, credentialRef) {
			maybeSyncSubscriptionModels(name, credentialRef)
		}
		return VendorUsageResult{
			OK:       result.Success,
			Vendor:   name,
			Template: "subscription",
			Text:     strings.TrimSpace(result.Text),
			Usage:    result,
			Error:    result.Error,
		}
	}
	accountProxy := vendor.OutboundProxy
	if ref := strings.TrimSpace(credentialRef); ref != "" {
		for _, acc := range vendor.Accounts {
			if strings.EqualFold(strings.TrimSpace(acc.ID), ref) {
				if strings.TrimSpace(acc.BaseURL) != "" {
					vendor.BaseURL = strings.TrimSpace(acc.BaseURL)
				}
				if strings.TrimSpace(acc.APIKey) != "" {
					vendor.APIKey = strings.TrimSpace(acc.APIKey)
				}
				if strings.TrimSpace(acc.OutboundProxy) != "" {
					accountProxy = acc.OutboundProxy
				}
				break
			}
		}
	}
	baseURL, apiKey, templateType, err := resolveVendorCredentials(vendor)
	if err != nil {
		return VendorUsageResult{OK: false, Vendor: name, Error: err.Error()}
	}
	outboundProxy := netproxy.ResolveChoice(accountProxy, vendor.OutboundProxy, s.Proxy.OutboundProxy)
	result := usage.QueryVendorUsageWithProxy(baseURL, apiKey, templateType, outboundProxy)
	return VendorUsageResult{
		OK:       result.Success,
		Vendor:   name,
		Template: templateType,
		Text:     strings.TrimSpace(result.Text),
		Usage:    result,
		Error:    result.Error,
	}
}
