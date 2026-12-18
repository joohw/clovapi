package agents

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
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
	if !slices.Contains(cmd.Env, "CLOVAPI_AGENT_EXECUTABLE="+cli) || strings.Contains(strings.Join(cmd.Args, " "), cli) || !slices.Contains(cmd.Args, "-NoExit") {
		t.Fatal("unexpected PowerShell argument handling")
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

func TestInteractivePowerShellConsole(t *testing.T) {
	dir := t.TempDir()
	probe := filepath.Join(dir, "agent probe.cmd")
	putDetectionFile(t, probe, "@echo off\r\nexit /b 7\r\n")
	cmd := launchCommand(launchTarget{probe, "terminal"})
	cmd.Args[len(cmd.Args)-1] += `; [IO.File]::WriteAllText((Join-Path $PWD 'result'), "$LASTEXITCODE $([Console]::IsInputRedirected) $([Console]::IsOutputRedirected)")`
	h, err := startConsole(cmd, dir, &windows.StartupInfo{Flags: windows.STARTF_USESHOWWINDOW, ShowWindow: windows.SW_HIDE})
	if err != nil {
		t.Fatal(err)
	}
	defer windows.CloseHandle(h)
	defer func() { windows.TerminateProcess(h, 0); windows.WaitForSingleObject(h, 2000) }()
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); {
		data, _ := os.ReadFile(filepath.Join(dir, "result"))
		if len(data) > 0 {
			if string(data) != "7 False False" {
				t.Fatalf("unexpected console: %s", data)
			}
			if status, err := windows.WaitForSingleObject(h, 750); err != nil || status != uint32(windows.WAIT_TIMEOUT) {
				t.Fatalf("shell closed: %v %v", status, err)
			}
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("PowerShell probe did not run")
}
