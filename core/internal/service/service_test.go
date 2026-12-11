package service

import (
	"os"
	"path/filepath"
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
}
