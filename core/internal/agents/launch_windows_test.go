package agents

import (
	"path/filepath"
	"slices"
	"testing"
)

func TestWindowsAgentLaunch(t *testing.T) {
	root := filepath.Join(t.TempDir(), "Agent & Tools")
	app := filepath.Join(root, "OpenCode.exe")
	cli := filepath.Join(root, "resources", "opencode-cli.exe")
	putDetectionFile(t, cli, "")
	def, _ := findAgentDef("opencode")
	target := resolveLaunch(def, Options{LookPath: func(string) (string, error) { return app, nil }})
	if target.kind != "terminal" || target.path != cli {
		t.Fatal(target)
	}
	cmd := launchCommand(target)
	if !slices.Contains(cmd.Env, "CLOVAPI_AGENT_EXECUTABLE="+cli) {
		t.Fatal("missing agent executable in PowerShell environment")
	}
	wantArgs := []string{"-NoLogo", "-NoProfile", "-NoExit", "-Command", "& $env:CLOVAPI_AGENT_EXECUTABLE"}
	if !slices.Equal(cmd.Args[1:], wantArgs) {
		t.Fatalf("unexpected PowerShell arguments: %q", cmd.Args[1:])
	}
	def, _ = findAgentDef("antigravity")
	target = resolveLaunch(def, Options{LookPath: func(string) (string, error) { return filepath.Join(root, "Antigravity.exe"), nil }})
	if target.kind != "app" || launchCommand(target).Path != target.path {
		t.Fatal(target)
	}
	if Launch("codex --version") == nil {
		t.Fatal("accepted command instead of registered ID")
	}
}

func TestWindowsAgyLoginArgument(t *testing.T) {
	path := filepath.Join(t.TempDir(), "Agent & Tools", "agy.exe")
	cmd := launchCommand(launchTarget{path: path, kind: "terminal", args: []string{"login"}})
	if !slices.Contains(cmd.Env, "CLOVAPI_AGENT_EXECUTABLE="+path) || !slices.Contains(cmd.Env, "CLOVAPI_AGENT_ARG_0=login") ||
		cmd.Args[len(cmd.Args)-1] != "& $env:CLOVAPI_AGENT_EXECUTABLE $env:CLOVAPI_AGENT_ARG_0" {
		t.Fatal("agy login arguments must be passed separately")
	}
}
