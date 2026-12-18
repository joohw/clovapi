package agents

import (
	"path/filepath"
	"testing"
)

func TestWindowsDesktopPrograms(t *testing.T) {
	local := t.TempDir()
	opts := Options{HomeDir: t.TempDir(), EnvLookup: func(key string) string {
		if key == "LOCALAPPDATA" {
			return local
		}
		return ""
	}}
	for _, rel := range []string{"antigravity/Antigravity.exe", "ai.opencode.desktop/OpenCode.exe"} {
		putDetectionFile(t, filepath.Join(local, "Programs", rel), "")
	}
	opts = defaultOptions(opts)
	for _, name := range []string{"antigravity", "opencode"} {
		def, _ := findAgentDef(name)
		if !isAgentInstalled(def, opts) {
			t.Errorf("desktop app missed: %s", name)
		}
	}
}
