package agents

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"unicode/utf16"
	"unsafe"

	"golang.org/x/sys/windows"
)

func hideCommandWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
}

func launchCommand(target launchTarget) *exec.Cmd {
	if target.kind == "app" && strings.EqualFold(filepath.Ext(target.path), ".exe") {
		return exec.Command(target.path)
	}
	// Pass the executable as data, including paths containing spaces or shell syntax.
	args := []string{"-NoLogo", "-NoProfile"}
	if target.kind == "terminal" {
		args = append(args, "-NoExit")
	}
	script := "& $env:CLOVAPI_AGENT_EXECUTABLE"
	env := append(os.Environ(), "CLOVAPI_AGENT_EXECUTABLE="+target.path)
	for i, arg := range target.args {
		key := "CLOVAPI_AGENT_ARG_" + strconv.Itoa(i)
		script += " $env:" + key
		env = append(env, key+"="+arg)
	}
	args = append(args, "-Command", script)
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), args...)
	cmd.Env = env

	return cmd
}

func startAgent(target launchTarget, home string) error {
	cmd := launchCommand(target)
	if target.kind != "terminal" {
		return startDetached(cmd, home)
	}
	process, err := startConsole(cmd, home, &windows.StartupInfo{})
	if err != nil {
		return err
	}
	windows.CloseHandle(process)
	return nil
}

// os/exec sets STARTF_USESTDHANDLES even when all three streams are nil.
// Let Windows attach the new console's own input and output instead of NUL.
func startConsole(cmd *exec.Cmd, home string, si *windows.StartupInfo) (windows.Handle, error) {
	exe, err := windows.UTF16PtrFromString(cmd.Path)
	if err != nil {
		return 0, err
	}
	line, err := windows.UTF16PtrFromString(windows.ComposeCommandLine(cmd.Args))
	if err != nil {
		return 0, err
	}
	dir, err := windows.UTF16PtrFromString(home)
	if err != nil {
		return 0, err
	}
	env := utf16.Encode([]rune(strings.Join(cmd.Env, "\x00") + "\x00\x00"))
	si.Cb = uint32(unsafe.Sizeof(*si))
	var pi windows.ProcessInformation
	err = windows.CreateProcess(exe, line, nil, nil, false, windows.CREATE_NEW_CONSOLE|windows.CREATE_UNICODE_ENVIRONMENT, &env[0], dir, si, &pi)
	if err != nil {
		return 0, err
	}
	windows.CloseHandle(pi.Thread)
	return pi.Process, nil
}
