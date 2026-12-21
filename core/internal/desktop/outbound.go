package desktop

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/syslog"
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
	// Preserve legacy defaults in the catalog without binding every provider.
	if addr := proxyAddress(s.Proxy.OutboundProxy); addr != "" {
		if u, _, err := netproxy.ParseChoice(addr); err == nil && u != nil {
			entries[addr] = u.Host
		}
	}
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
		if _, ok := boundProxies(s)[addr]; ok || addr == s.Proxy.OutboundProxy {
			return fmt.Errorf("proxy still in use")
		}
		delete(catalog, addr)
		delete(s.ProxyChecks, addr)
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

// Older stores may only reference the current default, without a catalog entry.
func preserveDefaultProxy(s *profile.Store, next string) {
	addr := proxyAddress(s.Proxy.OutboundProxy)
	if addr == "" || addr == next || s.SavedProxies[addr] != "" {
		return
	}
	name := proxyCatalog(s)[addr]
	if name == "" {
		return
	}
	if s.SavedProxies == nil {
		s.SavedProxies = make(map[string]string)
	}
	s.SavedProxies[addr] = name
}

// TestOutbound only accepts the system proxy or a registered proxy.
func TestOutbound(ctx context.Context, address string) (TestResult, error) {
	s, err := profile.LoadDesktop()
	if err != nil {
		return TestResult{}, err
	}
	if s.Proxy.ResolveOutbound("", "") == "direct" {
		return TestResult{}, fmt.Errorf("outbound proxy is disabled")
	}
	endpoint := "system"
	if address != "" {
		if _, ok := proxyCatalog(s)[address]; !ok {
			return TestResult{}, fmt.Errorf("unknown proxy")
		}
		u, _, err := netproxy.ParseChoice(address)
		if err != nil || u == nil {
			return TestResult{}, fmt.Errorf("invalid proxy")
		}
		endpoint = u.Scheme + "://" + u.Host
	}
	systemAddress := ""
	if address == "" {
		if current := netproxy.SystemProxyAddress(); current != nil {
			systemAddress = *current
		}
	}
	started := time.Now()
	info, detail := netproxy.Probe(ctx, address, s.Proxy.Port)
	passed := info.IP != ""
	if !passed {
		detail = fmt.Sprintf("%s · %d ms", detail, time.Since(started).Milliseconds())
	}
	_, err = profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		if address != "" && proxyCatalog(current)[address] != proxyCatalog(s)[address] {
			return false, nil
		}
		return recordProxyCheck(current, address, systemAddress, info, detail, started.UnixMilli()), nil
	})
	if err != nil {
		return TestResult{}, err
	}
	summary, stream := "Proxy test passed", "system"
	if !passed {
		summary, stream = "Proxy test failed", "stderr"
	}
	text := fmt.Sprintf("%s · %s", endpoint, detail)
	syslog.Writef(stream, "%s · %s", summary, text)
	return TestResult{OK: true, Passed: passed, Summary: summary, Text: text}, nil
}

func recordProxyCheck(s *profile.Store, address, system string, info netproxy.ExitInfo, detail string, at int64) bool {
	if s.ProxyChecks == nil {
		s.ProxyChecks = map[string]profile.ProxyCheck{}
	}
	previous := s.ProxyChecks[address]
	if previous.TestedAt > at {
		return false
	}
	check := profile.ProxyCheck{ExitInfo: info, Detail: detail, TestedAt: at, SystemAddress: system}
	if info.IP != "" {
		check.LastSuccess = at
	} else if previous.SystemAddress == system {
		check.ExitInfo = previous.ExitInfo
		check.LastSuccess = previous.LastSuccess
	}
	s.ProxyChecks[address] = check
	return true
}
