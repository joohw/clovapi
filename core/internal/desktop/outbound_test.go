package desktop

import (
	"context"
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
	"testing"
)

func TestSavedProxyLifecycle(t *testing.T) {
	const a = "http://127.0.0.1:7890"
	const b = "socks5://127.0.0.1:7891"
	s := &profile.Store{Proxy: profile.ProxyConfig{OutboundProxy: a}}
	in := SaveInput{Profiles: []UIVendor{{Accounts: []UIAPIAccount{{OutboundProxy: b}}}}}
	if checkProxyChoices(s, in) == nil {
		t.Fatal("accepted unsaved proxy")
	}
	if err := changeOutbound(s, ProxyChange{Name: "B", URL: b}); err != nil {
		t.Fatal(err)
	}
	if s.Proxy.OutboundProxy != a || s.SavedProxies[a] == "" {
		t.Fatal("lost active proxy")
	}
	if err := checkProxyChoices(s, in); err != nil {
		t.Fatal(err)
	}
	if changeOutbound(s, ProxyChange{Name: "duplicate", URL: b + "/"}) == nil {
		t.Fatal("duplicate")
	}
	if _, bound := boundProxies(s)[a]; bound {
		t.Fatal("legacy default bound to all providers")
	}
	s.Proxy.OutboundProxy = "direct"
	s.Subscriptions = []profile.SubscriptionAccount{{OutboundProxy: b}}
	if changeOutbound(s, ProxyChange{URL: b, Remove: true}) == nil {
		t.Fatal("deleted bound proxy")
	}
	if err := changeOutbound(s, ProxyChange{URL: a, Remove: true}); err != nil {
		t.Fatal(err)
	}
	if len(proxyCatalog(s)) != 1 {
		t.Fatal("delete failed")
	}
}

func TestSavedProxyPersistsAcrossSwitch(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	const url = "http://127.0.0.1:8800"
	cfg := UIProxyConfig{Host: "127.0.0.1", Port: 27483, OutboundProxy: url}
	if SaveProxyConfig(cfg).OK {
		t.Fatal("unregistered switch")
	}
	if err := UpdateOutbound(ProxyChange{URL: url, Name: "Test"}); err != nil {
		t.Fatal(err)
	}
	if got := SaveProxyConfig(cfg); !got.OK {
		t.Fatal(got.Error)
	}
	if got := LoadProxyConfig().Proxy.OutboundProxy; got != url {
		t.Fatal("missing saved proxy")
	}
	cfg.OutboundProxy = "direct"
	if got := SaveProxyConfig(cfg); !got.OK {
		t.Fatal(got.Error)
	}
	store, err := profile.LoadDesktop()
	if err != nil {
		t.Fatal(err)
	}
	if storeToUI(store).SavedProxies[url] != "Test" {
		t.Fatal("lost saved address")
	}
	if err := UpdateOutbound(ProxyChange{URL: url, Remove: true}); err != nil {
		t.Fatal(err)
	}
}

func TestGlobalOutboundSwitchPersists(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	const addr = "http://127.0.0.1:7800"
	if err := UpdateOutbound(ProxyChange{URL: addr, Name: "Test"}); err != nil {
		t.Fatal(err)
	}
	cfg := LoadProxyConfig().Proxy
	if cfg.OutboundDisabled {
		t.Fatal("proxy should be enabled by default")
	}
	cfg.OutboundProxy = addr
	for _, disabled := range []bool{true, false} {
		cfg.OutboundDisabled = disabled
		if got := SaveProxyConfig(cfg); !got.OK {
			t.Fatal(got.Error)
		}
		cfg = LoadProxyConfig().Proxy
		if cfg.OutboundDisabled != disabled || cfg.OutboundProxy != addr {
			t.Fatal("lost global settings")
		}
		store, err := profile.LoadDesktop()
		if err != nil {
			t.Fatal(err)
		}
		want := addr
		if disabled {
			want = "direct"
		}
		if got := store.Proxy.ResolveOutbound("", ""); got != want {
			t.Fatalf("got %q, want %q", got, want)
		}
	}
}

func TestDefaultSlotSwap(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	const a = "http://127.0.0.1:8791"
	const b = "socks5://127.0.0.1:8792"
	for _, addr := range []string{a, b} {
		if err := UpdateOutbound(ProxyChange{URL: addr, Name: addr}); err != nil {
			t.Fatal(err)
		}
	}
	cfg := LoadProxyConfig().Proxy
	for _, addr := range []string{"", a, b, a, ""} {
		cfg.OutboundProxy = addr
		if r := SaveProxyConfig(cfg); !r.OK {
			t.Fatal(r.Error)
		}
		s, err := profile.LoadDesktop()
		if err != nil {
			t.Fatal(err)
		}
		if s.Proxy.ResolveOutbound("", "") != addr || s.Proxy.ResolveOutbound("", b) != b || s.Proxy.ResolveOutbound("direct", b) != "direct" {
			t.Fatal("incorrect default or override")
		}
		if len(s.SavedProxies) != 2 {
			t.Fatal("replacement lost a proxy")
		}
		if addr != "" && changeOutbound(s, ProxyChange{URL: addr, Remove: true}) == nil {
			t.Fatal("removed default")
		}
	}
}

func TestOutboundProbeRejectsUnknownAndDisabled(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	ctx := context.Background()
	if _, err := TestOutbound(ctx, "http://127.0.0.1:7890"); err == nil {
		t.Fatal("accepted unregistered proxy")
	}
	cfg := LoadProxyConfig().Proxy
	cfg.OutboundDisabled = true
	if r := SaveProxyConfig(cfg); !r.OK {
		t.Fatal(r.Error)
	}
	if _, err := TestOutbound(ctx, ""); err == nil {
		t.Fatal("tested system proxy when disabled")
	}
}

func TestProxyCheckDoesNotReplaceAddress(t *testing.T) {
	const addr = "http://127.0.0.1:8001"
	s := &profile.Store{SavedProxies: map[string]string{addr: "Demo"}}
	info := netproxy.ExitInfo{IP: "192.0.2.1", Country: "US", LatencyMS: 30}
	recordProxyCheck(s, addr, "", info, "ok", 1)
	info.IP = "192.0.2.2"
	recordProxyCheck(s, addr, "", info, "ok", 2)
	recordProxyCheck(s, addr, "", netproxy.ExitInfo{}, "timeout", 3)
	if c := s.ProxyChecks[addr]; c.ExitInfo != info || c.LastSuccess != 2 || c.TestedAt != 3 || s.SavedProxies[addr] != "Demo" {
		t.Fatal(c)
	}
	if err := changeOutbound(s, ProxyChange{URL: addr, Remove: true}); err != nil || len(s.ProxyChecks) > 0 {
		t.Fatal("stale diagnostics")
	}
	recordProxyCheck(s, "", "localhost:1", info, "ok", 1)
	recordProxyCheck(s, "", "localhost:2", netproxy.ExitInfo{}, "timeout", 2)
	if s.ProxyChecks[""].IP != "" {
		t.Fatal("mixed system proxy addresses")
	}
}
