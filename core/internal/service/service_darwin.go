//go:build darwin

package service

import (
	"encoding/xml"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func darwinPlistPath() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, "Library", "LaunchAgents", DarwinLaunchLabel+".plist"), nil
}

func darwinLogPath() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, "Library", "Logs", "clovapi-service.log"), nil
}

func xmlEsc(s string) string {
	var buf strings.Builder
	_ = xml.EscapeText(&buf, []byte(s))
	return buf.String()
}

func buildDarwinPlist(binPath, logPath string, port int) string {
	if port <= 0 {
		port = DefaultManagePort
	}
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	b.WriteString(`<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">` + "\n")
	b.WriteString(`<plist version="1.0">` + "\n")
	b.WriteString(`<dict>` + "\n")
	b.WriteString(`  <key>Label</key>` + "\n")
	b.WriteString(`  <string>` + xmlEsc(DarwinLaunchLabel) + `</string>` + "\n")
	b.WriteString(`  <key>ProgramArguments</key>` + "\n")
	b.WriteString(`  <array>` + "\n")
	b.WriteString(`    <string>` + xmlEsc(binPath) + `</string>` + "\n")
	b.WriteString(`    <string>serve</string>` + "\n")
	b.WriteString(`    <string>--port</string>` + "\n")
	b.WriteString(`    <string>` + strconv.Itoa(port) + `</string>` + "\n")
	b.WriteString(`    <string>--tray</string>` + "\n")
	b.WriteString(`  </array>` + "\n")
	b.WriteString(`  <key>RunAtLoad</key>` + "\n")
	b.WriteString(`  <true/>` + "\n")
	b.WriteString(`  <key>KeepAlive</key>` + "\n")
	b.WriteString(`  <dict><key>SuccessfulExit</key><false/></dict>` + "\n")
	b.WriteString(`  <key>ProcessType</key>` + "\n")
	b.WriteString(`  <string>Interactive</string>` + "\n")
	if strings.TrimSpace(logPath) != "" {
		b.WriteString(`  <key>StandardOutPath</key>` + "\n")
		b.WriteString(`  <string>` + xmlEsc(logPath) + `</string>` + "\n")
		b.WriteString(`  <key>StandardErrorPath</key>` + "\n")
		b.WriteString(`  <string>` + xmlEsc(logPath) + `</string>` + "\n")
	}
	b.WriteString(`</dict>` + "\n")
	b.WriteString(`</plist>` + "\n")
	return b.String()
}

func guiDomainTarget() string {
	return fmt.Sprintf("gui/%d", os.Getuid())
}

func runLaunchctl(args ...string) (string, error) {
	out, err := exec.Command("launchctl", args...).CombinedOutput()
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
	plistPath, err := darwinPlistPath()
	if err != nil {
		return Status{}, err
	}
	if err := os.MkdirAll(filepath.Dir(plistPath), 0o755); err != nil {
		return Status{}, err
	}
	logPath, _ := darwinLogPath()
	if logPath != "" {
		_ = os.MkdirAll(filepath.Dir(logPath), 0o755)
	}
	if err := os.WriteFile(plistPath, []byte(buildDarwinPlist(binPath, logPath, port)), 0o644); err != nil {
		return Status{}, err
	}

	domain := guiDomainTarget()
	serviceTarget := domain + "/" + DarwinLaunchLabel
	_, _ = runLaunchctl("bootout", serviceTarget)
	_, _ = runLaunchctl("unload", "-w", plistPath)

	if out, err := runLaunchctl("bootstrap", domain, plistPath); err != nil {
		if out2, err2 := runLaunchctl("load", "-w", plistPath); err2 != nil {
			return Status{}, fmt.Errorf("launchctl bootstrap failed: %w (%s; fallback: %s)", err, out, out2)
		}
	}
	_, _ = runLaunchctl("kickstart", "-k", serviceTarget)
	waitManageServer(port, 6*time.Second)
	return QueryStatus(port)
}

func Uninstall(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	plistPath, err := darwinPlistPath()
	if err != nil {
		return Status{}, err
	}
	_, _ = runLaunchctl("bootout", guiDomainTarget()+"/"+DarwinLaunchLabel)
	_, _ = runLaunchctl("unload", "-w", plistPath)
	if err := os.Remove(plistPath); err != nil && !os.IsNotExist(err) {
		return Status{}, err
	}
	return QueryStatus(port)
}

func Start(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	plistPath, err := darwinPlistPath()
	if err != nil {
		return Status{}, err
	}
	if _, err := os.Stat(plistPath); err != nil {
		return Status{}, fmt.Errorf("service is not installed (%s)", plistPath)
	}
	domain := guiDomainTarget()
	serviceTarget := domain + "/" + DarwinLaunchLabel
	if _, err := runLaunchctl("kickstart", "-k", serviceTarget); err != nil {
		if out, err2 := runLaunchctl("bootstrap", domain, plistPath); err2 != nil {
			if out3, err3 := runLaunchctl("load", "-w", plistPath); err3 != nil {
				return Status{}, fmt.Errorf("start LaunchAgent failed: %s / %s", out, out3)
			}
		}
	}
	waitManageServer(port, 6*time.Second)
	return QueryStatus(port)
}

func Stop(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	plistPath, _ := darwinPlistPath()
	_, _ = runLaunchctl("bootout", guiDomainTarget()+"/"+DarwinLaunchLabel)
	if plistPath != "" {
		_, _ = runLaunchctl("unload", plistPath)
	}
	return QueryStatus(port)
}

func Restart(port int) (Status, error) {
	if _, err := Stop(port); err != nil {
		return Status{}, err
	}
	time.Sleep(250 * time.Millisecond)
	return Start(port)
}

func QueryStatus(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	plistPath, _ := darwinPlistPath()
	st := Status{
		Platform:   "darwin",
		ConfigPath: plistPath,
		ManageURL:  fmt.Sprintf("http://127.0.0.1:%d", port),
		Running:    probeManageServer(port),
	}
	if binPath, err := ResolveBinaryPath(""); err == nil {
		st.BinaryPath = binPath
	}
	if plistPath != "" {
		if _, err := os.Stat(plistPath); err == nil {
			st.Installed = true
			st.Enabled = true
			st.Detail = "macOS LaunchAgent (" + DarwinLaunchLabel + ")"
		}
	}
	if !st.Installed {
		st.Detail = "Not installed"
	}
	return st, nil
}
