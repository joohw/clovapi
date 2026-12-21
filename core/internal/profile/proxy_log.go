package profile

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/syslog"
)

// Only the proxy scheme and host are safe to display. Stored addresses may
// contain userinfo, and account identifiers may contain email addresses.
func proxyEndpoint(raw string) string {
	if raw == "" {
		return "system"
	}
	u, direct, err := netproxy.ParseChoice(raw)
	if direct {
		return "direct"
	}
	if err != nil || u == nil {
		return "invalid"
	}
	return u.Scheme + "://" + u.Host
}

func proxyBindings(s *Store) map[string]string {
	out := map[string]string{}
	for _, v := range s.List {
		id := syslog.SafeID(ProviderIDFromStoreProfile(v))
		if v.OutboundProxy != "" {
			out["provider="+id] = v.OutboundProxy
		}
		for i, a := range v.Accounts {
			if a.OutboundProxy != "" {
				out[fmt.Sprintf("provider=%s account#%d", id, i+1)] = a.OutboundProxy
			}
		}
	}
	for i, a := range s.Subscriptions {
		if a.OutboundProxy != "" {
			out[fmt.Sprintf("subscription=%s account#%d", syslog.SafeID(a.ProviderID), i+1)] = a.OutboundProxy
		}
	}
	return out
}

func proxyChanges(before []byte, s *Store) []string {
	old := Store{Proxy: defaultProxyConfig()}
	if len(before) > 0 && json.Unmarshal(before, &old) != nil {
		return nil
	}
	prev, next := old.Proxy, s.Proxy
	var changes []string
	if prev.OutboundDisabled != next.OutboundDisabled {
		if next.OutboundDisabled {
			changes = append(changes, "出站代理已关闭 · 强制直连")
		} else {
			changes = append(changes, "出站代理已开启")
		}
	}
	if prev.OutboundProxy != next.OutboundProxy {
		changes = append(changes, "默认代理 "+proxyEndpoint(prev.OutboundProxy)+" → "+proxyEndpoint(next.OutboundProxy))
	}
	if prev.Host != next.Host || prev.Port != next.Port {
		changes = append(changes, fmt.Sprintf("网关监听地址 %s:%d → %s:%d", syslog.SafeID(prev.Host), prev.Port, syslog.SafeID(next.Host), next.Port))
	}
	if prev.Enabled != next.Enabled {
		changes = append(changes, fmt.Sprintf("网关启用设置 %t → %t", prev.Enabled, next.Enabled))
	}
	for addr := range s.SavedProxies {
		if _, ok := old.SavedProxies[addr]; !ok {
			changes = append(changes, "添加代理 "+proxyEndpoint(addr))
		}
	}
	for addr := range old.SavedProxies {
		if _, ok := s.SavedProxies[addr]; !ok {
			changes = append(changes, "删除代理 "+proxyEndpoint(addr))
		}
	}
	a, b := proxyBindings(&old), proxyBindings(s)
	for key := range a {
		if _, ok := b[key]; !ok {
			b[key] = ""
		}
	}
	for key, value := range b {
		if a[key] == value {
			continue
		}
		binding := func(raw string) string {
			if raw == "" {
				return "inherit"
			}
			return proxyEndpoint(raw)
		}
		changes = append(changes, fmt.Sprintf("代理绑定 %s · %s → %s", key, binding(a[key]), binding(value)))
	}
	sort.Strings(changes)
	return changes
}

func logSaved(before []byte, s *Store) {
	if changes := proxyChanges(before, s); len(changes) > 0 {
		syslog.Write("config", strings.Join(changes, " · "))
	} else {
		syslog.Write("system", s.LogSavedMessage())
	}
}
