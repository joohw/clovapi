package desktop

import (
	"flag"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/clovapi/switcher/internal/config"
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

var (
	autoSyncMu     sync.Mutex
	lastAutoSyncAt time.Time
)

const autoSyncTTL = 15 * time.Second

func autoSyncDisabled() bool {
	if config.IsDirOverridden() {
		return true
	}
	if flag.Lookup("test.v") != nil {
		return true
	}
	switch strings.ToLower(strings.TrimSpace(os.Getenv("CLOVAPI_DISABLE_LOCAL_DISCOVERY"))) {
	case "1", "true", "yes", "on":
		return true
	default:
		return false
	}
}

// SyncLocalSources automatically scans local CLI configs, native OAuth logins,
// local runtimes, and env vars into profiles.json on startup/load (throttled).
func SyncLocalSources() {
	if autoSyncDisabled() {
		return
	}
	autoSyncMu.Lock()
	if !lastAutoSyncAt.IsZero() && time.Since(lastAutoSyncAt) < autoSyncTTL {
		autoSyncMu.Unlock()
		return
	}
	lastAutoSyncAt = time.Now()
	autoSyncMu.Unlock()

	_ = syncLocalSourcesWithOptions(discovery.Options{}, true)
}

func pruneMissingExternalSubscriptions(current *profile.Store) bool {
	if current == nil || len(current.Subscriptions) == 0 {
		return false
	}
	kept := current.Subscriptions[:0]
	changed := false
	for _, acc := range current.Subscriptions {
		if isExternalCredentialRef(acc.CredentialRef) {
			if _, err := os.Stat(acc.CredentialRef); err != nil && os.IsNotExist(err) {
				changed = true
				continue
			}
		}
		kept = append(kept, acc)
	}
	if changed {
		current.Subscriptions = kept
	}
	return changed
}

func syncLocalSourcesWithOptions(opts discovery.Options, syncModels bool) DiscoveryImportResult {
	return importOrSyncWithOptions(nil, opts, syncModels, true)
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
	return importOrSyncWithOptions(ids, opts, syncModels, false)
}

func importOrSyncWithOptions(ids []string, opts discovery.Options, syncModels bool, pruneMissing bool) DiscoveryImportResult {
	var sources []discovery.Source
	var importedCount int
	type syncTarget struct {
		vendorName    string
		credentialRef string
	}
	var toSync []syncTarget

	saved, err := profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		pruned := false
		if pruneMissing {
			pruned = pruneMissingExternalSubscriptions(current)
		}
		sources = discovery.Scan(current, opts)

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
		if pruned && !changed {
			profile.NormalizeDesktopStore(current)
		}
		seenSync := map[string]bool{}
		addSync := func(vendorName, credentialRef string) {
			key := strings.ToLower(strings.TrimSpace(vendorName)) + "\x00" + strings.ToLower(strings.TrimSpace(credentialRef))
			if seenSync[key] {
				return
			}
			seenSync[key] = true
			toSync = append(toSync, syncTarget{vendorName: vendorName, credentialRef: credentialRef})
		}
		for _, acc := range current.Subscriptions {
			isNew := !beforeSubs[strings.ToLower(acc.CredentialRef)]
			needsModels := syncModels && len(acc.Models) == 0
			if !isNew && !needsModels {
				continue
			}
			for _, p := range current.List {
				if strings.EqualFold(p.Kind, "subscription") && strings.EqualFold(p.SubscriptionProviderID, acc.ProviderID) {
					addSync(p.Name, acc.CredentialRef)
					break
				}
			}
		}
		for _, p := range current.List {
			if strings.EqualFold(p.Kind, "api") && !beforeVendors[strings.ToLower(p.Name)] && len(p.Models) == 0 {
				addSync(p.Name, "")
				continue
			}
			if syncModels && strings.EqualFold(p.Kind, "subscription") && len(p.Models) == 0 {
				hasSub := false
				for _, acc := range current.Subscriptions {
					if strings.EqualFold(acc.ProviderID, p.SubscriptionProviderID) {
						hasSub = true
						break
					}
				}
				if !hasSub {
					hydrated := p
					profile.HydrateSubscriptionCredentials(&hydrated)
					if strings.TrimSpace(hydrated.APIKey) != "" {
						addSync(p.Name, "")
					}
				}
			}
		}
		if !changed && !pruned {
			return false, nil
		}
		return true, nil
	})
	if err != nil {
		return DiscoveryImportResult{OK: false, Error: err.Error()}
	}

	var warnings []string
	if syncModels && len(toSync) > 0 {
		for _, target := range toSync {
			res := syncVendorModels(target.vendorName, target.credentialRef)
			if !res.OK && strings.TrimSpace(res.Error) != "" {
				warnings = append(warnings, fmt.Sprintf("%s: %s", target.vendorName, res.Error))
			}
		}
		if latest, loadErr := profile.LoadDesktop(); loadErr == nil {
			saved = latest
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
