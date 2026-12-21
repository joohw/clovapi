package proxy

import (
	"net"
	"net/http"
	"strconv"
	"sync"
	"time"
)

// Only aggregate counts leave the gateway. Closing changed wakes every open map.
type routeActivity struct {
	mu              sync.Mutex
	direct, proxied int
	changed         chan struct{}
}

func (a *routeActivity) begin(proxied bool) func() {
	adjust := func(delta int) {
		a.mu.Lock()
		defer a.mu.Unlock()
		if proxied {
			a.proxied += delta
		} else {
			a.direct += delta
		}
		if a.changed != nil {
			close(a.changed)
			a.changed = nil
		}
	}
	adjust(1)
	return sync.OnceFunc(func() { adjust(-1) })
}

func (a *routeActivity) snapshot() (int, int, <-chan struct{}) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.changed == nil {
		a.changed = make(chan struct{})
	}
	return a.direct, a.proxied, a.changed
}

func (s *Server) handleActivity(w http.ResponseWriter, r *http.Request) {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	if r.Method != http.MethodGet || !net.ParseIP(host).IsLoopback() {
		http.NotFound(w, r)
		return
	}
	d, p, changed := s.activity.snapshot()
	q := r.URL.Query()
	if q.Get("direct") == strconv.Itoa(d) && q.Get("proxied") == strconv.Itoa(p) {
		select {
		case <-r.Context().Done():
			return
		case <-changed:
		case <-time.After(3 * time.Second):
		}
		d, p, _ = s.activity.snapshot()
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]any{"ok": true, "direct": d, "proxied": p})
}
