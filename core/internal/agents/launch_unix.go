//go:build !windows

package agents

import (
	"os/exec"
	"runtime"
)

func launchCommand(target launchTarget) *exec.Cmd {
	if target.kind == "app" {
		return exec.Command(target.path)
	}
	if runtime.GOOS == "darwin" {
		return exec.Command("/usr/bin/osascript", "-e", `on run argv
 tell application "Terminal"
 activate
 do script "cd ~ && " & quoted form of (item 1 of argv)
 end tell
end run`, target.path)
	}
	for _, name := range []string{"x-terminal-emulator", "gnome-terminal", "konsole", "xterm"} {
		if path, err := exec.LookPath(name); err == nil {
			flag := "-e"
			if name == "gnome-terminal" {
				flag = "--"
			}
			return exec.Command(path, flag, target.path)
		}
	}
	return exec.Command("x-terminal-emulator", "-e", target.path)
}

func startAgent(target launchTarget, home string) error {
	return startDetached(launchCommand(target), home)
}
