package tray

import (
	"context"
	"unsafe"

	"github.com/go-webgpu/goffi/ffi"
	"github.com/go-webgpu/goffi/types"
	"github.com/gogpu/systray"
)

// AppKit owns the status item on the main thread. Use the main dispatch
// queue for changes coming from HTTP handlers and signal cancellation.
func runDesktopLoop(ctx context.Context, t *systray.SystemTray, changes <-chan struct{}, refresh func()) error {
	lib, err := ffi.LoadLibrary("/usr/lib/libSystem.B.dylib")
	if err != nil {
		return err
	}
	queue, err := ffi.GetSymbol(lib, "_dispatch_main_q")
	if err != nil {
		return err
	}
	dispatch, err := ffi.GetSymbol(lib, "dispatch_async_f")
	if err != nil {
		return err
	}
	var call types.CallInterface
	ptr := types.PointerTypeDescriptor
	if err := ffi.PrepareCallInterface(&call, types.DefaultCall, types.VoidTypeDescriptor, []*types.TypeDescriptor{ptr, ptr, ptr}); err != nil {
		return err
	}
	removed := false
	callback := ffi.NewCallback(func(_ uintptr) uintptr {
		if !removed {
			if ctx.Err() != nil {
				removed = true
				t.Remove()
			} else {
				refresh()
			}
		}
		return 0
	})
	done := make(chan struct{})
	defer close(done)
	go func() {
		var arg uintptr
		for {
			select {
			case <-done:
				return
			case <-changes:
			case <-ctx.Done():
			}
			stopping := ctx.Err() != nil
			_ = ffi.CallFunction(&call, dispatch, nil, []unsafe.Pointer{unsafe.Pointer(&queue), unsafe.Pointer(&arg), unsafe.Pointer(&callback)})
			if stopping {
				return
			}
		}
	}()
	return t.Run()
}
