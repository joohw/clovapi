package main

import (
	"fmt"
	"net"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"

	"golang.org/x/sys/windows"
)

func managementPID(port int) (int, error) {
	cmd := exec.Command(os.Getenv("SystemRoot")+`\System32\netstat.exe`, "-ano", "-p", "tcp")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.Output()
	if err != nil {
		return 0, err
	}
	addr := net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
	for _, line := range strings.Split(string(out), "\n") {
		f := strings.Fields(line)
		if len(f) == 5 && f[1] == addr && f[3] == "LISTENING" {
			return strconv.Atoi(f[4])
		}
	}
	return 0, fmt.Errorf("no listener at %s", addr)
}

func upgradeEvent(pid int) *uint16 {
	return windows.StringToUTF16Ptr(fmt.Sprintf(`Local\clovapi-upgrade-%d`, pid))
}

// Windows GUI processes cannot receive SIGTERM. Keep the handoff local to
// this logon session and use the normal server/tray shutdown path.
func watchUpgrade(stop func()) func() {
	h, err := windows.CreateEvent(nil, 1, 0, upgradeEvent(os.Getpid()))
	if err != nil {
		if h != 0 {
			windows.CloseHandle(h)
		}
		fmt.Fprintf(os.Stderr, "Register upgrade event: %v\n", err)
		return func() {}
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		if result, err := windows.WaitForSingleObject(h, windows.INFINITE); err == nil && result == windows.WAIT_OBJECT_0 {
			stop()
		}
	}()
	return func() {
		windows.SetEvent(h)
		<-done
		windows.CloseHandle(h)
	}
}

func stopPreviousManagement(pid int, verify func(string) error) error {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION|windows.PROCESS_TERMINATE|windows.SYNCHRONIZE, false, uint32(pid))
	if err != nil {
		return err
	}
	defer windows.CloseHandle(h)
	var token windows.Token
	if err := windows.OpenProcessToken(h, windows.TOKEN_QUERY, &token); err != nil {
		return err
	}
	defer token.Close()
	owner, err := token.GetTokenUser()
	if err != nil {
		return err
	}
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return err
	}
	if !owner.User.Sid.Equals(user.User.Sid) {
		return fmt.Errorf("management process belongs to another user")
	}
	buf := make([]uint16, 32768)
	n := uint32(len(buf))
	if err := windows.QueryFullProcessImageName(h, 0, &buf[0], &n); err != nil {
		return err
	}
	if err := verify(windows.UTF16ToString(buf[:n])); err != nil {
		return err
	}

	event, err := windows.OpenEvent(windows.EVENT_MODIFY_STATE, false, upgradeEvent(pid))
	switch err {
	case nil:
		defer windows.CloseHandle(event)
		if err := windows.SetEvent(event); err != nil {
			return err
		}
	case windows.ERROR_FILE_NOT_FOUND:
		// Older releases have no shutdown event. The verified process handle
		// stays bound to this instance even if its PID is recycled.
		if err := windows.TerminateProcess(h, 0); err != nil {
			return err
		}
	default:
		return err
	}
	result, err := windows.WaitForSingleObject(h, 10000)
	if err != nil {
		return err
	}
	if result != windows.WAIT_OBJECT_0 {
		return fmt.Errorf("timed out waiting for clovapi to exit")
	}
	return nil
}
