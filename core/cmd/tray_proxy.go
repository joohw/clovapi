package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
	coreproxy "github.com/clovapi/switcher/internal/proxy"
	"github.com/clovapi/switcher/internal/tray"
)

// All listener transitions run under browserProxy.mu. Coalesce notifications so
// the native event loop can always read the latest state, including after a rebind.
func (p *browserProxy) notifyTray() {
	select {
	case p.changes <- struct{}{}:
	default:
	}
}

func (p *browserProxy) localSnapshot() tray.ProxySnapshot {
	p.mu.Lock()
	defer p.mu.Unlock()
	return tray.ProxySnapshot{
		Running: p.server != nil,
		Address: net.JoinHostPort(proxyHealthClientHost(p.active.Host), strconv.Itoa(p.active.Port)),
	}
}

func detachedProxyAt(cfg profile.ProxyConfig) bool {
	rec, err := readProxyPIDFile()
	if err != nil || rec.Port != cfg.Port || rec.Host != cfg.Host || rec.PID == os.Getpid() {
		return false
	}
	owner, err := findListenPID(cfg.Port)
	return err == nil && owner == rec.PID
}

func (p *browserProxy) startLocal(cfg profile.ProxyConfig) error {
	if p.server != nil {
		if cfg.Host == p.active.Host && cfg.Port == p.active.Port {
			return nil
		}
		if err := p.stopLocal(); err != nil {
			return err
		}
	}
	server := coreproxy.NewServer(cfg)
	addr := net.JoinHostPort(server.Config.Host, strconv.Itoa(server.Config.Port))
	listener, err := net.Listen("tcp", addr)
	if err != nil && detachedProxyAt(cfg) {
		// Older desktop builds may have left a detached clovapi daemon running.
		// Only request a graceful handoff from a verified local proxy.
		if healthy, _ := probeProxyHealth(cfg); healthy && shutdownProxyViaHTTP(cfg) {
			if err := waitProxyDown(cfg, 5*time.Second); err != nil {
				return err
			}
			listener, err = net.Listen("tcp", addr)
		}
	}
	if err != nil {
		return err
	}
	if err := writeProxyPIDFile(os.Getpid(), cfg); err != nil {
		listener.Close()
		return err
	}
	removeLegacyCallLogs()
	p.active, p.server = cfg, server
	server.Usage.Start()
	go func() {
		err := server.Server.Serve(listener)
		p.mu.Lock()
		defer p.mu.Unlock()
		if p.server != server {
			return
		}
		if !errors.Is(err, http.ErrServerClosed) {
			fmt.Fprintf(os.Stderr, "Proxy listener stopped: %v\n", err)
		}
		_ = p.stopLocal()
	}()
	p.notifyTray()
	return nil
}

func (p *browserProxy) stopLocal() error {
	server := p.server
	if server == nil {
		return nil
	}
	p.server = nil
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	err := server.Shutdown(ctx)
	if err != nil {
		_ = server.Server.Close()
	}
	removeProxyPIDFileIfPID(os.Getpid())
	p.notifyTray()
	return err
}

func (p *browserProxy) closeLocal() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.closed = true
	if err := p.stopLocal(); err != nil {
		fmt.Fprintf(os.Stderr, "Proxy shutdown: %v\n", err)
	}
}

// The tray management listener outlives a paused proxy. Keep its address
// separate from proxy.pid so CLI and OAuth restarts can reuse it.
func registerTray(port int) (func(), error) {
	dir, err := config.Dir()
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "tray.pid")
	record := fmt.Sprintf("%d %d", os.Getpid(), port)
	if err := os.WriteFile(path, []byte(record), 0600); err != nil {
		return nil, err
	}
	return func() {
		if data, err := os.ReadFile(path); err == nil && string(data) == record {
			_ = os.Remove(path)
		}
	}, nil
}

func startViaTray(cfg profile.ProxyConfig) (bool, error) {
	dir, err := config.Dir()
	if err != nil {
		return false, err
	}
	data, err := os.ReadFile(filepath.Join(dir, "tray.pid"))
	if err != nil {
		return false, nil
	}
	var pid, port int
	if _, err := fmt.Sscan(string(data), &pid, &port); err != nil || pid <= 0 || pid == os.Getpid() || port < 1 || port > 65535 {
		return false, nil
	}
	// Never send an admin command to a different process reusing a stale port.
	if owner, err := findListenPID(port); err != nil || owner != pid {
		return false, nil
	}
	// Explicit CLI overrides for a different listener remain independent.
	saved, err := resolveProxyConfig("", 0)
	if err != nil || saved.Host != cfg.Host || saved.Port != cfg.Port {
		return false, err
	}
	endpoint := fmt.Sprintf("http://127.0.0.1:%d/api/admin/proxy/start", port)
	req, err := http.NewRequest(http.MethodPost, endpoint, strings.NewReader("{}"))
	if err != nil {
		return true, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Clovapi-Admin", "1")
	client := http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return true, err
	}
	defer resp.Body.Close()
	var result proxyStatusJSON
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return true, err
	}
	if !result.OK || !result.Running {
		return true, fmt.Errorf("tray proxy startup failed: %s", result.Error)
	}
	return true, nil
}
