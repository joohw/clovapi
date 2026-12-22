package agents

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

type launchTarget struct {
	path, kind string
	args       []string
}

func resolveLaunch(def agentDef, opts Options) launchTarget {
	path := commandPath(def, opts)
	if path == "" {
		return launchTarget{}
	}
	if def.ID == "opencode" && runtime.GOOS == "windows" && strings.EqualFold(filepath.Base(path), "OpenCode.exe") {
		cli := filepath.Join(filepath.Dir(path), "resources", "opencode-cli.exe")
		if info, err := os.Stat(cli); err == nil && info.Mode().IsRegular() {
			return launchTarget{path: cli, kind: "terminal"}
		}
		if info, err := os.Stat(filepath.Join(filepath.Dir(path), "resources")); err == nil && info.IsDir() {
			return launchTarget{path: path, kind: "app"}
		}
	}
	base := filepath.Base(path)
	command := strings.TrimSuffix(base, filepath.Ext(base))
	desktop := def.ID == "vscode" || def.ID == "zed" ||
		(def.ID == "antigravity" && !strings.EqualFold(command, "agy")) ||
		strings.Contains(filepath.ToSlash(path), ".app/Contents/MacOS/")
	if desktop {
		return launchTarget{path: path, kind: "app"}
	}
	return launchTarget{path: path, kind: "terminal"}
}

// Only resolve a registered ID locally. Never accept command text from the UI.
func Launch(id string) error {
	def, ok := findAgentDef(id)
	if !ok {
		return fmt.Errorf("unknown agent")
	}
	opts := defaultOptions(Options{})
	target := resolveLaunch(def, opts)
	if !filepath.IsAbs(target.path) {
		return fmt.Errorf("%s: no standalone executable found", def.Name)
	}
	return startAgent(target, opts.HomeDir)
}

func startDetached(cmd *exec.Cmd, home string) error {
	cmd.Dir = home
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
