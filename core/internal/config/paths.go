package config

import (
	"os"
	"path/filepath"
	"runtime"
)

var overrideDir string

// Dir returns the directory for clovapi state (profiles.json).
func Dir() (string, error) {
	if overrideDir != "" {
		return overrideDir, nil
	}
	if runtime.GOOS == "windows" {
		d, err := os.UserConfigDir()
		if err != nil {
			return "", err
		}
		return filepath.Join(d, "clovapi"), nil
	}
	if x := os.Getenv("XDG_CONFIG_HOME"); x != "" {
		return filepath.Join(x, "clovapi"), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".config", "clovapi"), nil
}

func ProfilesPath() (string, error) {
	d, err := Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "profiles.json"), nil
}

// SubscriptionDir returns the directory for clovapi's own subscription OAuth state.
func SubscriptionDir() (string, error) {
	d, err := Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "subscription"), nil
}

// ClaudeSubscriptionAuthPath returns clovapi's own Claude OAuth credentials file.
//
// This is intentionally independent from Claude Code's ~/.claude/.credentials.json:
// clovapi keeps its own access/refresh tokens here and never reads, writes, or
// overwrites Claude Code's credentials file.
func ClaudeSubscriptionAuthPath() (string, error) {
	d, err := SubscriptionDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "claude.json"), nil
}

// CodexSubscriptionAuthPath returns clovapi's own Codex OAuth credentials file.
//
// This is intentionally independent from Codex CLI's ~/.codex/auth.json: clovapi
// keeps its own access/refresh tokens here and never reads, writes, or overwrites
// Codex CLI's auth file.
func CodexSubscriptionAuthPath() (string, error) {
	d, err := SubscriptionDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "codex.json"), nil
}

// GeminiSubscriptionAuthPath returns clovapi's own Gemini OAuth credentials file.
func GeminiSubscriptionAuthPath() (string, error) {
	d, err := SubscriptionDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "gemini.json"), nil
}

// CopilotSubscriptionAuthPath returns clovapi's own GitHub Copilot OAuth credentials file.
func CopilotSubscriptionAuthPath() (string, error) {
	d, err := SubscriptionDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "copilot.json"), nil
}

// LogsDir returns the directory for persisted logs.
func LogsDir() (string, error) {
	d, err := Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "logs"), nil
}

// SystemLogsDBPath returns the SQLite database for persisted system logs.
func SystemLogsDBPath() (string, error) {
	d, err := LogsDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "system-logs.sqlite"), nil
}

// LegacyCallLogsDBPath returns the call log database written by earlier versions.
func LegacyCallLogsDBPath() (string, error) {
	d, err := LogsDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "call-logs.sqlite"), nil
}

// SetDirOverride sets the config directory (tests only). Empty clears.
func SetDirOverride(dir string) {
	overrideDir = dir
}

// IsDirOverridden reports whether config.SetDirOverride is active (tests).
func IsDirOverridden() bool {
	return overrideDir != ""
}

// CliBinDir returns the directory for a user-managed clovapi binary (updated separately from the desktop bundle).
func CliBinDir() (string, error) {
	d, err := Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "bin"), nil
}

// CliBinPath returns the default install path for `clovapi update`.
func CliBinPath() (string, error) {
	dir, err := CliBinDir()
	if err != nil {
		return "", err
	}
	name := "clovapi"
	if runtime.GOOS == "windows" {
		name = "clovapi.exe"
	}
	return filepath.Join(dir, name), nil
}

// CliVersionMetaPath stores the version string last installed by `clovapi update`.
func CliVersionMetaPath() (string, error) {
	dir, err := CliBinDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "version.txt"), nil
}

// CliInstallLockPath coordinates writers that install or update the user-managed CLI binary.
func CliInstallLockPath() (string, error) {
	dir, err := CliBinDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, ".install.lock"), nil
}
