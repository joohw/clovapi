package desktop

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
)

type ProxyChange struct {
	URL    string `json:"url"`
	Name   string `json:"name"`
	Remove bool   `json:"remove"`
}

func proxyAddress(value string) string {
	value = strings.TrimSpace(value)
	switch strings.ToLower(value) {
	case "", "direct", "none", "off":
		return ""
	}
	return value
}

// Bound URLs from older configurations stay selectable after the first switch.
func boundProxies(s *profile.Store) map[string]string {
	out := map[string]string{}
	add := func(v string) {
		if addr := proxyAddress(v); addr != "" {
			name := "Proxy"
			if u, _, err := netproxy.ParseChoice(addr); err == nil && u != nil {
				name = u.Host
			}
			out[addr] = name
		}
	}
	add(s.Proxy.OutboundProxy)
	for _, v := range s.List {
		add(v.OutboundProxy)
		for _, a := range v.Accounts {
			add(a.OutboundProxy)
		}
	}
	for _, a := range s.Subscriptions {
		add(a.OutboundProxy)
	}
	return out
}

func proxyCatalog(s *profile.Store) map[string]string {
	entries := boundProxies(s)
	for addr, name := range s.SavedProxies {
		entries[addr] = name
	}
	return entries
}

func checkProxyChoices(s *profile.Store, input SaveInput) error {
	catalog := proxyCatalog(s)
	check := func(v string) error {
		if addr := proxyAddress(v); addr != "" && catalog[addr] == "" {
			return fmt.Errorf("add this proxy before selecting it")
		}
		return nil
	}
	if input.Proxy != nil {
		if err := check(input.Proxy.OutboundProxy); err != nil {
			return err
		}
	}
	for _, v := range input.Profiles {
		if err := check(v.OutboundProxy); err != nil {
			return err
		}
		for _, a := range v.Accounts {
			if err := check(a.OutboundProxy); err != nil {
				return err
			}
		}
	}
	for _, a := range input.SubscriptionAccounts {
		if err := check(a.OutboundProxy); err != nil {
			return err
		}
	}
	s.SavedProxies = catalog
	return nil
}

func changeOutbound(s *profile.Store, c ProxyChange) error {
	addr, name := strings.TrimSpace(c.URL), strings.TrimSpace(c.Name)
	catalog := proxyCatalog(s)
	if c.Remove {
		if _, ok := boundProxies(s)[addr]; ok {
			return fmt.Errorf("proxy still in use")
		}
		delete(catalog, addr)
	} else {
		u, _, err := netproxy.ParseChoice(addr)
		if err != nil || u == nil || !strings.Contains(addr, "://") || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
			return fmt.Errorf("invalid proxy address")
		}
		port, err := strconv.Atoi(u.Port())
		if err != nil || port < 1 || port > 65535 {
			return fmt.Errorf("invalid proxy port")
		}
		if name == "" {
			return fmt.Errorf("proxy name required")
		}
		for existing, label := range catalog {
			if strings.EqualFold(name, label) {
				return fmt.Errorf("proxy name already exists")
			}
			other, _, err := netproxy.ParseChoice(existing)
			if err == nil && other != nil && strings.EqualFold(other.Host, u.Host) && other.Scheme == u.Scheme && other.User.String() == u.User.String() {
				return fmt.Errorf("proxy already exists")
			}
		}
		catalog[addr] = name
	}
	s.SavedProxies = catalog
	return nil
}

func UpdateOutbound(c ProxyChange) error {
	_, err := profile.WithLockedDesktopStore(func(s *profile.Store) (bool, error) {
		err := changeOutbound(s, c)
		return err == nil, err
	})
	return err
}
