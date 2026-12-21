package tray

import (
	"context"
	_ "embed"
	"fmt"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/gogpu/systray"
)

//go:embed assets/icon.png
var iconPNG []byte

//go:embed assets/trayTemplate.png
var templatePNG []byte

type ProxySnapshot struct {
	Running bool
	Address string
}

type Options struct {
	ManageURL      string
	Changes        <-chan struct{}
	QueryProxy     func() ProxySnapshot
	OnStartProxy   func() error
	OnStopProxy    func() error
	OnRestartProxy func() error
	OnQuit         func()
}

// OpenBrowser opens url in the OS default browser without blocking.
func OpenBrowser(targetURL string) {
	u := strings.TrimSpace(targetURL)
	if u == "" {
		return
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", u)
	case "darwin":
		cmd = exec.Command("open", u)
	default:
		cmd = exec.Command("xdg-open", u)
	}
	_ = cmd.Start()
}

// Run displays the native system tray icon and pumps its OS event loop until
// ctx is cancelled or the user selects Quit.
func Run(ctx context.Context, opts Options) error {
	t := systray.New()
	if runtime.GOOS == "darwin" {
		t.SetTemplateIcon(templatePNG)
	} else {
		t.SetIcon(iconPNG)
	}
	t.SetTooltip("clovapi · " + strings.TrimPrefix(opts.ManageURL, "http://"))

	var mu sync.Mutex
	var quitOnce sync.Once
	triggerQuit := func() {
		quitOnce.Do(func() {
			if opts.Changes == nil {
				t.Remove()
			}
			if opts.OnQuit != nil {
				opts.OnQuit()
			}
		})
	}

	var rebuildMenu func()
	proxyAction := func(action func() error) func() {
		return func() {
			if action == nil {
				return
			}
			go func() {
				_ = action()
				if opts.Changes == nil {
					rebuildMenu()
				}
			}()
		}
	}
	rebuildMenu = func() {
		mu.Lock()
		defer mu.Unlock()

		snap := ProxySnapshot{}
		if opts.QueryProxy != nil {
			snap = opts.QueryProxy()
		}

		if opts.Changes != nil {
			if !snap.Running {
				t.Hide()
				return
			}
			t.Show()
		}

		statusLabel := "代理状态：已停止"
		if snap.Running {
			if snap.Address != "" {
				statusLabel = fmt.Sprintf("代理运行中 · %s", snap.Address)
			} else {
				statusLabel = "代理运行中"
			}
			t.SetTooltip(fmt.Sprintf("clovapi · 代理运行中 (%s)", snap.Address))
		} else {
			t.SetTooltip("clovapi · 代理已停止")
		}

		menu := systray.NewMenu()
		menu.Add("打开控制台 (Web UI)", func() {
			OpenBrowser(opts.ManageURL)
		})
		menu.AddSeparator()
		menu.Add(statusLabel, func() {
			OpenBrowser(opts.ManageURL)
		})
		if snap.Running {
			menu.Add("重启代理", proxyAction(opts.OnRestartProxy))
			menu.Add("停止代理", proxyAction(opts.OnStopProxy))
		} else {
			menu.Add("启动代理", proxyAction(opts.OnStartProxy))
		}
		menu.AddSeparator()
		menu.Add("退出 clovapi", triggerQuit)
		t.SetMenu(menu)
	}

	if runtime.GOOS == "windows" {
		t.OnDoubleClick(func() {
			OpenBrowser(opts.ManageURL)
		})
	} else {
		t.OnClick(func() {
			OpenBrowser(opts.ManageURL)
		})
	}

	rebuildMenu()
	if opts.Changes != nil {
		return runDesktopLoop(ctx, t, opts.Changes, rebuildMenu)
	}
	t.Show()

	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				quitOnce.Do(func() { t.Remove() })
				return
			case <-ticker.C:
				rebuildMenu()
			}
		}
	}()

	return t.Run()
}
