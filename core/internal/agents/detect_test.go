package agents

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func putDetectionFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0755); err != nil {
		t.Fatal(err)
	}
}

func TestCommandAliases(t *testing.T) {
	for id, cmd := range map[string]string{"cline": "cline", "kilocode": "kilo", "kimi-code": "kimi-code", "qoder": "qoder", "codebuddy": "cbc"} {
		def, ok := findAgentDef(id)
		opts := Options{LookPath: func(name string) (string, error) {
			if name == cmd {
				return name, nil
			}
			return "", os.ErrNotExist
		}}
		if !ok || !isAgentInstalled(def, opts) {
			t.Errorf("%s missed %s", id, cmd)
		}
	}
}

func TestCommandSearch(t *testing.T) {
	home := t.TempDir()
	shim := filepath.Join(home, "Cursor", "bin")
	real := filepath.Join(home, "vscode", "bin")
	suffix := ""
	if runtime.GOOS == "windows" {
		suffix = ".cmd"
	}
	putDetectionFile(t, filepath.Join(shim, "code"+suffix), "")
	putDetectionFile(t, filepath.Join(real, "code"+suffix), "")
	putDetectionFile(t, filepath.Join(home, ".local", "bin", "probe"+suffix), "")
	path := shim + string(os.PathListSeparator) + real
	opts := Options{HomeDir: home, EnvLookup: func(key string) string {
		if key == "PATH" {
			return path
		}
		return ""
	}}
	lookup := newCommandLookup(opts)
	if got, err := lookup("code"); err != nil || filepath.Dir(got) != real {
		t.Fatalf("resolved %q: %v", got, err)
	}
	if _, err := lookup("probe"); err != nil {
		t.Fatal(err)
	}
	path = filepath.Join(home, "new-path")
	putDetectionFile(t, filepath.Join(path, "added"+suffix), "")
	if _, err := newCommandLookup(opts)("added"); err != nil {
		t.Fatal(err)
	}
}

func TestExtensionDetection(t *testing.T) {
	for id, editor := range map[string]string{"cline": ".vscode", "roocode": ".cursor", "kilocode": ".vscode-insiders"} {
		home := t.TempDir()
		def, _ := findAgentDef(id)
		opts := Options{HomeDir: home, LookPath: func(string) (string, error) { return "", os.ErrNotExist }}
		root := filepath.Join(home, editor, "extensions")
		folder := def.ExtensionID + "-1.2.3"
		file := filepath.Join(root, folder, "package.json")
		putDetectionFile(t, file, `{"name":"other"}`)
		if isAgentInstalled(def, opts) {
			t.Fatal("accepted wrong manifest")
		}
		publisher, name, _ := strings.Cut(def.ExtensionID, ".")
		putDetectionFile(t, file, `{"publisher":"`+publisher+`","name":"`+name+`"}`)
		if !isAgentInstalled(def, opts) {
			t.Errorf("missed %s", id)
		}
		putDetectionFile(t, filepath.Join(root, ".obsolete"), `{"`+folder+`":true}`)
		if isAgentInstalled(def, opts) {
			t.Fatal("accepted uninstalled extension")
		}
	}
}

func BenchmarkLocalAgentDetection(b *testing.B) {
	for i := 0; i < b.N; i++ {
		opts := defaultOptions(Options{})
		for _, def := range supportedAgents {
			isAgentInstalled(def, opts)
		}
	}
}
