//go:build !windows

package agents

import (
	"os/exec"
	"runtime"
)

func hideCommandWindow(*exec.Cmd) {}

func launchCommand(target launchTarget) *exec.Cmd {
	if target.kind == "app" {
		return exec.Command(target.path)
	}
	args := append([]string{target.path}, target.args...)
	if runtime.GOOS == "darwin" {
		const script = `on run argv
 set cmd to "cd ~ &&"
 repeat with arg in argv
 set cmd to cmd & " " & quoted form of (contents of arg)
 end repeat
 tell application "Terminal"
 activate
 do script cmd
 end tell
end run`
		return exec.Command("/usr/bin/osascript", append([]string{"-e", script}, args...)...)
	}
	for _, name := range []string{"x-terminal-emulator", "gnome-terminal", "konsole", "xterm"} {
		if path, err := exec.LookPath(name); err == nil {
			flag := "-e"
			if name == "gnome-terminal" {
				flag = "--"
			}
			return exec.Command(path, append([]string{flag}, args...)...)
		}
	}
	return exec.Command("x-terminal-emulator", append([]string{"-e"}, args...)...)
}

func startAgent(target launchTarget, home string) error {
	return startDetached(launchCommand(target), home)
}
