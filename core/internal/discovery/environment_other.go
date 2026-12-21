//go:build !windows

package discovery

import "fmt"

// A child process cannot change its parent shell's configuration.
func matchesUserEnvironment(map[string]string) bool { return false }

func removeUserEnvironment(map[string]string) error {
	return fmt.Errorf("persistent environment removal is unavailable on this platform")
}
