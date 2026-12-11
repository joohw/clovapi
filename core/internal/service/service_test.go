package service

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/clovapi/switcher/internal/config"
)

func TestResolveBinaryPathPrefersCliBinPath(t *testing.T) {
	dir := t.TempDir()
	config.SetDirOverride(dir)
	t.Cleanup(func() { config.SetDirOverride("") })

	binPath, err := config.CliBinPath()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(binPath), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(binPath, []byte("stub"), 0o700); err != nil {
		t.Fatal(err)
	}
	got, err := ResolveBinaryPath("")
	if err != nil {
		t.Fatal(err)
	}
	if got != binPath {
		t.Fatalf("ResolveBinaryPath() = %q, want %q", got, binPath)
	}
	_ = runtime.GOOS
}

func TestServiceDefinitionGenerators(t *testing.T) {
	if runtime.GOOS == "windows" {
		vbs := buildWindowsVBS(`C:\Users\me\AppData\Roaming\clovapi\bin\clovapi.exe`, 27484)
		if !strings.Contains(vbs, `serve --port 27484 --tray`) || !strings.Contains(vbs, `, 0, True`) {
			t.Fatalf("unexpected vbs: %s", vbs)
		}
		xmlText, err := buildWindowsTaskXML(`PC\me`, `C:\Users\me\clovapi-service.vbs`, `C:\Users\me\bin`)
		if err != nil {
			t.Fatal(err)
		}
		for _, want := range []string{
			`<LogonTrigger>`,
			`<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>`,
			`<RestartOnFailure>`,
			`<Command>wscript.exe</Command>`,
			`<LogonType>InteractiveToken</LogonType>`,
		} {
			if !strings.Contains(xmlText, want) {
				t.Fatalf("expected %q in task xml:\n%s", want, xmlText)
			}
		}
	}
}
