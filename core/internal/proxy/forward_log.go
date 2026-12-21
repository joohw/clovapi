package proxy

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/proxyresolve"
	"github.com/clovapi/switcher/internal/syslog"
)

type forwardKey struct{}
type forwardLog struct {
	http.ResponseWriter
	started  time.Time
	status   int
	stage    string
	resolved string
	streamed bool
	attempts []string
	path     string
	upstream int
}

func (f *forwardLog) Unwrap() http.ResponseWriter { return f.ResponseWriter }
func (f *forwardLog) Flush()                      { _ = http.NewResponseController(f.ResponseWriter).Flush() }
func (f *forwardLog) WriteHeader(status int) {
	if f.status == 0 && status >= 200 {
		f.status = status
	}
	f.ResponseWriter.WriteHeader(status)
}
func (f *forwardLog) Write(data []byte) (int, error) {
	if f.status == 0 {
		f.status = http.StatusOK
	}
	n, err := f.ResponseWriter.Write(data)
	if err != nil {
		f.stage = "downstream_write_error"
	}
	return n, err
}

func requestLog(ctx context.Context) *forwardLog {
	f, _ := ctx.Value(forwardKey{}).(*forwardLog)
	return f
}

func (f *forwardLog) attempt(route proxyresolve.ForwardRoute) {
	f.stage = "prepare"
	f.path = "unresolved"
	f.upstream = 0
	target := syslog.SafeID(route.ProviderID) + "/" + syslog.SafeID(route.ModelID)
	if route.EffectiveModel != "" && route.EffectiveModel != route.ModelID {
		target += "→" + syslog.SafeID(route.EffectiveModel)
	}
	f.attempts = append(f.attempts, fmt.Sprintf("%s %s→%s", target, syslog.SafeID(string(route.IngressStyle)), syslog.SafeID(string(route.EgressStyle))))
}
func (f *forwardLog) endAttempt() {
	if len(f.attempts) == 0 {
		return
	}
	i := len(f.attempts) - 1
	f.attempts[i] += " " + f.path
	if f.upstream != 0 {
		f.attempts[i] += fmt.Sprintf(" HTTP %d", f.upstream)
	}
	if f.stage != "response" {
		f.attempts[i] += " " + f.stage
	}
}
func (f *forwardLog) record(r *http.Request) {
	f.endAttempt()
	source := "api"
	if agent, _ := r.Context().Value(agentIngressKey{}).(bool); agent {
		source = "agent"
	}
	if r.Context().Err() != nil && (f.status == 0 || f.stage != "response") {
		f.stage = "client_canceled"
		if f.status == 0 {
			f.status = 499
		}
	}
	if f.status == 0 {
		f.status = 500
	}
	if f.stage == "response" {
		if f.status >= 400 {
			f.stage = "http_error"
		} else {
			f.stage = "ok"
		}
	}
	routes := strings.Join(f.attempts, " → ")
	if len(f.attempts) == 0 {
		routes = f.resolved
	}
	syslog.Writef("forward", "%s %s → HTTP %d · %d ms · %s · stream=%t · attempts=%d · %s", source, syslog.SafeID(r.Method), f.status, time.Since(f.started).Milliseconds(), f.stage, f.streamed, len(f.attempts), routes)
}
