//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
)

// serve already listens for SIGTERM on Unix.
func watchUpgrade(func()) func() { return func() {} }

func managementPID(port int) (int, error) {
	data, err := exec.Command("lsof", "-nP", "-a", "-u", strconv.Itoa(os.Getuid()), "-iTCP@127.0.0.1:"+strconv.Itoa(port), "-sTCP:LISTEN", "-t").Output()
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(strings.TrimSpace(string(data)))
}

func stopPreviousManagement(pid int, verify func(string) error) error {
	p, err := os.FindProcess(pid)
	if err != nil {
		return err
	}
	defer p.Release()
	data, err := exec.Command("lsof", "-nP", "-a", "-p", strconv.Itoa(pid), "-d", "txt", "-Fn").Output()
	if err != nil {
		return err
	}
	for _, line := range strings.Split(string(data), "\n") {
		if strings.HasPrefix(line, "n/") {
			if err := verify(line[1:]); err != nil {
				return err
			}
			return p.Signal(syscall.SIGTERM)
		}
	}
	return fmt.Errorf("could not identify executable for pid %d", pid)
}
