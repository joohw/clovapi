//go:build windows

package main

import (
	"os"

	"golang.org/x/sys/windows"
)

const attachParentProcess = ^uintptr(0)

var (
	kernel32DLL      = windows.NewLazySystemDLL("kernel32.dll")
	procAttachConsole = kernel32DLL.NewProc("AttachConsole")
)

func attachParentConsoleIfNeeded() {
	outHandle, _ := windows.GetStdHandle(windows.STD_OUTPUT_HANDLE)
	errHandle, _ := windows.GetStdHandle(windows.STD_ERROR_HANDLE)
	inHandle, _ := windows.GetStdHandle(windows.STD_INPUT_HANDLE)

	needOut := outHandle == 0 || outHandle == windows.InvalidHandle
	needErr := errHandle == 0 || errHandle == windows.InvalidHandle
	needIn := inHandle == 0 || inHandle == windows.InvalidHandle
	if !needOut && !needErr && !needIn {
		return
	}

	r, _, _ := procAttachConsole.Call(attachParentProcess)
	if r == 0 {
		return
	}

	if needOut || needErr {
		conOut, err := windows.CreateFile(
			windows.StringToUTF16Ptr("CONOUT$"),
			windows.GENERIC_READ|windows.GENERIC_WRITE,
			windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE,
			nil,
			windows.OPEN_EXISTING,
			0,
			0,
		)
		if err == nil && conOut != 0 && conOut != windows.InvalidHandle {
			if needOut {
				_ = windows.SetStdHandle(windows.STD_OUTPUT_HANDLE, conOut)
				os.Stdout = os.NewFile(uintptr(conOut), "CONOUT$")
			}
			if needErr {
				_ = windows.SetStdHandle(windows.STD_ERROR_HANDLE, conOut)
				os.Stderr = os.NewFile(uintptr(conOut), "CONOUT$")
			}
		}
	}

	if needIn {
		conIn, err := windows.CreateFile(
			windows.StringToUTF16Ptr("CONIN$"),
			windows.GENERIC_READ|windows.GENERIC_WRITE,
			windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE,
			nil,
			windows.OPEN_EXISTING,
			0,
			0,
		)
		if err == nil && conIn != 0 && conIn != windows.InvalidHandle {
			_ = windows.SetStdHandle(windows.STD_INPUT_HANDLE, conIn)
			os.Stdin = os.NewFile(uintptr(conIn), "CONIN$")
		}
	}
}
