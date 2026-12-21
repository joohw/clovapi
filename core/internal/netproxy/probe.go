package netproxy

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"
)

const probeTarget = "https://www.cloudflare.com/cdn-cgi/trace"

// Probe opens a fresh connection through this proxy only. An absent system
// proxy must never turn the diagnostic into a direct or environment request.
func Probe(ctx context.Context, choice string, port int) (ExitInfo, string) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, probeTarget, nil)
	if err != nil {
		return ExitInfo{}, "Invalid test request"
	}
	var u *url.URL
	if choice == "" {
		u = systemProxyForURL(req.URL)
	} else {
		u, _, err = ParseChoice(choice)
	}
	if err != nil || u == nil || isSelfLoopProxy(u, port) {
		return ExitInfo{}, "Proxy unavailable or points to the local gateway"
	}

	transport := &http.Transport{Proxy: http.ProxyURL(u), DisableKeepAlives: true}
	defer transport.CloseIdleConnections()
	client := http.Client{Transport: transport, Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	start := time.Now()
	resp, err := client.Do(req)
	if err != nil {
		// Raw transport errors and CONNECT responses can contain credentials.
		var dns *net.DNSError
		var cert *tls.CertificateVerificationError
		var network net.Error
		switch {
		case errors.As(err, &network) && network.Timeout():
			return ExitInfo{}, "Connection timed out"
		case errors.As(err, &dns):
			return ExitInfo{}, "Proxy DNS lookup failed"
		case errors.As(err, &cert):
			return ExitInfo{}, "TLS certificate verification failed"
		case strings.Contains(strings.ToLower(err.Error()), "auth"):
			return ExitInfo{}, "Proxy authentication failed"
		default:
			return ExitInfo{}, "Proxy connection or HTTPS tunnel failed"
		}
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return ExitInfo{}, fmt.Sprintf("Cloudflare HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8193))
	if err != nil || len(body) > 8192 {
		return ExitInfo{}, "Invalid trace response"
	}
	info, ok := parseTrace(string(body))
	if !ok {
		return ExitInfo{}, "Missing or invalid exit IP or region"
	}
	info.LatencyMS = time.Since(start).Milliseconds()
	return info, fmt.Sprintf("Cloudflare · HTTP %d · %s · %d ms", resp.StatusCode, info.Country, info.LatencyMS)
}

type ExitInfo struct {
	IP        string `json:"ip,omitempty"`
	Country   string `json:"country,omitempty"`
	LatencyMS int64  `json:"latencyMs"`
}

func parseTrace(body string) (ExitInfo, bool) {
	var info ExitInfo
	for _, line := range strings.Split(body, "\n") {
		key, value, _ := strings.Cut(strings.TrimSpace(line), "=")
		switch key {
		case "ip":
			ip, err := netip.ParseAddr(value)
			if err != nil || ip.Zone() != "" {
				return ExitInfo{}, false
			}
			info.IP = ip.String()
		case "loc":
			if len(value) != 2 || value[0] < 'A' || value[0] > 'Z' || value[1] < 'A' || value[1] > 'Z' {
				return ExitInfo{}, false
			}
			info.Country = value
		}
	}
	return info, info.IP != "" && info.Country != ""
}
