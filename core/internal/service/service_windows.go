//go:build windows

package service

import (
	"encoding/xml"
	"fmt"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unicode/utf16"

	"github.com/clovapi/switcher/internal/config"
)

func windowsLauncherPath() (string, error) {
	dir, err := config.Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "service", "clovapi-service.vbs"), nil
}

func escapeVBScriptString(s string) string {
	return strings.ReplaceAll(s, `"`, `""`)
}

func buildWindowsVBS(binPath string, port int) string {
	if port <= 0 {
		port = DefaultManagePort
	}
	cmd := fmt.Sprintf(`"%s" serve --port %d --tray`, binPath, port)
	return fmt.Sprintf("Set shell = CreateObject(\"WScript.Shell\")\r\nshell.Run \"%s\", 0, True\r\n", escapeVBScriptString(cmd))
}

func buildWindowsTaskXML(userID, vbsPath, workDir string) (string, error) {
	var buf strings.Builder
	buf.WriteString(`<?xml version="1.0" encoding="UTF-16"?>` + "\r\n")
	buf.WriteString(`<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">` + "\r\n")
	buf.WriteString(`  <RegistrationInfo><Description>clovapi unified AI API gateway and management console</Description></RegistrationInfo>` + "\r\n")
	buf.WriteString(`  <Triggers>` + "\r\n")
	buf.WriteString(`    <LogonTrigger><Enabled>true</Enabled>`)
	if strings.TrimSpace(userID) != "" {
		buf.WriteString(`<UserId>`)
		if err := xml.EscapeText(&buf, []byte(userID)); err != nil {
			return "", err
		}
		buf.WriteString(`</UserId>`)
	}
	buf.WriteString(`</LogonTrigger>` + "\r\n")
	buf.WriteString(`  </Triggers>` + "\r\n")
	buf.WriteString(`  <Principals>` + "\r\n")
	buf.WriteString(`    <Principal id="Author">`)
	if strings.TrimSpace(userID) != "" {
		buf.WriteString(`<UserId>`)
		if err := xml.EscapeText(&buf, []byte(userID)); err != nil {
			return "", err
		}
		buf.WriteString(`</UserId>`)
	}
	buf.WriteString(`<LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal>` + "\r\n")
	buf.WriteString(`  </Principals>` + "\r\n")
	buf.WriteString(`  <Settings>` + "\r\n")
	buf.WriteString(`    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>` + "\r\n")
	buf.WriteString(`    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>` + "\r\n")
	buf.WriteString(`    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>` + "\r\n")
	buf.WriteString(`    <AllowHardTerminate>true</AllowHardTerminate>` + "\r\n")
	buf.WriteString(`    <StartWhenAvailable>true</StartWhenAvailable>` + "\r\n")
	buf.WriteString(`    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>` + "\r\n")
	buf.WriteString(`    <AllowStartOnDemand>true</AllowStartOnDemand>` + "\r\n")
	buf.WriteString(`    <Enabled>true</Enabled>` + "\r\n")
	buf.WriteString(`    <Hidden>true</Hidden>` + "\r\n")
	buf.WriteString(`    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>` + "\r\n")
	buf.WriteString(`    <Priority>7</Priority>` + "\r\n")
	buf.WriteString(`    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>` + "\r\n")
	buf.WriteString(`  </Settings>` + "\r\n")
	buf.WriteString(`  <Actions Context="Author"><Exec>` + "\r\n")
	buf.WriteString(`    <Command>wscript.exe</Command>` + "\r\n")
	buf.WriteString(`    <Arguments>`)
	if err := xml.EscapeText(&buf, []byte(fmt.Sprintf(`//B //NoLogo "%s"`, vbsPath))); err != nil {
		return "", err
	}
	buf.WriteString(`</Arguments>` + "\r\n")
	if strings.TrimSpace(workDir) != "" {
		buf.WriteString(`    <WorkingDirectory>`)
		if err := xml.EscapeText(&buf, []byte(workDir)); err != nil {
			return "", err
		}
		buf.WriteString(`</WorkingDirectory>` + "\r\n")
	}
	buf.WriteString(`  </Exec></Actions>` + "\r\n")
	buf.WriteString(`</Task>` + "\r\n")
	return buf.String(), nil
}

func currentWindowsUserID() string {
	if u, err := user.Current(); err == nil && strings.TrimSpace(u.Username) != "" {
		return strings.TrimSpace(u.Username)
	}
	dom := strings.TrimSpace(os.Getenv("USERDOMAIN"))
	usr := strings.TrimSpace(os.Getenv("USERNAME"))
	if dom != "" && usr != "" {
		return dom + `\` + usr
	}
	return usr
}

func runSchtasks(args ...string) (string, error) {
	cmd := exec.Command("schtasks", args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func stopRunningServeProcesses() {
	selfPID := os.Getpid()
	script := fmt.Sprintf(
		`$self = %d; Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $self -and ($_.CommandLine -like '*serve*' -and ($_.Name -like 'clovapi*' -or $_.CommandLine -like '*clovapi-service.vbs*')) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
		selfPID,
	)
	cmd := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	_ = cmd.Run()
}

func encodeUTF16LEWithBOM(s string) []byte {
	units := utf16.Encode([]rune(s))
	out := make([]byte, 2+len(units)*2)
	out[0] = 0xFF
	out[1] = 0xFE
	for i, u := range units {
		out[2+i*2] = byte(u)
		out[2+i*2+1] = byte(u >> 8)
	}
	return out
}

func Install(opts InstallOptions) (Status, error) {
	binPath, err := ResolveBinaryPath(opts.BinaryPath)
	if err != nil {
		return Status{}, err
	}
	port := opts.ManagePort
	if port <= 0 {
		port = DefaultManagePort
	}
	vbsPath, err := windowsLauncherPath()
	if err != nil {
		return Status{}, err
	}
	if err := os.MkdirAll(filepath.Dir(vbsPath), 0o700); err != nil {
		return Status{}, err
	}
	if err := os.WriteFile(vbsPath, []byte(buildWindowsVBS(binPath, port)), 0o600); err != nil {
		return Status{}, err
	}
	xmlText, err := buildWindowsTaskXML(currentWindowsUserID(), vbsPath, filepath.Dir(binPath))
	if err != nil {
		return Status{}, err
	}
	tmpXML := filepath.Join(filepath.Dir(vbsPath), "clovapi-task.xml")
	if err := os.WriteFile(tmpXML, encodeUTF16LEWithBOM(xmlText), 0o600); err != nil {
		return Status{}, err
	}
	defer os.Remove(tmpXML)

	if out, err := runSchtasks("/Create", "/TN", WindowsTaskName, "/XML", tmpXML, "/F"); err != nil {
		return Status{}, fmt.Errorf("register scheduled task %s: %w (%s)", WindowsTaskName, err, out)
	}

	// The new process handles version-aware handoff on its management port.
	// Do not terminate unrelated serve processes (including dev watchers).
	_, _ = runSchtasks("/End", "/TN", WindowsTaskName)
	time.Sleep(250 * time.Millisecond)

	if out, err := runSchtasks("/Run", "/TN", WindowsTaskName); err != nil {
		return Status{}, fmt.Errorf("start scheduled task %s: %w (%s)", WindowsTaskName, err, out)
	}
	waitManageServer(port, 6*time.Second)
	return QueryStatus(port)
}

func Uninstall(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	_, _ = runSchtasks("/End", "/TN", WindowsTaskName)
	stopRunningServeProcesses()
	if out, err := runSchtasks("/Delete", "/TN", WindowsTaskName, "/F"); err != nil {
		if !strings.Contains(strings.ToLower(out), "cannot find") && !strings.Contains(out, "找不到") {
			return Status{}, fmt.Errorf("delete scheduled task %s: %w (%s)", WindowsTaskName, err, out)
		}
	}
	if vbsPath, err := windowsLauncherPath(); err == nil {
		_ = os.Remove(vbsPath)
	}
	return QueryStatus(port)
}

func Start(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	if out, err := runSchtasks("/Run", "/TN", WindowsTaskName); err != nil {
		return Status{}, fmt.Errorf("start scheduled task %s: %w (%s)", WindowsTaskName, err, out)
	}
	waitManageServer(port, 6*time.Second)
	return QueryStatus(port)
}

func Stop(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	_, _ = runSchtasks("/End", "/TN", WindowsTaskName)
	stopRunningServeProcesses()
	return QueryStatus(port)
}

func Restart(port int) (Status, error) {
	if _, err := Stop(port); err != nil {
		return Status{}, err
	}
	time.Sleep(250 * time.Millisecond)
	return Start(port)
}

func windowsTaskEnabledFromQuery(out string) bool {
	for _, line := range strings.Split(strings.ReplaceAll(out, "\r\n", "\n"), "\n") {
		trimmed := strings.TrimSpace(line)
		lower := strings.ToLower(trimmed)
		if strings.HasPrefix(lower, "scheduled task state:") || strings.HasPrefix(trimmed, "计划任务状态:") || strings.HasPrefix(trimmed, "计划任务状态：") {
			return !strings.Contains(lower, "disabled") && !strings.Contains(trimmed, "已禁用")
		}
	}
	return true
}

func QueryStatus(port int) (Status, error) {
	if port <= 0 {
		port = DefaultManagePort
	}
	st := Status{
		Platform:  "windows",
		ManageURL: fmt.Sprintf("http://127.0.0.1:%d", port),
		Running:   probeManageServer(port),
	}
	if binPath, err := ResolveBinaryPath(""); err == nil {
		st.BinaryPath = binPath
	}
	if vbsPath, err := windowsLauncherPath(); err == nil {
		st.ConfigPath = vbsPath
	}
	out, err := runSchtasks("/Query", "/TN", WindowsTaskName, "/FO", "LIST", "/V")
	if err == nil {
		st.Installed = true
		st.Enabled = windowsTaskEnabledFromQuery(out)
		lower := strings.ToLower(out)
		if strings.Contains(lower, "running") || strings.Contains(out, "正在运行") {
			st.Running = true
		}
		st.Detail = "Windows Task Scheduler (" + WindowsTaskName + ")"
	} else {
		st.Detail = "Not installed"
	}
	return st, nil
}
