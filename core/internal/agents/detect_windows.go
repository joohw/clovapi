package agents

import (
	"path/filepath"

	"golang.org/x/sys/windows/registry"
)

func platformDirs(opts Options) []string {
	var dirs []string
	// Read persisted PATH on every scan so a tray process sees new installations.
	for _, item := range []struct {
		root registry.Key
		sub  string
	}{
		{registry.LOCAL_MACHINE, `SYSTEM\CurrentControlSet\Control\Session Manager\Environment`},
		{registry.CURRENT_USER, "Environment"},
	} {
		key, err := registry.OpenKey(item.root, item.sub, registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		value, _, err := key.GetStringValue("Path")
		key.Close()
		if err == nil {
			if expanded, err := registry.ExpandString(value); err == nil {
				value = expanded
			}
			dirs = append(dirs, filepath.SplitList(value)...)
		}
	}
	for key, rels := range map[string][]string{
		"APPDATA":      {"npm"},
		"LOCALAPPDATA": {"agy/bin", "pnpm", "Volta/bin", "cursor-agent", "Programs/Microsoft VS Code/bin", "Programs/Zed/bin", "Microsoft/WindowsApps", "fnm/aliases/default"},
		"ProgramFiles": {"Microsoft VS Code/bin", "nodejs"},
	} {
		if root := opts.EnvLookup(key); filepath.IsAbs(root) {
			for _, rel := range rels {
				dirs = append(dirs, filepath.Join(root, rel))
			}
		}
	}
	for _, root := range []string{opts.EnvLookup("LOCALAPPDATA"), opts.EnvLookup("ProgramFiles")} {
		if !filepath.IsAbs(root) {
			continue
		}
		for _, app := range []string{"antigravity", "ai.opencode.desktop", "OpenCode"} {
			dirs = append(dirs, filepath.Join(root, app), filepath.Join(root, "Programs", app))
		}
	}
	return dirs
}
