//go:build !windows && !darwin

package tray

import (
	"context"

	"github.com/gogpu/systray"
)

func runDesktopLoop(_ context.Context, t *systray.SystemTray, _ <-chan struct{}, _ func()) error {
	return t.Run()
}
