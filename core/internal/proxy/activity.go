package proxy

import (
	"context"
	"net"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/clovapi/switcher/internal/netproxy"
)

// Only aggregate counts leave the gateway. Closing changed wakes every open map.
type routeActivity struct {
	mu                                                                  sync.Mutex
	direct, proxied, agent, agentInbound, proxiedInbound, directInbound int
	changed                                                             chan struct{}
}

type agentIngressKey struct{}

// Only the dedicated gateway entry point marks agent traffic. The marker
// stays in the request context and is never sent to an upstream.
func agentIngress(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), agentIngressKey{}, true)))
	})
}

func (a *routeActivity) observe(req *http.Request) (*http.Request, func(), func()) {
	agent, _ := req.Context().Value(agentIngressKey{}).(bool)
	var response, finish func()
	log := requestLog(req.Context())
	req = netproxy.ObserveRoute(req, func(endpoint string) {
		proxied := endpoint != ""
		if log != nil {
			log.path = "direct"
			if proxied {
				log.path = "proxy=" + endpoint
			}
		}
		if finish != nil {
			finish()
		}
		response, finish = a.begin(proxied, agent)
	})
	return req, func() {
			if response != nil {
				response()
			}
		}, func() {
			if finish != nil {
				finish()
			}
		}
}

func (a *routeActivity) signalLocked() {
	if a.changed != nil {
		close(a.changed)
		a.changed = nil
	}
}

// A request changes direction once upstream headers arrive.
// Keep it in the total until the response body (including SSE) finishes.
func (a *routeActivity) begin(proxied, agent bool) (response, finish func()) {
	a.mu.Lock()
	if agent {
		a.agent++
	}
	if proxied {
		a.proxied++
	} else {
		a.direct++
	}
	a.signalLocked()
	a.mu.Unlock()
	inbound, done := false, false
	return func() {
			a.mu.Lock()
			defer a.mu.Unlock()
			if inbound || done {
				return
			}
			inbound = true
			if agent {
				a.agentInbound++
			}
			if proxied {
				a.proxiedInbound++
			} else {
				a.directInbound++
			}
			a.signalLocked()
		}, func() {
			a.mu.Lock()
			defer a.mu.Unlock()
			if done {
				return
			}
			done = true
			if agent {
				a.agent--
			}
			if inbound {
				if agent {
					a.agentInbound--
				}
				if proxied {
					a.proxiedInbound--
				} else {
					a.directInbound--
				}
			}
			if proxied {
				a.proxied--
			} else {
				a.direct--
			}
			a.signalLocked()
		}
}

func (a *routeActivity) snapshot() (int, int, int, int, int, int, <-chan struct{}) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.changed == nil {
		a.changed = make(chan struct{})
	}
	return a.direct, a.proxied, a.agent, a.proxiedInbound, a.directInbound, a.agentInbound, a.changed
}

func (s *Server) handleActivity(w http.ResponseWriter, r *http.Request) {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	if r.Method != http.MethodGet || !net.ParseIP(host).IsLoopback() {
		http.NotFound(w, r)
		return
	}
	d, p, agent, inbound, directInbound, agentInbound, changed := s.activity.snapshot()
	q := r.URL.Query()
	if q.Get("direct") == strconv.Itoa(d) && q.Get("proxied") == strconv.Itoa(p) &&
		(!q.Has("agentInbound") || q.Get("agentInbound") == strconv.Itoa(agentInbound)) &&
		(!q.Has("agent") || q.Get("agent") == strconv.Itoa(agent)) &&
		(!q.Has("proxiedInbound") || q.Get("proxiedInbound") == strconv.Itoa(inbound)) &&
		(!q.Has("directInbound") || q.Get("directInbound") == strconv.Itoa(directInbound)) {
		select {
		case <-r.Context().Done():
			return
		case <-changed:
		case <-time.After(3 * time.Second):
		}
		d, p, agent, inbound, directInbound, agentInbound, _ = s.activity.snapshot()
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]any{"ok": true, "direct": d, "proxied": p, "agent": agent, "agentInbound": agentInbound, "proxiedInbound": inbound, "directInbound": directInbound})
}
