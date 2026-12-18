package main

import (
	"net"
	"net/http"
	"os"
	"testing"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/desktop"
	"github.com/clovapi/switcher/internal/profile"
)

func TestBrowserRebindPreservesOldAddressUntilRestart(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	controller := &browserProxy{active: profile.ProxyConfig{Host: "127.0.0.1", Port: 37483}}
	result, err := controller.Save(desktop.UIProxyConfig{Enabled: true, Host: "127.0.0.1", Port: 37485})
	if err != nil {
		t.Fatal(err)
	}
	if !result.(desktop.ProxyConfigResult).OK {
		t.Fatal(result)
	}
	if controller.active.Port != 37483 {
		t.Fatal("lost old listener address before stop")
	}
	saved := desktop.LoadProxyConfig()
	if saved.Proxy.Port != 37485 {
		t.Fatal("new proxy address not saved")
	}
	if _, err := controller.Save(desktop.UIProxyConfig{Host: "127.0.0.1", Port: 70000}); err == nil {
		t.Fatal("invalid port accepted")
	}
	if desktop.LoadProxyConfig().Proxy.Port != 37485 {
		t.Fatal("invalid configuration overwrote previous configuration")
	}
}

func TestServeDoesNotAutostartBeforeBindingManagement(t *testing.T) {
	if !shouldSkipAutoProxy(cmdServe()) {
		t.Fatal("serve must control its own startup order")
	}
}

func TestDesktopTrayOwnsProxyAcrossRestarts(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	defer config.SetDirOverride("")
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	cfg := profile.ProxyConfig{Host: "127.0.0.1", Port: listener.Addr().(*net.TCPAddr).Port}
	controller := &browserProxy{active: cfg, changes: make(chan struct{}, 1)}
	defer controller.closeLocal()
	if _, err := controller.Start(cfg.Port, cfg.Host); err == nil {
		t.Fatal("took over an occupied listener")
	}
	listener.Close()
	for i := 0; i < 2; i++ {
		if _, err := controller.Start(cfg.Port, cfg.Host); err != nil {
			t.Fatal(err)
		}
		if !controller.localSnapshot().Running || len(controller.changes) == 0 {
			t.Fatal("tray did not observe startup")
		}
		<-controller.changes
		if healthy, _ := probeProxyHealth(cfg); !healthy {
			t.Fatal("listener unavailable")
		}
		if rec, err := readProxyPIDFile(); err != nil || rec.PID != os.Getpid() {
			t.Fatalf("wrong proxy owner: %v %v", rec, err)
		}
		if i == 0 {
			if _, err := controller.Stop(); err != nil {
				t.Fatal(err)
			}
		} else {
			controller.closeLocal()
		}
		if controller.localSnapshot().Running || len(controller.changes) == 0 {
			t.Fatal("tray did not observe shutdown")
		}
		<-controller.changes
		if healthy, _ := probeProxyHealth(cfg); healthy {
			t.Fatal("orphaned listener")
		}
		if _, err := readProxyPIDFile(); !os.IsNotExist(err) {
			t.Fatal("stale proxy PID file")
		}
	}
	if _, err := controller.Start(cfg.Port, cfg.Host); err != http.ErrServerClosed {
		t.Fatal("proxy restarted after tray exit")
	}
}
