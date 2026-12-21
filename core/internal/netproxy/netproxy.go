package netproxy

import (
	"context"
	"crypto/tls"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ResolveChoice prefers the account, then its provider. Empty follows the system.
func ResolveChoice(accountProxy, vendorProxy string) string {
	if account := strings.TrimSpace(accountProxy); account != "" {
		return account
	}
	return strings.TrimSpace(vendorProxy)
}

// ParseChoice parses an explicit proxy URL or returns nil for direct/empty.
func ParseChoice(choice string) (*url.URL, bool, error) {
	trimmed := strings.TrimSpace(choice)
	if trimmed == "" {
		return nil, false, nil
	}
	switch strings.ToLower(trimmed) {
	case "direct", "none", "off":
		return nil, true, nil
	}
	if !strings.Contains(trimmed, "://") {
		trimmed = "http://" + trimmed
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return nil, false, fmt.Errorf("invalid proxy URL %q: %w", choice, err)
	}
	scheme := strings.ToLower(strings.TrimSpace(u.Scheme))
	switch scheme {
	case "http", "https", "socks5", "socks5h":
	default:
		return nil, false, fmt.Errorf("unsupported proxy scheme %q", u.Scheme)
	}
	if strings.TrimSpace(u.Hostname()) == "" {
		return nil, false, fmt.Errorf("proxy host is required in %q", choice)
	}
	return u, false, nil
}

// SystemProxyAddress reports the OS proxy independently of environment and
// application overrides. Never expose credentials or URL paths to the UI.
func SystemProxyAddress() *string {
	if runtime.GOOS != "windows" && runtime.GOOS != "darwin" {
		return nil
	}
	address := ""
	if u := systemProxyForURL(&url.URL{Scheme: "https", Host: "example.com"}); u != nil {
		address = u.Host
	}
	return &address
}

// ForRequest resolves the proxy URL for an outbound HTTP request given an
// explicit choice ("", "direct", or proxy URL) and the local gateway port to
// avoid self-loops.
func ForRequest(req *http.Request, choice string, selfProxyPort int) (*url.URL, error) {
	if req == nil || req.URL == nil {
		return nil, nil
	}
	if isLoopbackHost(req.URL.Hostname()) {
		return nil, nil
	}
	explicit, direct, err := ParseChoice(choice)
	if err != nil {
		return nil, err
	}
	if direct {
		return nil, nil
	}
	if explicit != nil {
		if isSelfLoopProxy(explicit, selfProxyPort) {
			return nil, nil
		}
		return explicit, nil
	}
	// Prefer the system proxy, then the environment.
	if sysURL := systemProxyForURL(req.URL); sysURL != nil {
		if !isSelfLoopProxy(sysURL, selfProxyPort) {
			return sysURL, nil
		}
	}
	if envURL, err := http.ProxyFromEnvironment(req); err == nil && envURL != nil {
		if !isSelfLoopProxy(envURL, selfProxyPort) {
			return envURL, nil
		}
	}
	return nil, nil
}

func isSelfLoopProxy(proxyURL *url.URL, selfProxyPort int) bool {
	if proxyURL == nil || selfProxyPort <= 0 {
		return false
	}
	if !isLoopbackHost(proxyURL.Hostname()) {
		return false
	}
	port, err := strconv.Atoi(proxyURL.Port())
	return err == nil && port == selfProxyPort
}

func isLoopbackHost(host string) bool {
	h := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(host)), ".")
	if h == "" {
		return false
	}
	if h == "localhost" || strings.HasSuffix(h, ".localhost") {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && (ip.IsLoopback() || ip.IsUnspecified())
}

var (
	poolMu     sync.Mutex
	clientPool = map[string]*http.Client{}
)

// ClientFor returns a pooled *http.Client configured with the given outbound
// proxy choice ("" = auto, "direct", http://, https://, socks5://, socks5h://).
func ClientFor(choice string, selfProxyPort int) *http.Client {
	key := fmt.Sprintf("%s|%d", strings.TrimSpace(choice), selfProxyPort)
	poolMu.Lock()
	if c, ok := clientPool[key]; ok {
		poolMu.Unlock()
		return c
	}
	poolMu.Unlock()

	client := buildClient(choice, selfProxyPort)
	poolMu.Lock()
	if existing, ok := clientPool[key]; ok {
		poolMu.Unlock()
		return existing
	}
	clientPool[key] = client
	poolMu.Unlock()
	return client
}

type routeObserverKey struct{}

// ObserveRoute reports the actual credential-free proxy endpoint, or empty for direct.
func ObserveRoute(req *http.Request, observer func(endpoint string)) *http.Request {
	return req.WithContext(context.WithValue(req.Context(), routeObserverKey{}, observer))
}

// HTTP/2 can reuse a connection without calling Transport.Proxy. Resolve
// once per round trip, before that fast path, and share the decision with Proxy.
type routeTransport struct {
	*http.Transport
	choice string
	port   int
}

type selectedRoute struct{ proxy *url.URL }

func (t *routeTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	proxy, err := ForRequest(req, t.choice, t.port)
	if err != nil {
		return nil, err
	}
	if observe, ok := req.Context().Value(routeObserverKey{}).(func(string)); ok {
		endpoint := ""
		if proxy != nil {
			endpoint = proxy.Scheme + "://" + proxy.Host
		}
		observe(endpoint)
	}
	ctx := context.WithValue(req.Context(), selectedRoute{}, selectedRoute{proxy})
	return t.Transport.RoundTrip(req.WithContext(ctx))
}

func buildClient(choice string, selfProxyPort int) *http.Client {
	dialer := &net.Dialer{
		Timeout:   30 * time.Second,
		KeepAlive: 30 * time.Second,
	}
	t := &http.Transport{
		Proxy: func(req *http.Request) (*url.URL, error) {
			route, ok := req.Context().Value(selectedRoute{}).(selectedRoute)
			if !ok {
				return nil, errors.New("missing outbound route")
			}
			u := route.proxy
			if u == nil {
				return nil, nil
			}
			// SOCKS5 is handled via DialContext below.
			if strings.HasPrefix(strings.ToLower(u.Scheme), "socks5") {
				return nil, nil
			}
			return u, nil
		},
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			u := resolveDialProxy(addr, choice, selfProxyPort)
			if u != nil && strings.HasPrefix(strings.ToLower(u.Scheme), "socks5") {
				return dialSOCKS5(ctx, dialer, u, addr)
			}
			return dialer.DialContext(ctx, network, addr)
		},
		ForceAttemptHTTP2:     true,
		DisableCompression:    true,
		ResponseHeaderTimeout: 10 * time.Minute,
		TLSClientConfig:       &tls.Config{MinVersion: tls.VersionTLS12},
	}
	return &http.Client{Transport: &routeTransport{Transport: t, choice: choice, port: selfProxyPort}}
}

func resolveDialProxy(targetAddr, choice string, selfProxyPort int) *url.URL {
	host, _, err := net.SplitHostPort(targetAddr)
	if err != nil {
		host = targetAddr
	}
	if isLoopbackHost(host) {
		return nil
	}
	req := &http.Request{URL: &url.URL{Scheme: "https", Host: targetAddr}}
	u, _ := ForRequest(req, choice, selfProxyPort)
	return u
}

// dialSOCKS5 implements a minimal zero-dependency RFC 1928 / RFC 1929 SOCKS5 client.
func dialSOCKS5(ctx context.Context, dialer *net.Dialer, proxyURL *url.URL, targetAddr string) (net.Conn, error) {
	proxyAddr := proxyURL.Host
	if proxyURL.Port() == "" {
		proxyAddr = net.JoinHostPort(proxyURL.Hostname(), "1080")
	}
	conn, err := dialer.DialContext(ctx, "tcp", proxyAddr)
	if err != nil {
		return nil, fmt.Errorf("socks5 dial %s: %w", proxyAddr, err)
	}
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	} else {
		_ = conn.SetDeadline(time.Now().Add(30 * time.Second))
	}
	defer func() {
		if conn != nil {
			_ = conn.SetDeadline(time.Time{})
		}
	}()

	var user, pass string
	hasAuth := false
	if proxyURL.User != nil {
		user = proxyURL.User.Username()
		pass, _ = proxyURL.User.Password()
		hasAuth = true
	}

	methods := []byte{0x00}
	if hasAuth {
		methods = []byte{0x00, 0x02}
	}
	greeting := append([]byte{0x05, byte(len(methods))}, methods...)
	if _, err := conn.Write(greeting); err != nil {
		_ = conn.Close()
		conn = nil
		return nil, err
	}
	var choice [2]byte
	if _, err := io.ReadFull(conn, choice[:]); err != nil {
		_ = conn.Close()
		conn = nil
		return nil, err
	}
	if choice[0] != 0x05 || choice[1] == 0xFF {
		_ = conn.Close()
		conn = nil
		return nil, errors.New("socks5: no acceptable auth method")
	}
	if choice[1] == 0x02 {
		if !hasAuth || len(user) > 255 || len(pass) > 255 {
			_ = conn.Close()
			conn = nil
			return nil, errors.New("socks5: username/password required")
		}
		authReq := make([]byte, 0, 3+len(user)+len(pass))
		authReq = append(authReq, 0x01, byte(len(user)))
		authReq = append(authReq, user...)
		authReq = append(authReq, byte(len(pass)))
		authReq = append(authReq, pass...)
		if _, err := conn.Write(authReq); err != nil {
			_ = conn.Close()
			conn = nil
			return nil, err
		}
		var authResp [2]byte
		if _, err := io.ReadFull(conn, authResp[:]); err != nil {
			_ = conn.Close()
			conn = nil
			return nil, err
		}
		if authResp[1] != 0x00 {
			_ = conn.Close()
			conn = nil
			return nil, errors.New("socks5: authentication failed")
		}
	}

	host, portStr, err := net.SplitHostPort(targetAddr)
	if err != nil {
		_ = conn.Close()
		conn = nil
		return nil, err
	}
	portNum, err := strconv.Atoi(portStr)
	if err != nil || portNum < 1 || portNum > 65535 {
		_ = conn.Close()
		conn = nil
		return nil, fmt.Errorf("socks5: invalid target port %q", portStr)
	}

	req := make([]byte, 0, 7+len(host))
	req = append(req, 0x05, 0x01, 0x00) // CONNECT
	if ip := net.ParseIP(host); ip != nil {
		if ip4 := ip.To4(); ip4 != nil {
			req = append(req, 0x01)
			req = append(req, ip4...)
		} else {
			req = append(req, 0x04)
			req = append(req, ip.To16()...)
		}
	} else {
		if len(host) > 255 {
			_ = conn.Close()
			conn = nil
			return nil, errors.New("socks5: hostname too long")
		}
		req = append(req, 0x03, byte(len(host)))
		req = append(req, host...)
	}
	var portBuf [2]byte
	binary.BigEndian.PutUint16(portBuf[:], uint16(portNum))
	req = append(req, portBuf[:]...)
	if _, err := conn.Write(req); err != nil {
		_ = conn.Close()
		conn = nil
		return nil, err
	}

	var hdr [4]byte
	if _, err := io.ReadFull(conn, hdr[:]); err != nil {
		_ = conn.Close()
		conn = nil
		return nil, err
	}
	if hdr[0] != 0x05 || hdr[1] != 0x00 {
		_ = conn.Close()
		conn = nil
		return nil, fmt.Errorf("socks5: connect rejected (code %d)", hdr[1])
	}
	var skipLen int
	switch hdr[3] {
	case 0x01:
		skipLen = 4 + 2
	case 0x03:
		var ln [1]byte
		if _, err := io.ReadFull(conn, ln[:]); err != nil {
			_ = conn.Close()
			conn = nil
			return nil, err
		}
		skipLen = int(ln[0]) + 2
	case 0x04:
		skipLen = 16 + 2
	default:
		_ = conn.Close()
		conn = nil
		return nil, fmt.Errorf("socks5: unknown address type %d", hdr[3])
	}
	if _, err := io.ReadFull(conn, make([]byte, skipLen)); err != nil {
		_ = conn.Close()
		conn = nil
		return nil, err
	}
	return conn, nil
}

// LookupEnvString is a small helper for tests / proxy checks.
var osGetenv = os.Getenv
