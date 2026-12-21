package profile

import (
	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/syslog"
	"strings"
	"testing"
)

func TestProxyChangesAreRedactedAndPersisted(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	const addr = "http://user:secret@127.0.0.1:7788"
	s := &Store{Proxy: defaultProxyConfig(), SavedProxies: map[string]string{addr: "Sample"}}
	if err := Save(s); err != nil {
		t.Fatal(err)
	}
	s.Proxy.OutboundDisabled = true
	s.Proxy.OutboundProxy = addr
	s.List = []Profile{{Kind: "api", Name: "Example", Accounts: []APIAccount{{ID: "private", OutboundProxy: addr}}}}
	if err := Save(s); err != nil {
		t.Fatal(err)
	}
	if err := Save(s); err != nil {
		t.Fatal(err)
	}
	entries, err := syslog.ListCategory(10, "config")
	if err != nil || len(entries) != 2 {
		t.Fatal(entries, err)
	}
	line := entries[0].Message
	for _, want := range []string{"出站代理已关闭", "默认代理", "127.0.0.1:7788", "代理绑定"} {
		if !strings.Contains(line, want) {
			t.Fatal(line)
		}
	}
	for _, e := range entries {
		for _, secret := range []string{"user", "secret", "private"} {
			if strings.Contains(e.Message, secret) {
				t.Fatal(e)
			}
		}
	}
}
