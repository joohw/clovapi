package main

import (
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/clovapi/switcher/internal/buildinfo"
)

func TestManagementUpgradePolicy(t *testing.T) {
	for _, tc := range []struct {
		running, next string
		dev, want     bool
	}{
		{"0.2.9", "0.2.30", false, true},
		{"0.2.29", "0.2.30", true, false},
		{"dev0.2.29", "0.2.30", false, false},
		{"0.2.29", "dev0.2.30", false, false},
		{"0.2.30", "0.2.30", false, false},
		{"0.3.0", "0.2.30", false, false},
		{"unknown", "0.2.30", false, false},
	} {
		info := managementInfo{OK: true, Version: tc.running, IsDev: tc.dev}
		if got := info.olderThan(tc.next); got != tc.want {
			t.Errorf("%+v: got %v", tc, got)
		}
	}
}

func TestManagementRejectsUnrelatedListener(t *testing.T) {
	for _, body := range []string{"unrelated", `{"ok":true,"version":"0.1.0"}`} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
		addr := srv.Listener.Addr().String()
		if _, err := listenManagement(addr, srv.Listener.Addr().(*net.TCPAddr).Port, false); err == nil {
			t.Error("accepted unrelated listener")
		}
		srv.Close()
	}
}

func TestManagementHandoff(t *testing.T) {
	if runtime.GOOS != "windows" {
		if _, err := exec.LookPath("lsof"); err != nil {
			t.Skip("lsof not installed")
		}
	}
	bin := smokeClovapiBinary(t)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := listener.Addr().String()
	port := listener.Addr().(*net.TCPAddr).Port
	listener.Close()
	cmd := exec.Command(bin, "serve", "--port", strconv.Itoa(port), "--no-proxy")
	cmd.Env = smokeIsolatedEnv(t)
	var log strings.Builder
	cmd.Stdout, cmd.Stderr = &log, &log
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if cmd.ProcessState == nil {
			cmd.Process.Kill()
			cmd.Wait()
		}
		if t.Failed() {
			t.Log(log.String())
		}
	}()
	for deadline := time.Now().Add(10 * time.Second); ; {
		if _, err := readManagementInfo(addr); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("old instance not ready")
		}
		time.Sleep(50 * time.Millisecond)
	}
	if l, err := listenManagement(addr, port, false); err != nil || l != nil {
		t.Fatalf("equal version: listener=%v err=%v", l, err)
	}
	orig := buildinfo.Version
	defer func() { buildinfo.Version = orig }()
	buildinfo.Version = "99.0.0"
	next, err := listenManagement(addr, port, false)
	if err != nil || next == nil {
		t.Fatalf("handoff: listener=%v err=%v", next, err)
	}
	defer next.Close()
	if err := cmd.Wait(); err != nil {
		t.Fatal(err)
	}
}
