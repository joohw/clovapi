package desktop

import (
	"fmt"
	"strings"

	"github.com/clovapi/switcher/internal/discovery"
	"github.com/clovapi/switcher/internal/profile"
)

type DiscoveryScanResult struct {
	OK      bool               `json:"ok"`
	Sources []discovery.Source `json:"sources"`
	Error   string             `json:"error,omitempty"`
}

type DiscoveryImportResult struct {
	OK                   bool                    `json:"ok"`
	ImportedCount        int                     `json:"importedCount"`
	Warnings             []string                `json:"warnings,omitempty"`
	Profiles             []UIVendor              `json:"profiles,omitempty"`
	SubscriptionAccounts []UISubscriptionAccount `json:"subscriptionAccounts,omitempty"`
	RouteBackends        []UIRouteBackend        `json:"routeBackends,omitempty"`
	Error                string                  `json:"error,omitempty"`
}

// ScanLocalSources inspects the local machine (read-only) for reusable CLI OAuth
// credentials, provider configs, local runtimes, and environment API keys.
func ScanLocalSources() DiscoveryScanResult {
	return scanLocalSourcesWithOptions(discovery.Options{})
}

func scanLocalSourcesWithOptions(opts discovery.Options) DiscoveryScanResult {
	store, err := profile.LoadDesktop()
	if err != nil {
		return DiscoveryScanResult{OK: false, Error: err.Error()}
	}
	sources := discovery.Scan(store, opts)
	return DiscoveryScanResult{OK: true, Sources: sources}
}

// ImportLocalSources imports selected (or all unadded) discovered sources into profiles.json
// and attempts best-effort model sync for newly added providers/subscriptions.
func ImportLocalSources(ids []string) DiscoveryImportResult {
	return importLocalSourcesWithOptions(ids, discovery.Options{}, true)
}

func importLocalSourcesWithOptions(ids []string, opts discovery.Options, syncModels bool) DiscoveryImportResult {
	var sources []discovery.Source
	var importedCount int
	type syncTarget struct {
		vendorName    string
		credentialRef string
	}
	var toSync []syncTarget

	saved, err := profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		sources = discovery.Scan(current, opts)
		selected := map[string]bool{}
		for _, id := range ids {
			if trimmed := strings.TrimSpace(id); trimmed != "" {
				selected[trimmed] = true
			}
		}

		// Capture targets before Import modifies store
		beforeVendors := map[string]bool{}
		for _, p := range current.List {
			beforeVendors[strings.ToLower(p.Name)] = true
		}
		beforeSubs := map[string]bool{}
		for _, acc := range current.Subscriptions {
			beforeSubs[strings.ToLower(acc.CredentialRef)] = true
		}

		count, changed := discovery.Import(current, sources, ids)
		importedCount = count
		if !changed {
			return false, nil
		}
		for _, acc := range current.Subscriptions {
			if !beforeSubs[strings.ToLower(acc.CredentialRef)] {
				for _, p := range current.List {
					if strings.EqualFold(p.Kind, "subscription") && strings.EqualFold(p.SubscriptionProviderID, acc.ProviderID) {
						toSync = append(toSync, syncTarget{vendorName: p.Name, credentialRef: acc.CredentialRef})
						break
					}
				}
			}
		}
		for _, p := range current.List {
			if strings.EqualFold(p.Kind, "api") && !beforeVendors[strings.ToLower(p.Name)] && len(p.Models) == 0 {
				toSync = append(toSync, syncTarget{vendorName: p.Name})
			}
		}
		return true, nil
	})
	if err != nil {
		return DiscoveryImportResult{OK: false, Error: err.Error()}
	}

	var warnings []string
	if syncModels {
		for _, target := range toSync {
			res := ListVendorModelsWithCredential(target.vendorName, target.credentialRef)
			if !res.OK && strings.TrimSpace(res.Error) != "" {
				warnings = append(warnings, fmt.Sprintf("%s: %s", target.vendorName, res.Error))
			}
		}
		if len(toSync) > 0 {
			if latest, loadErr := profile.LoadDesktop(); loadErr == nil {
				saved = latest
			}
		}
	}

	ui := storeToUI(saved)
	return DiscoveryImportResult{
		OK:                   true,
		ImportedCount:        importedCount,
		Warnings:             warnings,
		Profiles:             ui.Profiles,
		SubscriptionAccounts: ui.SubscriptionAccounts,
		RouteBackends:        ui.RouteBackends,
	}
}
