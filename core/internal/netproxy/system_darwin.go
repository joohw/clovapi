//go:build darwin

package netproxy

import (
	"net/url"
	"os/exec"
	"strings"
	"sync"
	"time"
)

var (
	macProxyMu      sync.Mutex
	macProxyCached  *url.URL
	macProxyChecked time.Time
)

const macProxyCacheTTL = 10 * time.Second

func systemProxyForURL(target *url.URL) *url.URL {
	if target == nil {
		return nil
	}
	macProxyMu.Lock()
	if time.Since(macProxyChecked) < macProxyCacheTTL {
		cached := macProxyCached
		macProxyMu.Unlock()
		return cached
	}
	macProxyMu.Unlock()

	found := readDarwinSystemProxy()
	macProxyMu.Lock()
	macProxyCached = found
	macProxyChecked = time.Now()
	macProxyMu.Unlock()
	return found
}

func readDarwinSystemProxy() *url.URL {
	out, err := exec.Command("scutil", "--proxy").Output()
	if err != nil {
		return nil
	}
	vals := map[string]string{}
	for _, line := range strings.Split(string(out), "\n") {
		k, v, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		vals[strings.TrimSpace(k)] = strings.TrimSpace(v)
	}
	if vals["HTTPSEnable"] == "1" && vals["HTTPSProxy"] != "" && vals["HTTPSPort"] != "" {
		if u, _, err := ParseChoice("http://" + vals["HTTPSProxy"] + ":" + vals["HTTPSPort"]); err == nil {
			return u
		}
	}
	if vals["HTTPEnable"] == "1" && vals["HTTPProxy"] != "" && vals["HTTPPort"] != "" {
		if u, _, err := ParseChoice("http://" + vals["HTTPProxy"] + ":" + vals["HTTPPort"]); err == nil {
			return u
		}
	}
	if vals["SOCKSEnable"] == "1" && vals["SOCKSProxy"] != "" && vals["SOCKSPort"] != "" {
		if u, _, err := ParseChoice("socks5://" + vals["SOCKSProxy"] + ":" + vals["SOCKSPort"]); err == nil {
			return u
		}
	}
	return nil
}
