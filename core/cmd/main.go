package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/buildinfo"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/service"
	"github.com/clovapi/switcher/internal/syslog"
	"github.com/clovapi/switcher/internal/testclient"
	"github.com/clovapi/switcher/internal/tray"
)

func main() {
	if len(os.Args) == 1 && (runtime.GOOS == "windows" || runtime.GOOS == "darwin" || strings.HasPrefix(strings.ToLower(filepath.Base(os.Args[0])), "clovapi-tray")) {
		if manageRunning(service.DefaultManagePort) {
			tray.OpenBrowser(fmt.Sprintf("http://127.0.0.1:%d", service.DefaultManagePort))
			return
		}
		os.Args = []string{os.Args[0], "serve", "--tray"}
	} else {
		attachParentConsoleIfNeeded()
	}
	if err := newRoot().Execute(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func manageRunning(port int) bool {
	client := &http.Client{Timeout: 600 * time.Millisecond}
	req, err := http.NewRequest(http.MethodPost, fmt.Sprintf("http://127.0.0.1:%d/api/admin/info", port), strings.NewReader("{}"))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Clovapi-Admin", "1")
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func newRoot() *cobra.Command {
	root := &cobra.Command{
		Use:   "clovapi",
		Short: "Lightweight unified AI API gateway & provider manager",
		Long:  fmt.Sprintf("Unified local AI API gateway & provider manager\n\n%s", buildinfo.Display()),
		RunE: func(cmd *cobra.Command, args []string) error {
			return cmd.Help()
		},
		SilenceUsage:  true,
		SilenceErrors: true,
		PersistentPreRunE: func(cmd *cobra.Command, args []string) error {
			if shouldSkipAutoProxy(cmd) {
				return nil
			}
			return ensureProxyRunning()
		},
	}
	root.CompletionOptions.DisableDefaultCmd = true
	root.AddCommand(cmdServe(), cmdService(), cmdProfiles(), cmdProfilesGroup(), cmdSet(), cmdRemove(), cmdProxy(), cmdReset(), cmdAuth(), cmdDesktop(), cmdVersion(), cmdUpdate(), cmdHiddenProxyDaemon())
	return root
}

func cmdProfiles() *cobra.Command {
	c := &cobra.Command{
		Use:   "list",
		Short: "Show saved profiles",
		RunE: func(cmd *cobra.Command, args []string) error {
			s, err := profile.Load()
			if err != nil {
				return err
			}
			if len(s.List) > 0 {
				fmt.Println("Vendor          Kind           Models  Default model")
				fmt.Println("---------------+--------------+-------+----------------------")
				for _, p := range s.List {
					if !profile.IsAllowedUserVendorProfile(p) {
						continue
					}
					kindCol := strings.TrimSpace(p.Kind)
					if kindCol == "" {
						kindCol = "-"
					}
					modelCount := len(p.Models)
					defModel := truncate(p.Model, 20)
					if defModel == "" && modelCount > 0 {
						defModel = truncate(p.Models[0].ID, 20)
					}
					if defModel == "" {
						defModel = "-"
					}
					nm := truncate(p.Name, 15)
					fmt.Printf("%-15s %-14s %-7d %s\n", nm, kindCol, modelCount, defModel)
				}
			}
			return nil
		},
	}
	c.Aliases = []string{"ls"}
	return c
}

func cmdSet() *cobra.Command {
	var (
		name, styleStr, baseURL, apiKey, model string
	)
	c := &cobra.Command{
		Use:   "add",
		Short: "Save one API profile (flags or prompts); connectivity test before save",
		Long: "Writes one vendor model under profiles list (name, api_style, base URL, key, model).\n" +
			"Configure providers in profiles.json or the desktop app.",
		RunE: func(cmd *cobra.Command, args []string) error {
			sc := bufio.NewScanner(os.Stdin)
			name = strings.TrimSpace(name)
			if name == "" {
				fmt.Print("Profile name (required): ")
				if !sc.Scan() {
					return fmt.Errorf("read name: %w", sc.Err())
				}
				name = strings.TrimSpace(sc.Text())
			}
			if name == "" {
				return fmt.Errorf("name is required (pass --name or input it interactively)")
			}

			if strings.TrimSpace(styleStr) == "" {
				fmt.Printf("API style (%s): ", apiStyleChoices())
				if !sc.Scan() {
					return fmt.Errorf("read style: %w", sc.Err())
				}
				styleStr = strings.TrimSpace(sc.Text())
			}
			st, err := apistyle.Parse(styleStr)
			if err != nil {
				return err
			}

			if strings.TrimSpace(baseURL) == "" {
				fmt.Print("Base URL (e.g. https://your-gateway/v1): ")
				if !sc.Scan() {
					return fmt.Errorf("read base url: %w", sc.Err())
				}
				baseURL = strings.TrimSpace(sc.Text())
			}

			if strings.TrimSpace(apiKey) == "" {
				fmt.Print("API key: ")
				if !sc.Scan() {
					return fmt.Errorf("read api key: %w", sc.Err())
				}
				apiKey = strings.TrimSpace(sc.Text())
			}
			if strings.TrimSpace(apiKey) == "" {
				return fmt.Errorf("api key is required (pass --api-key or input it interactively)")
			}

			if strings.TrimSpace(model) == "" {
				fmt.Print("Default model (required): ")
				if !sc.Scan() {
					return fmt.Errorf("read model: %w", sc.Err())
				}
				model = strings.TrimSpace(sc.Text())
			}
			if strings.TrimSpace(model) == "" {
				return fmt.Errorf("model is required")
			}

			fmt.Println("Testing connectivity...")
			if err := testclient.Probe(st, baseURL, apiKey, model); err != nil {
				return fmt.Errorf("connectivity test failed: %w", err)
			}
			fmt.Println("OK")

			p := profile.Profile{
				Name:         name,
				Kind:         "api",
				ModelAdapter: "openai-compatible",
				APIStyle:     st,
				BaseURL:      baseURL,
				APIKey:       apiKey,
				Model:        model,
				Models: []profile.Model{{
					ID:       model,
					Label:    model,
					Model:    model,
					APIStyle: st,
				}},
			}
			existed := false
			if _, err := profile.WithLockedStore(func(s *profile.Store) (bool, error) {
				existed = s.Index(p.Name) >= 0
				s.Upsert(p)
				return true, nil
			}); err != nil {
				return err
			}
			if existed {
				fmt.Printf("Profile %q overwritten.\n", p.Name)
			} else {
				fmt.Printf("Profile %q saved.\n", p.Name)
			}
			return nil
		},
	}
	c.Flags().StringVar(&name, "name", "", "Profile name (required)")
	c.Flags().StringVar(&styleStr, "api-style", "", "API style: chat|responses|message|gemini|decision|gemini-decision|systemone (legacy aliases: openai-chat|openai-responses|claude|openai)")
	c.Flags().StringVar(&baseURL, "base-url", "", "Upstream base URL")
	c.Flags().StringVar(&apiKey, "api-key", "", "API key (or prompt)")
	c.Flags().StringVar(&model, "model", "", "Default model id (required; used for connectivity test)")
	c.Aliases = []string{"set", "new"}
	return c
}

func cmdRemove() *cobra.Command {
	c := &cobra.Command{
		Use:   "remove NAME",
		Short: "Remove one saved profile from the profiles list",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			removed := false
			if _, err := profile.WithLockedStore(func(s *profile.Store) (bool, error) {
				removed = s.Remove(args[0])
				if !removed {
					return false, nil
				}
				return true, nil
			}); err != nil {
				return err
			}
			if !removed {
				return fmt.Errorf("profile %q not found", args[0])
			}
			return nil
		},
	}
	c.Aliases = []string{"rm", "delete"}
	return c
}

func cmdReset() *cobra.Command {
	var yes bool
	c := &cobra.Command{
		Use:   "reset",
		Short: "Clear saved profiles in profiles.json",
		Long:  "Removes all profile rows from the clovapi state file.",
		RunE: func(cmd *cobra.Command, args []string) error {
			s, err := profile.Load()
			if err != nil {
				return err
			}
			if len(s.List) == 0 {
				fmt.Println("Nothing to reset (store is already empty).")
				return nil
			}
			if !yes {
				fmt.Printf("This will delete %d profile(s). Continue? [y/N]: ", len(s.List))
				sc := bufio.NewScanner(os.Stdin)
				if !sc.Scan() {
					return sc.Err()
				}
				line := strings.ToLower(strings.TrimSpace(sc.Text()))
				if line != "y" && line != "yes" {
					fmt.Println("Aborted.")
					return nil
				}
			}
			if err := profile.Reset(); err != nil {
				return err
			}
			fmt.Println("Reset complete: profiles.json cleared.")
			return nil
		},
	}
	c.Flags().BoolVarP(&yes, "yes", "y", false, "Skip confirmation prompt")
	return c
}

func cmdProxy() *cobra.Command {
	var host string
	var port int
	c := &cobra.Command{
		Use:   "proxy",
		Short: "Run and inspect the built-in unified local gateway",
		Long:  "The proxy is the headless unified gateway. It serves OpenAI (/v1/chat/completions, /v1/responses), Anthropic (/v1/messages), Gemini (/v1beta/models/...), and Decisions (/v1/decisions, /v1beta/decisions, /v1/systemone) on one local endpoint, and also supports /{providerId}/v1/... compatibility.",
	}
	start := &cobra.Command{
		Use:   "start",
		Short: "Start the local proxy in the background (no-op if already running)",
		RunE: func(cmd *cobra.Command, args []string) error {
			cfg, err := resolveProxyConfig(host, port)
			if err != nil {
				return err
			}
			return runProxyStart(cfg, true)
		},
	}
	start.Flags().StringVar(&host, "host", "", "Host to listen on (default from profiles.json proxy.host)")
	start.Flags().IntVar(&port, "port", 0, "Port to listen on (default from profiles.json proxy.port)")
	stop := &cobra.Command{
		Use:   "stop",
		Short: "Stop the background local proxy (graceful shutdown, then kill if needed)",
		RunE: func(cmd *cobra.Command, args []string) error {
			cfg, err := resolveProxyConfig(host, port)
			if err != nil {
				return err
			}
			return runProxyStop(cfg, true)
		},
	}
	stop.Flags().StringVar(&host, "host", "", "Host the proxy listens on (default from profiles.json proxy.host)")
	stop.Flags().IntVar(&port, "port", 0, "Port the proxy listens on (default from profiles.json proxy.port)")
	var statusJSON bool
	status := &cobra.Command{
		Use:   "status",
		Short: "Check whether the local proxy responds to /health",
		RunE: func(cmd *cobra.Command, args []string) error {
			cfg, err := resolveProxyConfig(host, port)
			if err != nil {
				return err
			}
			if statusJSON {
				return writeProxyStatusJSON(cfg, false)
			}
			snapshot := buildProxyStatusJSON(cfg, false)
			if snapshot.Error != "" && !snapshot.Running {
				return fmt.Errorf("proxy not reachable at %s: %s", snapshot.HealthURL, snapshot.Error)
			}
			fmt.Printf("%s status=%t %v\n", snapshot.HealthURL, snapshot.Running, snapshot.Body)
			if !snapshot.Running {
				return fmt.Errorf("proxy health check failed at %s", snapshot.HealthURL)
			}
			return nil
		},
	}
	status.Flags().StringVar(&host, "host", "", "Host the proxy listens on (default from profiles.json proxy.host)")
	status.Flags().IntVar(&port, "port", 0, "Port the proxy listens on (default from profiles.json proxy.port)")
	status.Flags().BoolVar(&statusJSON, "json", false, "Return JSON")
	var healthJSON bool
	health := &cobra.Command{
		Use:   "health",
		Short: "Probe local proxy /health (includes latency)",
		RunE: func(cmd *cobra.Command, args []string) error {
			cfg, err := resolveProxyConfig(host, port)
			if err != nil {
				return err
			}
			if healthJSON {
				return writeProxyStatusJSON(cfg, true)
			}
			snapshot := buildProxyStatusJSON(cfg, true)
			if snapshot.Running {
				fmt.Printf("proxy healthy at %s (%dms)\n", snapshot.HealthURL, snapshot.LatencyMs)
				return nil
			}
			if snapshot.Error != "" {
				return fmt.Errorf("proxy health failed at %s: %s", snapshot.HealthURL, snapshot.Error)
			}
			return fmt.Errorf("proxy health failed at %s", snapshot.HealthURL)
		},
	}
	health.Flags().StringVar(&host, "host", "", "Host the proxy listens on (default from profiles.json proxy.host)")
	health.Flags().IntVar(&port, "port", 0, "Port the proxy listens on (default from profiles.json proxy.port)")
	health.Flags().BoolVar(&healthJSON, "json", false, "Return JSON")
	config := &cobra.Command{
		Use:   "config",
		Short: "Print the proxy config from profiles.json",
		RunE: func(cmd *cobra.Command, args []string) error {
			s, err := profile.Load()
			if err != nil {
				return err
			}
			data, err := json.MarshalIndent(s.Proxy, "", "  ")
			if err != nil {
				return err
			}
			fmt.Println(string(data))
			return nil
		},
	}
	c.AddCommand(start, stop, status, health, config, cmdProxySyslogs())
	return c
}

func cmdProxySyslogs() *cobra.Command {
	var limit int
	var jsonOut bool
	var jsonPayload string
	var yes bool

	c := &cobra.Command{
		Use:   "syslogs",
		Short: "Read and append persisted system logs (SQLite)",
		Long:  "System logs are stored in ~/.config/clovapi/logs/system-logs.sqlite.",
	}

	listCmd := &cobra.Command{
		Use:   "list",
		Short: "List recent system log entries",
		RunE: func(cmd *cobra.Command, args []string) error {
			entries, err := syslog.List(limit)
			if err != nil {
				return err
			}
			if jsonOut {
				data, err := json.MarshalIndent(entries, "", "  ")
				if err != nil {
					return err
				}
				fmt.Println(string(data))
				return nil
			}
			if len(entries) == 0 {
				fmt.Println("(no system logs)")
				return nil
			}
			for _, entry := range entries {
				fmt.Println(syslog.FormatListLine(entry))
			}
			return nil
		},
	}
	listCmd.Flags().IntVar(&limit, "limit", syslog.DefaultListLimit, "Max entries to show (0 = all)")
	listCmd.Flags().BoolVar(&jsonOut, "json", false, "Output JSON")

	appendCmd := &cobra.Command{
		Use:   "append",
		Short: "Append one or more system log entries from JSON",
		Long:  "Pass JSON array via --json or stdin. Each item: {\"at\":\"...\",\"stream\":\"system\",\"message\":\"...\"}.",
		RunE: func(cmd *cobra.Command, args []string) error {
			raw := strings.TrimSpace(jsonPayload)
			if raw == "" {
				data, err := os.ReadFile("/dev/stdin")
				if err != nil {
					return err
				}
				raw = strings.TrimSpace(string(data))
			}
			if raw == "" {
				return fmt.Errorf("system log JSON payload is required")
			}
			var entries []syslog.Entry
			if err := json.Unmarshal([]byte(raw), &entries); err != nil {
				return err
			}
			if len(entries) == 0 {
				return nil
			}
			return syslog.Append(entries)
		},
	}
	appendCmd.Flags().StringVar(&jsonPayload, "json", "", "JSON array of system log entries")

	clearCmd := &cobra.Command{
		Use:   "clear",
		Short: "Clear persisted system logs",
		RunE: func(cmd *cobra.Command, args []string) error {
			if !yes {
				fmt.Print("Clear all persisted system logs? [y/N]: ")
				reader := bufio.NewReader(os.Stdin)
				line, err := reader.ReadString('\n')
				if err != nil {
					return err
				}
				line = strings.TrimSpace(strings.ToLower(line))
				if line != "y" && line != "yes" {
					fmt.Println("Aborted.")
					return nil
				}
			}
			if err := syslog.Clear(); err != nil {
				return err
			}
			fmt.Println("System logs cleared.")
			return nil
		},
	}
	clearCmd.Flags().BoolVarP(&yes, "yes", "y", false, "Skip confirmation prompt")

	logProfilesCmd := &cobra.Command{
		Use:    "log-profiles",
		Short:  "Write a system log entry summarizing current profiles.json",
		Hidden: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			s, err := profile.Load()
			if err != nil {
				return err
			}
			syslog.Write("system", s.LogSavedMessage())
			return nil
		},
	}

	c.AddCommand(listCmd, appendCmd, clearCmd, logProfilesCmd)
	return c
}

func apiStyleChoices() string {
	var o []string
	for _, s := range apistyle.All() {
		o = append(o, string(s))
	}
	return strings.Join(o, "|")
}

func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	if max <= 3 {
		return s[:max]
	}
	return s[:max-3] + "..."
}
