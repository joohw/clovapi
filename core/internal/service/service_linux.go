//go:build linux

package service

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func linuxUnitPath() (string, error) {
	cfg := strings.TrimSpace(os.Getenv("XDG_CONFIG_HOME"))
	if cfg == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		cfg = filepath.Join(home, ".config")
	}
	return filepath.Join(cfg, "systemd", "user", LinuxUnitName), nil
}

func buildLinuxSystemdUnit(binPath string, port int) string {
	if port <= 0 {
		port = DefaultManagePort
	}
	return fmt.Sprintf(`[Unit]
Description=clovapi unified AI API gateway and management service
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart="%s" serve --port %d --tray
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
`, binPath, port)
}

func runSystemctlUser(args ...string) (string, error) {
	full := append([]string{"--user"}, args...)
	out, err := exec.Command("systemctl", full...).CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func Install(opts InstallOptions) (Status, error) {
	binPath, err := ResolveBinaryPath(opts.BinaryPath)
	if err != nil {
		return Status{}, err
	}
	port := opts.ManagePort
	if port <= 0 {
		port = DefaultManagePort
	}
	unitPath, err := linuxUnitPath()
	if err != nil {
		return Status{}, err
	}
	if err := os.MkdirAll(filepath.Dir(unitPath), 0o755); err != nil {
		return Status{}, err
	}
	if err := os.WriteFile(unitPath, []byte(buildLinuxSystemdUnit(binPath, port)), 0o644); err != nil {
		return Status{}, err
	}
	if out, err := runSystemctlUser("daemon-reload"); err != nil {
		return Status{}, fmt.Errorf("systemctl --user daemon-reload failed: %w (%s)", err, out)
	}
	if out, err := runSystemctlUser("enable", "--now", LinuxUnitName); err != nil {
		return Status{}, fmt.Errorf("systemctl --user enable --now failed: %w (%s)", err, out)
	}
	if out, err := runSystemctlUser("restart", LinuxUnitName); err != nil {
		return Status{}, fmt.Errorf("systemctl --user restart failed: %w (%s)", err, out)
	}
	// Best-effort linger so the user service survives logout/reboot even before interactive login.
	if usr := strings.TrimSpace(os.Getenv("USER")); usr != "" {
		_ = exec.Command("loginctl", "enable-linger", usr).Run()
	}
	waitManageServer(port, 6*time.Second)
	return QueryStatus(port)
}

func Uninstall(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	unitPath, err := linuxUnitPath()
	if err != nil {
		return Status{}, err
	}
	_, _ = runSystemctlUser("disable", "--now", LinuxUnitName)
	if err := os.Remove(unitPath); err != nil && !os.IsNotExist(err) {
		return Status{}, err
	}
	_, _ = runSystemctlUser("daemon-reload")
	return QueryStatus(port)
}

func Start(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	if out, err := runSystemctlUser("start", LinuxUnitName); err != nil {
		return Status{}, fmt.Errorf("systemctl --user start failed: %w (%s)", err, out)
	}
	waitManageServer(port, 6*time.Second)
	return QueryStatus(port)
}

func Stop(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	if out, err := runSystemctlUser("stop", LinuxUnitName); err != nil {
		return Status{}, fmt.Errorf("systemctl --user stop failed: %w (%s)", err, out)
	}
	return QueryStatus(port)
}

func Restart(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	if out, err := runSystemctlUser("restart", LinuxUnitName); err != nil {
		return Status{}, fmt.Errorf("systemctl --user restart failed: %w (%s)", err, out)
	}
	waitManageServer(port, 6*time.Second)
	return QueryStatus(port)
}

func QueryStatus(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	unitPath, _ := linuxUnitPath()
	st := Status{
		Platform:   "linux",
		ConfigPath: unitPath,
		ManageURL:  fmt.Sprintf("http://127.0.0.1:%d", port),
		Running:    probeManageServer(port),
	}
	if binPath, err := ResolveBinaryPath(""); err == nil {
		st.BinaryPath = binPath
	}
	if unitPath != "" {
		if _, err := os.Stat(unitPath); err == nil {
			st.Installed = true
			if out, err := runSystemctlUser("is-enabled", LinuxUnitName); err == nil && strings.TrimSpace(out) == "enabled" {
				st.Enabled = true
			}
			if out, err := runSystemctlUser("is-active", LinuxUnitName); err == nil && strings.TrimSpace(out) == "active" {
				st.Running = true
			}
			st.Detail = "systemd --user (" + LinuxUnitName + ")"
		}
	}
	if !st.Installed {
		st.Detail = "Not installed"
	}
	_ = strconv.Itoa(port)
	return st, nil
}
