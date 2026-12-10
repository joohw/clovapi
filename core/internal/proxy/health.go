package proxy

import (
	"sync"
	"sync/atomic"
	"time"

	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/proxyresolve"
)

type BackendHealth struct {
	Key           string    `json:"key"`
	State         string    `json:"state"` // "healthy" | "cooling"
	LastStatus    int       `json:"lastStatus,omitempty"`
	LastError     string    `json:"lastError,omitempty"`
	LatencyMs     int64     `json:"latencyMs,omitempty"`
	UpdatedAt     time.Time `json:"updatedAt,omitempty"`
	CooldownUntil time.Time `json:"cooldownUntil,omitempty"`
}

type routeHealthTracker struct {
	mu      sync.RWMutex
	entries map[string]BackendHealth
	rrSeq   sync.Map // groupID -> *atomic.Uint64
}

func newRouteHealthTracker() *routeHealthTracker {
	return &routeHealthTracker{
		entries: map[string]BackendHealth{},
	}
}

func backendHealthKey(route proxyresolve.ForwardRoute) string {
	return route.ProviderID + "/" + route.ModelID
}

func (h *routeHealthTracker) MarkSuccess(route proxyresolve.ForwardRoute, latency time.Duration) {
	if h == nil {
		return
	}
	key := backendHealthKey(route)
	h.mu.Lock()
	h.entries[key] = BackendHealth{
		Key:       key,
		State:     "healthy",
		LatencyMs: latency.Milliseconds(),
		UpdatedAt: time.Now().UTC(),
	}
	h.mu.Unlock()
}

func (h *routeHealthTracker) MarkFailure(route proxyresolve.ForwardRoute, statusCode int, errMsg string) {
	if h == nil {
		return
	}
	cooldown := 20 * time.Second
	if statusCode == 429 {
		cooldown = 60 * time.Second
	}
	now := time.Now().UTC()
	key := backendHealthKey(route)
	h.mu.Lock()
	h.entries[key] = BackendHealth{
		Key:           key,
		State:         "cooling",
		LastStatus:    statusCode,
		LastError:     errMsg,
		UpdatedAt:     now,
		CooldownUntil: now.Add(cooldown),
	}
	h.mu.Unlock()
}

func (h *routeHealthTracker) isCooling(route proxyresolve.ForwardRoute, now time.Time) bool {
	if h == nil {
		return false
	}
	key := backendHealthKey(route)
	h.mu.RLock()
	entry, ok := h.entries[key]
	h.mu.RUnlock()
	return ok && entry.State == "cooling" && now.Before(entry.CooldownUntil)
}

func (h *routeHealthTracker) OrderRoutes(routes []proxyresolve.ForwardRoute) []proxyresolve.ForwardRoute {
	if len(routes) <= 1 {
		return routes
	}
	now := time.Now().UTC()

	var ordered []proxyresolve.ForwardRoute
	groupID := routes[0].GroupID
	strategy := routes[0].GroupStrategy
	if groupID != "" && strategy == profile.RoutingStrategyRoundRobin {
		val, _ := h.rrSeq.LoadOrStore(groupID, &atomic.Uint64{})
		seq := val.(*atomic.Uint64).Add(1) - 1
		start := int(seq % uint64(len(routes)))
		ordered = make([]proxyresolve.ForwardRoute, 0, len(routes))
		ordered = append(ordered, routes[start:]...)
		ordered = append(ordered, routes[:start]...)
	} else {
		ordered = append([]proxyresolve.ForwardRoute(nil), routes...)
	}

	healthy := make([]proxyresolve.ForwardRoute, 0, len(ordered))
	cooling := make([]proxyresolve.ForwardRoute, 0)
	for _, r := range ordered {
		if h.isCooling(r, now) {
			cooling = append(cooling, r)
		} else {
			healthy = append(healthy, r)
		}
	}
	return append(healthy, cooling...)
}

func (h *routeHealthTracker) Snapshot() []BackendHealth {
	if h == nil {
		return nil
	}
	now := time.Now().UTC()
	h.mu.RLock()
	out := make([]BackendHealth, 0, len(h.entries))
	for _, entry := range h.entries {
		if entry.State == "cooling" && !now.Before(entry.CooldownUntil) {
			entry.State = "healthy"
			entry.CooldownUntil = time.Time{}
		}
		out = append(out, entry)
	}
	h.mu.RUnlock()
	return out
}
