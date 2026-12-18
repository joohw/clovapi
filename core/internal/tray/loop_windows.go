package tray

import (
	"context"

	"github.com/gogpu/systray"
	"golang.org/x/sys/windows"
)

// Removing the icon does not end GetMessage. Wake the thread that created
// the window, and perform all native menu and icon updates on that thread.
func runDesktopLoop(ctx context.Context, t *systray.SystemTray, changes <-chan struct{}, refresh func()) error {
	defer t.Remove()
	thread := windows.GetCurrentThreadId()
	post := windows.NewLazySystemDLL("user32.dll").NewProc("PostThreadMessageW")
	const wmQuit = 0x0012
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	wake := make(chan struct{}, 1)
	go func() {
		for {
			select {
			case <-ctx.Done():
				post.Call(uintptr(thread), wmQuit, 0, 0)
				return
			case <-changes:
				select {
				case wake <- struct{}{}:
					post.Call(uintptr(thread), wmQuit, 0, 0)
				default:
				}
			}
		}
	}()
	for ctx.Err() == nil {
		if err := t.Run(); err != nil {
			return err
		}
		select {
		case <-wake:
			refresh()
		default:
			return nil
		}
	}
	return nil
}
