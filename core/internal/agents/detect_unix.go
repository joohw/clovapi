//go:build !windows

package agents

import (
	"context"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
)

var loginPath atomic.Pointer[string]

func platformDirs(opts Options) []string {
	if opts.RefreshPath {
		shell := opts.EnvLookup("SHELL")
		if shell == "" {
			shell = "/bin/sh"
		}
		if filepath.IsAbs(shell) {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			cmd := exec.CommandContext(ctx, shell, "-lc", `printf '\n%s\n' "$PATH"`)
			cmd.WaitDelay = 200 * time.Millisecond
			if out, err := cmd.Output(); err == nil {
				lines := strings.Split(strings.TrimSpace(string(out)), "\n")
				path := lines[len(lines)-1]
				if path != "" {
					loginPath.Store(&path)
				}
			}
		}
	}
	dirs := []string{"/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/snap/bin", "/Applications/Visual Studio Code.app/Contents/Resources/app/bin", "/Applications/Codex.app/Contents/Resources"}
	if runtime.GOOS == "darwin" {
		for _, root := range []string{"/Applications", filepath.Join(opts.HomeDir, "Applications")} {
			for _, app := range []string{"Antigravity", "OpenCode"} {
				dirs = append(dirs, filepath.Join(root, app+".app", "Contents", "MacOS"))
			}
		}
	}
	if path := loginPath.Load(); path != nil {
		dirs = append(dirs, filepath.SplitList(*path)...)
	}
	return dirs
}
