package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"

	"github.com/spf13/cobra"

	"github.com/clovapi/switcher/internal/desktop"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/service"
)

func cmdService() *cobra.Command {
	var port int
	var binary string
	var jsonOut bool

	c := &cobra.Command{
		Use:   "service",
		Short: "Install and manage clovapi as an auto-starting user background service",
		Long: "Registers clovapi serve as a user-level background service that starts automatically on sign-in and restarts on failure:\n" +
			"  - Windows: Task Scheduler logon task (hidden, no console window)\n" +
			"  - macOS:   ~/Library/LaunchAgents/com.clovapi.service.plist\n" +
			"  - Linux:   ~/.config/systemd/user/clovapi.service",
	}

	printStatus := func(st service.Status) error {
		if jsonOut {
			enc := json.NewEncoder(os.Stdout)
			enc.SetIndent("", "  ")
			return enc.Encode(st)
		}
		fmt.Printf("platform:  %s\n", st.Platform)
		fmt.Printf("installed: %t\n", st.Installed)
		fmt.Printf("enabled:   %t\n", st.Enabled)
		fmt.Printf("running:   %t\n", st.Running)
		if st.BinaryPath != "" {
			fmt.Printf("binary:    %s\n", st.BinaryPath)
		}
		if st.ConfigPath != "" {
			fmt.Printf("config:    %s\n", st.ConfigPath)
		}
		if st.ManageURL != "" {
			fmt.Printf("console:   %s\n", st.ManageURL)
		}
		if st.Detail != "" {
			fmt.Printf("detail:    %s\n", st.Detail)
		}
		return nil
	}

	installCmd := &cobra.Command{
		Use:   "install",
		Short: "Install and start the auto-starting background service",
		RunE: func(cmd *cobra.Command, args []string) error {
			st, err := service.Install(service.InstallOptions{
				BinaryPath: strings.TrimSpace(binary),
				ManagePort: port,
			})
			if err != nil {
				return err
			}
			return printStatus(st)
		},
	}
	installCmd.Flags().IntVar(&port, "port", service.DefaultManagePort, "Management UI port")
	installCmd.Flags().StringVar(&binary, "binary", "", "clovapi binary path override")
	installCmd.Flags().BoolVar(&jsonOut, "json", false, "Print status as JSON")

	uninstallCmd := &cobra.Command{
		Use:   "uninstall",
		Short: "Stop and remove the auto-starting background service",
		RunE: func(cmd *cobra.Command, args []string) error {
			if cfg, err := resolveProxyConfig("", 0); err == nil {
				_ = runProxyStop(cfg, false)
			}
			st, err := service.Uninstall(port)
			if err != nil {
				return err
			}
			return printStatus(st)
		},
	}
	uninstallCmd.Flags().IntVar(&port, "port", service.DefaultManagePort, "Management UI port")
	uninstallCmd.Flags().BoolVar(&jsonOut, "json", false, "Print status as JSON")

	startCmd := &cobra.Command{
		Use:   "start",
		Short: "Start the installed background service",
		RunE: func(cmd *cobra.Command, args []string) error {
			st, err := service.Start(port)
			if err != nil {
				return err
			}
			return printStatus(st)
		},
	}
	startCmd.Flags().IntVar(&port, "port", service.DefaultManagePort, "Management UI port")
	startCmd.Flags().BoolVar(&jsonOut, "json", false, "Print status as JSON")

	stopCmd := &cobra.Command{
		Use:   "stop",
		Short: "Stop the installed background service and local proxy",
		RunE: func(cmd *cobra.Command, args []string) error {
			if cfg, err := resolveProxyConfig("", 0); err == nil {
				_ = runProxyStop(cfg, false)
			} else if load := desktop.LoadProxyConfig(); load.OK {
				_ = runProxyStop(profile.ProxyConfig{Host: load.Proxy.Host, Port: load.Proxy.Port}, false)
			}
			st, err := service.Stop(port)
			if err != nil {
				return err
			}
			return printStatus(st)
		},
	}
	stopCmd.Flags().IntVar(&port, "port", service.DefaultManagePort, "Management UI port")
	stopCmd.Flags().BoolVar(&jsonOut, "json", false, "Print status as JSON")

	restartCmd := &cobra.Command{
		Use:   "restart",
		Short: "Restart the installed background service",
		RunE: func(cmd *cobra.Command, args []string) error {
			if cfg, err := resolveProxyConfig("", 0); err == nil {
				_ = runProxyStop(cfg, false)
			}
			st, err := service.Restart(port)
			if err != nil {
				return err
			}
			return printStatus(st)
		},
	}
	restartCmd.Flags().IntVar(&port, "port", service.DefaultManagePort, "Management UI port")
	restartCmd.Flags().BoolVar(&jsonOut, "json", false, "Print status as JSON")

	statusCmd := &cobra.Command{
		Use:   "status",
		Short: "Show background service installation and running status",
		RunE: func(cmd *cobra.Command, args []string) error {
			st, err := service.QueryStatus(port)
			if err != nil {
				return err
			}
			return printStatus(st)
		},
	}
	statusCmd.Flags().IntVar(&port, "port", service.DefaultManagePort, "Management UI port")
	statusCmd.Flags().BoolVar(&jsonOut, "json", false, "Print status as JSON")

	c.AddCommand(installCmd, uninstallCmd, startCmd, stopCmd, restartCmd, statusCmd)
	return c
}
