package discovery

import (
	"fmt"
	"os"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

type environmentKey interface {
	GetStringValue(string) (string, uint32, error)
	DeleteValue(string) error
}

// Only touch current-user values that still match the scanned process environment.
func matchesEnvironmentKey(key environmentKey, values map[string]string) bool {
	for name, expected := range values {
		value, _, err := key.GetStringValue(name)
		if err != nil || strings.TrimSpace(value) != expected {
			return false
		}
	}
	return len(values) > 0
}

func matchesUserEnvironment(values map[string]string) bool {
	key, err := registry.OpenKey(registry.CURRENT_USER, "Environment", registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer key.Close()
	return matchesEnvironmentKey(key, values)
}

func removeUserEnvironment(values map[string]string) error {
	key, err := registry.OpenKey(registry.CURRENT_USER, "Environment", registry.QUERY_VALUE|registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()
	if err := clearEnvironment(key, values); err != nil {
		return err
	}
	// Notify Explorer so processes started from it inherit the updated environment.
	section, _ := windows.UTF16PtrFromString("Environment")
	send := windows.NewLazySystemDLL("user32.dll").NewProc("SendMessageTimeoutW")
	const hwndBroadcast, wmSettingChange, abortIfHung = 0xffff, 0x001a, 0x0002
	send.Call(hwndBroadcast, wmSettingChange, 0, uintptr(unsafe.Pointer(section)), abortIfHung, 1000, 0)
	return nil
}

func clearEnvironment(key environmentKey, values map[string]string) error {
	if !matchesEnvironmentKey(key, values) {
		return fmt.Errorf("user environment changed; reopen the removal dialog")
	}
	for name, expected := range values {
		if strings.TrimSpace(os.Getenv(name)) != expected {
			return fmt.Errorf("%s changed; reopen the removal dialog", name)
		}
	}
	for name := range values {
		if err := key.DeleteValue(name); err != nil {
			return err
		}
		if err := os.Unsetenv(name); err != nil {
			return err
		}
	}
	return nil
}
