package service

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/config"
)

const (
	DefaultManagePort = 27484
	WindowsTaskName   = "ClovAPI"
	DarwinLaunchLabel = "com.clovapi.service"
	LinuxUnitName     = "clovapi.service"
)

type Status struct {
	Platform   string `json:"platform"`
	Installed  bool   `json:"installed"`
	Enabled    bool   `json:"enabled"`
	Running    bool   `json:"running"`
	BinaryPath string `json:"binaryPath,omitempty"`
	ConfigPath string `json:"configPath,omitempty"`
	ManageURL  string `json:"manageUrl,omitempty"`
	Detail     string `json:"detail,omitempty"`
}

type InstallOptions struct {
	BinaryPath string
	ManagePort int
}

// ResolveBinaryPath chooses the stable clovapi binary path for background
// service registration: user-managed CliBinPath if present, else current exe.
func ResolveBinaryPath(override string) (string, error) {
	if p := strings.TrimSpace(override); p != "" {
		abs, err := filepath.Abs(p)
		if err != nil {
			return "", err
		}
		if st, err := os.Stat(abs); err != nil || st.IsDir() {
			return "", fmt.Errorf("binary not found: %s", abs)
		}
		return abs, nil
	}
	if cliBin, err := config.CliBinPath(); err == nil && strings.TrimSpace(cliBin) != "" {
		if st, err := os.Stat(cliBin); err == nil && !st.IsDir() {
			return cliBin, nil
		}
	}
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil && resolved != "" {
		exe = resolved
	}
	return exe, nil
}

func probeManageServer(port int) bool {
	if port <= 0 {
		port = DefaultManagePort
	}
	client := &http.Client{Timeout: 800 * time.Millisecond}
	req, err := http.NewRequest(http.MethodPost, fmt.Sprintf("http://127.0.0.1:%d/api/admin/info", port), strings.NewReader("{}"))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Clovapi-Admin", "1")
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}
	var body map[string]any
	if json.NewDecoder(resp.Body).Decode(&body) != nil {
		return false
	}
	ok, _ := body["ok"].(bool)
	return ok
}

func waitManageServer(port int, timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if probeManageServer(port) {
			return true
		}
		time.Sleep(150 * time.Millisecond)
	}
	return probeManageServer(port)
}
