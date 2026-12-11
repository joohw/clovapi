//go:build windows

package netproxy

import (
	"net/url"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/windows/registry"
)

var (
	winProxyMu      sync.Mutex
	winProxyCached  *url.URL
	winProxyChecked time.Time
)

const winProxyCacheTTL = 10 * time.Second

func systemProxyForURL(target *url.URL) *url.URL {
	if target == nil {
		return nil
	}
	winProxyMu.Lock()
	if time.Since(winProxyChecked) < winProxyCacheTTL {
		cached := winProxyCached
		winProxyMu.Unlock()
		return cached
	}
	winProxyMu.Unlock()

	found := readWindowsSystemProxy(target.Scheme)
	winProxyMu.Lock()
	winProxyCached = found
	winProxyChecked = time.Now()
	winProxyMu.Unlock()
	return found
}

func readWindowsSystemProxy(scheme string) *url.URL {
	k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Internet Settings`, registry.QUERY_VALUE)
	if err != nil {
		return nil
	}
	defer k.Close()

	enabled, _, err := k.GetIntegerValue("ProxyEnable")
	if err != nil || enabled == 0 {
		return nil
	}
	server, _, err := k.GetStringValue("ProxyServer")
	if err != nil {
		return nil
	}
	return parseWindowsProxyServer(server, scheme)
}

func parseWindowsProxyServer(raw, scheme string) *url.URL {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	// Handle both single "127.0.0.1:7890" and scheme-keyed "http=127.0.0.1:7890;https=127.0.0.1:7890;socks=127.0.0.1:7891"
	if !strings.Contains(raw, "=") {
		u, _, err := ParseChoice(raw)
		if err == nil {
			return u
		}
		return nil
	}
	perScheme := map[string]string{}
	for _, part := range strings.Split(raw, ";") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		perScheme[strings.ToLower(strings.TrimSpace(k))] = strings.TrimSpace(v)
	}
	want := strings.ToLower(strings.TrimSpace(scheme))
	candidates := []string{want, "https", "http", "socks"}
	for _, key := range candidates {
		val := perScheme[key]
		if val == "" {
			continue
		}
		if key == "socks" && !strings.Contains(val, "://") {
			val = "socks5://" + val
		}
		if u, _, err := ParseChoice(val); err == nil && u != nil {
			return u
		}
	}
	return nil
}
