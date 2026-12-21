package desktop

import (
	"github.com/clovapi/switcher/internal/config"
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
	if changeOutbound(s, ProxyChange{URL: a, Remove: true}) == nil {
		t.Fatal("deleted global proxy")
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
	if UpdateOutbound(ProxyChange{URL: url, Remove: true}) == nil {
		t.Fatal("removed global")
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
