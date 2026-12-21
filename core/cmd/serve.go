package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/clovapi/switcher/internal/buildinfo"
	"github.com/clovapi/switcher/internal/desktop"
	"github.com/clovapi/switcher/internal/netproxy"
	"github.com/clovapi/switcher/internal/profile"
	coreproxy "github.com/clovapi/switcher/internal/proxy"
	"github.com/clovapi/switcher/internal/tray"
	"github.com/clovapi/switcher/internal/webadmin"
	"github.com/spf13/cobra"
)

// The management listener survives proxy stop/rebind. Only this controller's
// proxy operations are serialized; profiles and log reads remain independent.
type browserProxy struct {
	mu     sync.Mutex
	active profile.ProxyConfig
	// Desktop tray sessions own their proxy listener. Headless sessions use the detached daemon.
	changes chan struct{}
	server  *coreproxy.Server
	closed  bool
}

func (p *browserProxy) status() (any, error) {
	cfg := desktop.LoadProxyConfig()
	if !cfg.OK {
		return nil, fmt.Errorf("%s", cfg.Error)
	}
	status := buildProxyStatusJSON(p.active, true)
	// Resolve the default HTTPS route locally, without dialing or exposing credentials.
	target := &http.Request{URL: &url.URL{Scheme: "https", Host: "example.com"}}
	choice := (profile.ProxyConfig{OutboundDisabled: cfg.Proxy.OutboundDisabled, OutboundProxy: cfg.Proxy.OutboundProxy}).ResolveOutbound("", "")
	outbound, routeErr := netproxy.ForRequest(target, choice, cfg.Proxy.Port)
	var active *bool
	if routeErr == nil {
		active = new(bool)
		*active = outbound != nil
	}
	return struct {
		proxyStatusJSON
		Config          desktop.UIProxyConfig `json:"config"`
		URL             string                `json:"url"`
		DirectProviders int                   `json:"directProviders"`
		SystemProxy     *string               `json:"systemProxy,omitempty"`
		OutboundActive  *bool                 `json:"outboundActive,omitempty"`
	}{status, cfg.Proxy, status.HealthURL, cfg.DirectProviders, netproxy.SystemProxyAddress(), active}, nil
}
func (p *browserProxy) Status() (any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.status()
}
func (p *browserProxy) Start(port int, host string) (any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return nil, http.ErrServerClosed
	}
	cfg, err := resolveProxyConfig(host, port)
	if err != nil {
		return nil, err
	}
	if cfg.Port < 1 || cfg.Port > 65535 {
		return nil, fmt.Errorf("invalid proxy port")
	}
	if p.changes != nil {
		if err := p.startLocal(cfg); err != nil {
			return nil, err
		}
		return p.status()
	}
	if cfg.Host != p.active.Host || cfg.Port != p.active.Port {
		if running, _ := probeProxyHealth(p.active); running {
			if err := runProxyStop(p.active, false); err != nil {
				return nil, err
			}
		}
	}
	// Replace an earlier core when launching the browser build, as the former
	// dev desktop did. Never kill a listener that isn't a clovapi proxy.
	if running, body, _, _ := probeProxyHealthBody(cfg); running && body["version"] != buildinfo.Display() {
		if err := runProxyStop(cfg, false); err != nil {
			return nil, err
		}
	}
	if err := runProxyStart(cfg, false); err != nil {
		return nil, err
	}
	p.active = cfg
	return p.status()
}
func (p *browserProxy) Stop() (any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.changes != nil {
		if err := p.stopLocal(); err != nil {
			return nil, err
		}
	} else if err := runProxyStop(p.active, false); err != nil {
		return nil, err
	}
	return p.status()
}
func (p *browserProxy) Save(input desktop.UIProxyConfig) (any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if input.Port < 1 || input.Port > 65535 || strings.TrimSpace(input.Host) == "" {
		return nil, fmt.Errorf("proxy host and a port between 1 and 65535 required")
	}
	// Keep active unchanged until Start so a rebind stops the old address first.
	return desktop.SaveProxyConfig(input), nil
}

func (p *browserProxy) ActiveConfig() profile.ProxyConfig {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.active
}

func cmdServe() *cobra.Command {
	var port int
	var dev, noProxy, withTray, watchStdin, openBrowser bool
	c := &cobra.Command{
		Use:   "serve",
		Short: "Serve the browser management UI on localhost",
		RunE: func(cmd *cobra.Command, args []string) error {
			if port < 1 || port > 65535 {
				return fmt.Errorf("invalid management port")
			}
			cfg, err := resolveProxyConfig("", 0)
			if err != nil {
				return err
			}
			address := net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
			listener, err := listenManagement(address, port, dev)
			if err != nil {
				return fmt.Errorf("management address %s: %w", address, err)
			}
			if listener == nil {
				if openBrowser {
					tray.OpenBrowser("http://" + address)
				}
				return nil
			}
			defer listener.Close()
			desktop.SyncLocalSources()
			controller := &browserProxy{active: cfg}
			if withTray && (runtime.GOOS == "windows" || runtime.GOOS == "darwin") {
				unregister, err := registerTray(port)
				if err != nil {
					return err
				}
				defer unregister()
				controller.changes = make(chan struct{}, 1)
				defer controller.closeLocal()
			}
			admin := &webadmin.Server{Proxy: controller, Dev: dev || strings.HasPrefix(buildinfo.Display(), "dev"), Authorities: []string{address, "localhost:" + strconv.Itoa(port)}}
			if dev {
				admin.Authorities = append(admin.Authorities, "127.0.0.1:31873", "localhost:31873")
				ui := httputil.NewSingleHostReverseProxy(&url.URL{Scheme: "http", Host: "127.0.0.1:31873"})
				ui.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
					http.Error(w, "Vite development server unavailable. Run npm run dev:web from the repository root.", http.StatusBadGateway)
				}
				admin.DevUI = ui
			}
			defer admin.Close()
			ctx, stop := signal.NotifyContext(cmd.Context(), os.Interrupt, syscall.SIGTERM)
			defer stop()
			if !dev {
				defer watchUpgrade(stop)()
			}
			if dev && watchStdin {
				// The dev supervisor owns this pipe and closes it on reload or exit.
				go func() {
					var buf [1]byte
					for {
						if _, err := os.Stdin.Read(buf[:]); err != nil {
							stop()
							return
						}
					}
				}()
			}
			server := &http.Server{Handler: admin.Handler(), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second,
				BaseContext: func(net.Listener) context.Context { return ctx }}
			fmt.Printf("Clov API %s\nOpen http://%s in your browser.\n", buildinfo.Display(), address)
			if dev {
				fmt.Println("Development UI: Vite hot reload is enabled on this address.")
			}
			if !noProxy && cfg.Enabled {
				if _, err := controller.Start(0, ""); err != nil {
					fmt.Fprintf(os.Stderr, "Proxy startup failed (management remains available): %v\n", err)
				}
			}
			done := make(chan error, 1)
			go func() {
				done <- server.Serve(listener)
				stop()
			}()
			if openBrowser {
				tray.OpenBrowser("http://" + address)
			}
			desktop.StartBackgroundUpdateChecker(ctx)

			if withTray {
				trayErr := tray.Run(ctx, tray.Options{
					ManageURL: "http://" + address,
					Changes:   controller.changes,
					QueryProxy: func() tray.ProxySnapshot {
						if controller.changes != nil {
							return controller.localSnapshot()
						}
						cur := controller.ActiveConfig()
						if cur.Port <= 0 {
							cur = cfg
						}
						running, _ := probeProxyHealth(cur)
						host := strings.TrimSpace(cur.Host)
						switch strings.ToLower(host) {
						case "", "0.0.0.0", "::", "::ffff:0.0.0.0":
							host = "127.0.0.1"
						}
						return tray.ProxySnapshot{
							Running: running,
							Address: net.JoinHostPort(host, strconv.Itoa(cur.Port)),
						}
					},
					OnStartProxy: func() error {
						_, err := controller.Start(0, "")
						return err
					},
					OnStopProxy: func() error {
						_, err := controller.Stop()
						return err
					},
					OnRestartProxy: func() error {
						_, _ = controller.Stop()
						_, err := controller.Start(0, "")
						return err
					},
					OnQuit: func() {
						if controller.changes == nil {
							_, _ = controller.Stop()
						}
						stop()
					},
				})
				if controller.changes != nil {
					stop()
					if trayErr != nil {
						return fmt.Errorf("system tray: %w", trayErr)
					}
				} else if trayErr != nil && ctx.Err() == nil {
					fmt.Fprintf(os.Stderr, "System tray unavailable (continuing headless): %v\n", trayErr)
				}
			}

			select {
			case err := <-done:
				if err == http.ErrServerClosed {
					return nil
				}
				return err
			case <-ctx.Done():
				shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				defer cancel()
				return server.Shutdown(shutdown)
			}
		},
	}
	c.Flags().IntVar(&port, "port", 27484, "Local management port (independent of proxy port)")
	c.Flags().BoolVar(&dev, "dev", false, "Serve the Vite development UI with hot reload")
	c.Flags().BoolVar(&openBrowser, "open", false, "Open the management page in a browser")
	c.Flags().BoolVar(&watchStdin, "watch-stdin", false, "Exit when the development supervisor closes stdin")
	_ = c.Flags().MarkHidden("watch-stdin")
	c.Flags().BoolVar(&noProxy, "no-proxy", false, "Do not automatically start the proxy")
	c.Flags().BoolVar(&withTray, "tray", false, "Show lightweight system tray icon (minimize to tray)")
	return c
}
