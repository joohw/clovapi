package profile

import (
	"net/http"
	"net/url"
	"strings"

	"github.com/clovapi/switcher/internal/netproxy"
)

func (c ProxyConfig) ResolveOutbound(account, vendor string) string {
	if _, legacyDirect, _ := netproxy.ParseChoice(c.OutboundProxy); c.OutboundDisabled || legacyDirect {
		return "direct"
	}
	if choice := netproxy.ResolveChoice(account, vendor); choice != "" {
		return choice
	}
	return strings.TrimSpace(c.OutboundProxy)
}

// DefaultOutboundTransport keeps the standard HTTP transport for callers
// without a provider context unless global direct mode is active.
func DefaultOutboundTransport() http.RoundTripper {
	s, err := Load()
	if err == nil && s.Proxy.ResolveOutbound("", "") == "direct" {
		return netproxy.ClientFor("direct", s.Proxy.Port).Transport
	}
	return http.DefaultTransport
}

// DirectProviderCount counts each provider with at least one enabled direct
// route. Resolve locally without opening a connection or refreshing credentials.
func (s *Store) DirectProviderCount() int {
	direct := make(map[string]bool)
	check := func(id, kind, source, base, choice string, models []Model) {
		if id == "" || direct[id] {
			return
		}
		for i, raw := range models {
			m := NormalizeModelEntry(raw, i)
			if enabled, _, _ := routeBackendPreference(s, DerivedRouteBackendID(kind, source, id, m.ID)); !enabled {
				continue
			}
			target, err := url.Parse(firstNonEmpty(m.BaseURL, base, "https://example.com"))
			if err != nil || target.Hostname() == "" {
				continue
			}
			proxy, err := netproxy.ForRequest(&http.Request{URL: target}, s.Proxy.ResolveOutbound(m.OutboundProxy, choice), s.Proxy.Port)
			if err == nil && proxy == nil {
				direct[id] = true
				return
			}
		}
	}
	subs := s.explicitSubscriptionProviders()
	for _, v := range s.List {
		id := ProviderIDFromStoreProfile(v)
		source := v.Name
		if v.Kind == "subscription" {
			if subs[id] {
				continue
			}
			if acc, ok := defaultSubscriptionAccount(id); ok {
				source = acc.ID
			}
		}
		if v.Kind == "api" && len(v.Accounts) > 0 {
			for _, acc := range v.Accounts {
				if strings.TrimSpace(acc.ID) != "" {
					check(id, v.Kind, acc.ID, firstNonEmpty(acc.BaseURL, v.BaseURL), s.Proxy.ResolveOutbound(acc.OutboundProxy, v.OutboundProxy), v.Models)
				}
			}
		} else {
			check(id, v.Kind, source, v.BaseURL, s.Proxy.ResolveOutbound("", v.OutboundProxy), v.Models)
		}
	}
	for _, acc := range s.Subscriptions {
		check(acc.ProviderID, "subscription", acc.ID, "", s.Proxy.ResolveOutbound(acc.OutboundProxy, ""), acc.Models)
	}
	return len(direct)
}
