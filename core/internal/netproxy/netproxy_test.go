package netproxy

import (
	"encoding/binary"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"testing"
)

func TestResolveChoicePrecedence(t *testing.T) {
	if got := ResolveChoice("socks5://127.0.0.1:1080", "http://127.0.0.1:7890", "direct"); got != "socks5://127.0.0.1:1080" {
		t.Fatalf("account proxy should win, got %q", got)
	}
	if got := ResolveChoice("", "http://127.0.0.1:7890", "direct"); got != "http://127.0.0.1:7890" {
		t.Fatalf("vendor proxy should beat global, got %q", got)
	}
	if got := ResolveChoice("", "", "direct"); got != "direct" {
		t.Fatalf("global fallback failed, got %q", got)
	}
}

func TestForRequestBypassesLoopbackAndSelfLoop(t *testing.T) {
	localReq, _ := http.NewRequest(http.MethodGet, "http://127.0.0.1:11434/api/tags", nil)
	if u, err := ForRequest(localReq, "http://10.0.0.2:7890", 27483); err != nil || u != nil {
		t.Fatalf("loopback destination must bypass proxy, got u=%v err=%v", u, err)
	}

	remoteReq, _ := http.NewRequest(http.MethodPost, "https://api.openai.com/v1/responses", nil)
	if u, err := ForRequest(remoteReq, "http://127.0.0.1:27483", 27483); err != nil || u != nil {
		t.Fatalf("self-loop proxy must be bypassed, got u=%v err=%v", u, err)
	}

	if u, err := ForRequest(remoteReq, "direct", 27483); err != nil || u != nil {
		t.Fatalf("direct choice must bypass proxy, got u=%v err=%v", u, err)
	}

	if u, err := ForRequest(remoteReq, "socks5://127.0.0.1:1080", 27483); err != nil || u == nil || u.String() != "socks5://127.0.0.1:1080" {
		t.Fatalf("explicit socks5 proxy failed, got u=%v err=%v", u, err)
	}
}

func TestHTTPProxyRouting(t *testing.T) {
	var proxied bool
	proxySrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		proxied = true
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`ok-via-proxy`))
	}))
	defer proxySrv.Close()

	client := ClientFor(proxySrv.URL, 27483)
	resp, err := client.Get("http://example.invalid/v1/models")
	if err != nil {
		t.Fatalf("proxied Get error: %v", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if !proxied || string(body) != "ok-via-proxy" {
		t.Fatalf("expected request through proxy, proxied=%v body=%q", proxied, string(body))
	}
}

func TestSOCKS5DialerHandshake(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("hello-socks5"))
	}))
	defer upstream.Close()
	upURL, _ := url.Parse(upstream.URL)

	// Minimal in-process SOCKS5 server forwarding to upstream
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()

	go func() {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		var hdr [3]byte
		_, _ = io.ReadFull(c, hdr[:])
		_, _ = c.Write([]byte{0x05, 0x00})
		var req [4]byte
		_, _ = io.ReadFull(c, req[:])
		var host string
		switch req[3] {
		case 0x01:
			var ip [4]byte
			_, _ = io.ReadFull(c, ip[:])
			host = net.IP(ip[:]).String()
		case 0x03:
			var l [1]byte
			_, _ = io.ReadFull(c, l[:])
			b := make([]byte, l[0])
			_, _ = io.ReadFull(c, b)
			host = string(b)
		}
		var port [2]byte
		_, _ = io.ReadFull(c, port[:])
		p := binary.BigEndian.Uint16(port[:])
		dst, err := net.Dial("tcp", net.JoinHostPort(host, strconv.Itoa(int(p))))
		if err != nil {
			return
		}
		defer dst.Close()
		_, _ = c.Write([]byte{0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0})
		go io.Copy(dst, c)
		_, _ = io.Copy(c, dst)
	}()

	proxyURL, _ := url.Parse("socks5://" + ln.Addr().String())
	conn, err := dialSOCKS5(t.Context(), &net.Dialer{}, proxyURL, upURL.Host)
	if err != nil {
		t.Fatalf("dialSOCKS5 failed: %v", err)
	}
	_ = conn.Close()
}
