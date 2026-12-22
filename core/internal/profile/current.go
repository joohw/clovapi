package profile

import (
	"sort"
	"strings"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/provider"
)

// EffectiveCurrent returns one fallback profile for compatibility when the
// store contains exactly one saved profile.
func (s *Store) EffectiveCurrent() (Profile, bool) {
	if s == nil {
		return Profile{}, false
	}
	if len(s.List) == 1 {
		p := normalizeStoredProfileCopy(s.List[0])
		if p.BaseURL != "" && p.APIStyle != "" {
			return p, true
		}
	}
	return Profile{}, false
}

func normalizeStoredProfileCopy(p Profile) Profile {
	return p
}

// HasProviderID reports whether providerID is a built-in provider or matches
// any configured vendor/subscription in the store.
func (s *Store) HasProviderID(providerID string) bool {
	target := strings.TrimSpace(providerID)
	if target == "" {
		return false
	}
	if provider.IsFixedProviderID(target) {
		return true
	}
	if s != nil && s.GoogleOne && target == provider.GoogleOneProviderID {
		return true
	}
	if s == nil {
		return false
	}
	for _, vendor := range s.List {
		if strings.EqualFold(ProviderIDFromStoreProfile(vendor), target) {
			return true
		}
	}
	for _, acc := range s.Subscriptions {
		if strings.EqualFold(strings.TrimSpace(acc.ProviderID), target) {
			return true
		}
	}
	return false
}

// FlatProfileForProviderModel resolves a provider/model pair into a flat
// Profile suitable for proxy forwarding.
func (s *Store) FlatProfileForProviderModel(providerID, modelID string) (Profile, bool) {
	flats := s.FlatProfilesForProviderModel(providerID, modelID)
	if len(flats) == 0 {
		return Profile{}, false
	}
	return flats[0], true
}

// FlatProfilesForProviderModel resolves all matching provider/model candidates
// into flat Profiles suitable for proxy forwarding, ordered by route backend
// priority. Disabled route backends are skipped.
func (s *Store) FlatProfilesForProviderModel(providerID, modelID string) []Profile {
	if s == nil {
		return nil
	}
	var out []Profile
	providerID = strings.TrimSpace(providerID)
	modelID = strings.TrimSpace(modelID)
	if providerID == "" || modelID == "" {
		return nil
	}
	if s.GoogleOne && providerID == provider.GoogleOneProviderID {
		hit, ok := FindProviderModel(s, providerID, modelID)
		id := DerivedRouteBackendID("agent", providerID, providerID, modelID)
		if enabled, _, _ := routeBackendPreference(s, id); !ok || !enabled {
			return nil
		}
		return []Profile{{
			Name: providerID + "/" + modelID, Model: modelID, Kind: "agent", APIStyle: hit.Model.APIStyle,
			RouteBackendID: id, RouteSourceType: "agent", RouteSourceID: providerID, RouteSourceLabel: hit.Vendor.Name,
		}}
	}
	subscriptionProviders := s.explicitSubscriptionProviders()
	for _, vendor := range s.List {
		if !strings.EqualFold(ProviderIDFromStoreProfile(vendor), providerID) {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(vendor.Kind), "subscription") && subscriptionProviders[providerID] {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(vendor.Kind), "api") && len(vendor.Accounts) > 0 {
			for _, acc := range vendor.Accounts {
				accID := strings.TrimSpace(acc.ID)
				if accID == "" {
					continue
				}
				accVendor := vendor
				accVendor.BaseURL = firstNonEmpty(acc.BaseURL, vendor.BaseURL)
				accVendor.APIKey = firstNonEmpty(acc.APIKey, vendor.APIKey)
				for i, raw := range vendor.Models {
					m := NormalizeModelEntry(raw, i)
					if !modelEntryMatches(m, modelID) && !(strings.EqualFold(modelID, "default") && i == 0) {
						continue
					}
					if p, ok := flattenRouteProfile(s, accVendor, m, providerID, accID); ok {
						p.RouteSourceLabel = firstNonEmpty(acc.Label, vendor.Name)
						p.OutboundProxy = s.Proxy.ResolveOutbound(acc.OutboundProxy, vendor.OutboundProxy)
						if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
							continue
						}
						out = append(out, p)
					}
				}
			}
			continue
		}
		for i, raw := range vendor.Models {
			m := NormalizeModelEntry(raw, i)
			if !modelEntryMatches(m, modelID) && !(strings.EqualFold(modelID, "default") && i == 0) {
				continue
			}
			if p, ok := flattenRouteProfile(s, vendor, m, providerID, routeSourceIDForVendor(vendor)); ok {
				p.OutboundProxy = s.Proxy.ResolveOutbound(m.OutboundProxy, vendor.OutboundProxy)
				if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
					continue
				}
				out = append(out, p)
			}
		}
		if len(vendor.Models) == 0 && strings.TrimSpace(vendor.Model) != "" &&
			(strings.EqualFold(modelID, "default") || strings.EqualFold(strings.TrimSpace(vendor.Model), modelID)) {
			m := NormalizeModelEntry(Model{
				ID:       strings.TrimSpace(vendor.Model),
				Label:    strings.TrimSpace(vendor.Model),
				Model:    strings.TrimSpace(vendor.Model),
				APIStyle: vendor.APIStyle,
			}, 0)
			if p, ok := flattenRouteProfile(s, vendor, m, providerID, routeSourceIDForVendor(vendor)); ok {
				p.OutboundProxy = s.Proxy.ResolveOutbound(m.OutboundProxy, vendor.OutboundProxy)
				if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
					continue
				}
				out = append(out, p)
			}
		}
	}
	for _, raw := range s.Subscriptions {
		acc := normalizeSubscriptionAccount(raw)
		if !strings.EqualFold(strings.TrimSpace(acc.ProviderID), providerID) {
			continue
		}
		for i, rawModel := range acc.Models {
			m := NormalizeModelEntry(rawModel, i)
			if s.ModelDisabled(acc.ProviderID, m.ID) {
				continue
			}
			if !modelEntryMatches(m, modelID) && !(strings.EqualFold(modelID, "default") && i == 0) {
				continue
			}
			vendor := Profile{
				Name:                   acc.Label,
				Kind:                   "subscription",
				SubscriptionProviderID: acc.ProviderID,
				ModelAdapter:           "subscription",
				APIStyle:               subscriptionAPIStyleForProvider(acc.ProviderID),
			}
			p := flattenRouteProfileUnchecked(vendor, m, providerID, acc.ID)
			p.RouteSourceID = acc.ID
			p.RouteSourceLabel = acc.Label
			p.OutboundProxy = s.Proxy.ResolveOutbound(acc.OutboundProxy, "")
			HydrateSubscriptionAccountCredentials(&p, acc)
			if strings.TrimSpace(p.BaseURL) != "" && strings.TrimSpace(p.APIKey) != "" {
				if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
					continue
				}
				out = append(out, p)
			}
		}
	}
	sortFlatProfilesByRoutePreference(s, out)
	return out
}

// FlatProfilesForUnifiedModel resolves an aggregate gateway model identifier.
//
// Resolution order:
//  1. Explicit `group/<id>` routing group prefix.
//  2. Explicit `provider/model` syntax (splitting on the first slash so nested
//     model names like `openrouter/anthropic/claude-sonnet-4` work naturally).
//  3. Bare `<id>` matching an enabled RoutingGroup.
//  4. Bare model IDs across all enabled providers and subscription accounts.
func (s *Store) FlatProfilesForUnifiedModel(requested string) (resolvedProviderID string, resolvedModelID string, profiles []Profile) {
	if s == nil {
		return "", "", nil
	}
	req := strings.TrimSpace(requested)
	if req == "" {
		return "", "", nil
	}
	if strings.HasPrefix(strings.ToLower(req), GroupModelPrefix) {
		if g, ok := s.FindRoutingGroup(req); ok {
			if flats := s.FlatProfilesForRoutingGroup(g); len(flats) > 0 {
				return "group", g.ID, flats
			}
		}
		return "", "", nil
	}
	if prefix, rest, hasSlash := strings.Cut(req, "/"); hasSlash {
		prefix = strings.TrimSpace(prefix)
		rest = strings.TrimSpace(rest)
		if prefix != "" && rest != "" && s.HasProviderID(prefix) {
			if flats := s.FlatProfilesForProviderModel(prefix, rest); len(flats) > 0 {
				return prefix, rest, flats
			}
		}
	}
	if g, ok := s.FindRoutingGroup(req); ok {
		if flats := s.FlatProfilesForRoutingGroup(g); len(flats) > 0 {
			return "group", g.ID, flats
		}
	}

	var out []Profile
	seenProviders := map[string]bool{}
	subscriptionProviders := s.explicitSubscriptionProviders()
	for _, vendor := range s.List {
		if strings.HasPrefix(strings.TrimSpace(vendor.Name), "__") {
			continue
		}
		pid := ProviderIDFromStoreProfile(vendor)
		if pid == "" {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(vendor.Kind), "subscription") && subscriptionProviders[pid] {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(vendor.Kind), "api") && len(vendor.Accounts) > 0 {
			for _, acc := range vendor.Accounts {
				accID := strings.TrimSpace(acc.ID)
				if accID == "" {
					continue
				}
				accVendor := vendor
				accVendor.BaseURL = firstNonEmpty(acc.BaseURL, vendor.BaseURL)
				accVendor.APIKey = firstNonEmpty(acc.APIKey, vendor.APIKey)
				for i, raw := range vendor.Models {
					m := NormalizeModelEntry(raw, i)
					if !modelEntryMatches(m, req) {
						continue
					}
					if p, ok := flattenRouteProfile(s, accVendor, m, pid, accID); ok {
						p.RouteSourceLabel = firstNonEmpty(acc.Label, vendor.Name)
						p.OutboundProxy = s.Proxy.ResolveOutbound(acc.OutboundProxy, vendor.OutboundProxy)
						if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
							continue
						}
						seenProviders[pid] = true
						out = append(out, p)
					}
				}
			}
			continue
		}
		for i, raw := range vendor.Models {
			m := NormalizeModelEntry(raw, i)
			if !modelEntryMatches(m, req) {
				continue
			}
			if p, ok := flattenRouteProfile(s, vendor, m, pid, routeSourceIDForVendor(vendor)); ok {
				p.OutboundProxy = s.Proxy.ResolveOutbound(m.OutboundProxy, vendor.OutboundProxy)
				if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
					continue
				}
				seenProviders[pid] = true
				out = append(out, p)
			}
		}
		if len(vendor.Models) == 0 && strings.TrimSpace(vendor.Model) != "" && strings.EqualFold(strings.TrimSpace(vendor.Model), req) {
			m := NormalizeModelEntry(Model{
				ID:       strings.TrimSpace(vendor.Model),
				Label:    strings.TrimSpace(vendor.Model),
				Model:    strings.TrimSpace(vendor.Model),
				APIStyle: vendor.APIStyle,
			}, 0)
			if p, ok := flattenRouteProfile(s, vendor, m, pid, routeSourceIDForVendor(vendor)); ok {
				p.OutboundProxy = s.Proxy.ResolveOutbound(m.OutboundProxy, vendor.OutboundProxy)
				if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
					continue
				}
				seenProviders[pid] = true
				out = append(out, p)
			}
		}
	}
	for _, raw := range s.Subscriptions {
		acc := normalizeSubscriptionAccount(raw)
		if acc.ProviderID == "" {
			continue
		}
		for i, rawModel := range acc.Models {
			m := NormalizeModelEntry(rawModel, i)
			if s.ModelDisabled(acc.ProviderID, m.ID) {
				continue
			}
			if !modelEntryMatches(m, req) {
				continue
			}
			vendor := Profile{
				Name:                   acc.Label,
				Kind:                   "subscription",
				SubscriptionProviderID: acc.ProviderID,
				ModelAdapter:           "subscription",
				APIStyle:               subscriptionAPIStyleForProvider(acc.ProviderID),
			}
			p := flattenRouteProfileUnchecked(vendor, m, acc.ProviderID, acc.ID)
			p.RouteSourceID = acc.ID
			p.RouteSourceLabel = acc.Label
			p.OutboundProxy = s.Proxy.ResolveOutbound(acc.OutboundProxy, "")
			HydrateSubscriptionAccountCredentials(&p, acc)
			if strings.TrimSpace(p.BaseURL) != "" && strings.TrimSpace(p.APIKey) != "" {
				if enabled, _, _ := routeBackendPreference(s, p.RouteBackendID); !enabled {
					continue
				}
				seenProviders[acc.ProviderID] = true
				out = append(out, p)
			}
		}
	}
	sortFlatProfilesByRoutePreference(s, out)
	if len(out) == 0 {
		return "", req, nil
	}
	pid := ""
	if len(seenProviders) == 1 {
		for k := range seenProviders {
			pid = k
		}
	} else if parts := strings.SplitN(out[0].Name, "/", 2); len(parts) == 2 {
		pid = parts[0]
	}
	return pid, req, out
}

func modelEntryMatches(m Model, modelID string) bool {
	id := strings.TrimSpace(modelID)
	return strings.EqualFold(strings.TrimSpace(m.ID), id) || strings.EqualFold(strings.TrimSpace(m.Model), id)
}

func routeSourceIDForVendor(vendor Profile) string {
	if strings.EqualFold(strings.TrimSpace(vendor.Kind), "subscription") {
		if acc, ok := defaultSubscriptionAccount(vendor.SubscriptionProviderID); ok {
			return acc.ID
		}
	}
	return strings.TrimSpace(vendor.Name)
}

func flattenRouteProfile(s *Store, vendor Profile, m Model, providerID string, sourceID string) (Profile, bool) {
	if vendor.ModelDisabled(m.ID) {
		return Profile{}, false
	}
	p := flattenRouteProfileUnchecked(vendor, m, providerID, sourceID)
	HydrateSubscriptionCredentials(&p)
	return p, strings.TrimSpace(p.BaseURL) != "" && p.APIStyle != ""
}

func flattenRouteProfileUnchecked(vendor Profile, m Model, providerID string, sourceID string) Profile {
	sourceType := strings.ToLower(strings.TrimSpace(vendor.Kind))
	if sourceType == "" {
		sourceType = "api"
	}
	sourceLabel := strings.TrimSpace(vendor.Name)
	backendID := DerivedRouteBackendID(sourceType, sourceID, providerID, m.ID)
	p := vendor
	p.Name = strings.TrimSpace(providerID) + "/" + strings.TrimSpace(m.ID)
	p.Model = firstNonEmpty(m.Model, m.ID, vendor.Model)
	p.APIStyle = firstStyle(m.APIStyle, vendor.APIStyle)
	p.BaseURL = firstNonEmpty(m.BaseURL, vendor.BaseURL)
	p.APIKey = firstNonEmpty(m.APIKey, vendor.APIKey)
	p.Models = nil
	p.RouteBackendID = backendID
	p.RouteSourceType = sourceType
	p.RouteSourceID = strings.TrimSpace(sourceID)
	p.RouteSourceLabel = sourceLabel
	return p
}

func sortFlatProfilesByRoutePreference(s *Store, profiles []Profile) {
	sort.SliceStable(profiles, func(i, j int) bool {
		_, pi, _ := routeBackendPreference(s, profiles[i].RouteBackendID)
		_, pj, _ := routeBackendPreference(s, profiles[j].RouteBackendID)
		if pi != pj {
			return pi < pj
		}
		return profiles[i].RouteBackendID < profiles[j].RouteBackendID
	})
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func firstStyle(values ...apistyle.Style) apistyle.Style {
	for _, v := range values {
		if strings.TrimSpace(string(v)) != "" {
			return v
		}
	}
	return ""
}

func (p Profile) ModelDisabled(id string) bool {
	for _, disabled := range p.DisabledModels {
		if strings.EqualFold(strings.TrimSpace(disabled), id) {
			return true
		}
	}
	return false
}

// ModelDisabled also covers subscription models cached on individual accounts.
func (s *Store) ModelDisabled(providerID, id string) bool {
	for _, p := range s.List {
		if len(p.DisabledModels) > 0 && strings.EqualFold(ProviderIDFromStoreProfile(p), providerID) && p.ModelDisabled(id) {
			return true
		}
	}
	return false
}
