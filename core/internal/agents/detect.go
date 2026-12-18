package agents

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

func isAgentInstalled(def agentDef, opts Options) bool {
	return commandPath(def, opts) != "" || def.ExtensionID != "" && hasExtension(opts.HomeDir, def.ExtensionID)
}

func commandPath(def agentDef, opts Options) string {
	for _, name := range def.BinaryNames {
		if path, err := opts.LookPath(name); err == nil && validCommand(name, path) {
			return path
		}
	}
	return ""
}

// Cursor also ships a code shim. Keep searching for a real VS Code installation.
func validCommand(name, path string) bool {
	return name != "code" || !strings.Contains(filepath.ToSlash(strings.ToLower(path)), "/cursor/")
}

func hasExtension(home, id string) bool {
	if !filepath.IsAbs(home) {
		return false
	}
	for _, editor := range []string{".vscode", ".vscode-insiders", ".cursor", ".vscode-oss", ".windsurf"} {
		root := filepath.Join(home, editor, "extensions")
		entries, err := os.ReadDir(root)
		if err != nil {
			continue
		}
		var obsolete map[string]bool
		if data, err := os.ReadFile(filepath.Join(root, ".obsolete")); err == nil {
			_ = json.Unmarshal(data, &obsolete)
		}
		for _, entry := range entries {
			name := entry.Name()
			if obsolete[name] || !strings.HasPrefix(strings.ToLower(name), id+"-") {
				continue
			}
			data, err := os.ReadFile(filepath.Join(root, name, "package.json"))
			var manifest struct{ Publisher, Name string }
			if err == nil && json.Unmarshal(data, &manifest) == nil && strings.EqualFold(manifest.Publisher+"."+manifest.Name, id) {
				return true
			}
		}
	}
	return false
}

// Build one search list per scan without changing the gateway's environment.
func newCommandLookup(opts Options) func(string) (string, error) {
	dirs := filepath.SplitList(opts.EnvLookup("PATH"))
	dirs = append(dirs, platformDirs(opts)...)
	for _, key := range []string{"PNPM_HOME", "NVM_SYMLINK", "FNM_MULTISHELL_PATH"} {
		dirs = append(dirs, opts.EnvLookup(key))
	}
	if filepath.IsAbs(opts.HomeDir) {
		for _, rel := range []string{".local/bin", ".bun/bin", ".volta/bin", ".npm-global/bin", ".local/share/pnpm", "Library/pnpm", ".local/share/fnm/aliases/default/bin", ".opencode/bin", ".cargo/bin"} {
			dirs = append(dirs, filepath.Join(opts.HomeDir, rel))
		}
		versions, _ := os.ReadDir(filepath.Join(opts.HomeDir, ".nvm", "versions", "node"))
		for _, v := range versions {
			if v.IsDir() && strings.HasPrefix(v.Name(), "v") {
				dirs = append(dirs, filepath.Join(opts.HomeDir, ".nvm", "versions", "node", v.Name(), "bin"))
			}
		}
	}
	seen := map[string]bool{}
	search := []string{}
	for _, dir := range dirs {
		if !filepath.IsAbs(dir) || strings.HasPrefix(dir, `\\`) {
			continue
		}
		key := filepath.Clean(dir)
		if runtime.GOOS == "windows" {
			key = strings.ToLower(key)
		}
		if seen[key] {
			continue
		}
		seen[key] = true
		if st, err := os.Stat(dir); err == nil && st.IsDir() {
			search = append(search, dir)
		}
	}
	suffixes := []string{""}
	if runtime.GOOS == "windows" {
		suffixes = []string{".exe", ".cmd", ".bat", ".com", ".ps1"}
	}
	return func(name string) (string, error) {
		for _, dir := range search {
			if !validCommand(name, dir+"/") {
				continue
			}
			for _, suffix := range suffixes {
				path := filepath.Join(dir, name+suffix)
				if info, err := os.Stat(path); err == nil && info.Mode().IsRegular() && (runtime.GOOS == "windows" || info.Mode()&0111 != 0) {
					return path, nil
				}
			}
		}
		return "", os.ErrNotExist
	}
}
