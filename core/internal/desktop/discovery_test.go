package desktop

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/discovery"
	"github.com/clovapi/switcher/internal/profile"
)

func TestImportLocalSourcesAndNonDestructiveRemoval(t *testing.T) {
	cfgDir := t.TempDir()
	config.SetDirOverride(cfgDir)
	t.Cleanup(func() { config.SetDirOverride("") })

	home := t.TempDir()
	claudeDir := filepath.Join(home, ".claude")
	if err := os.MkdirAll(claudeDir, 0o700); err != nil {
		t.Fatal(err)
	}
	nativeCreds := filepath.Join(claudeDir, ".credentials.json")
	if err := os.WriteFile(nativeCreds, []byte(`{
  "claudeAiOauth": {
    "accessToken": "sk-ant-oat-native",
    "refreshToken": "rt-native",
    "expiresAt": 9999999999999,
    "email": "alice@example.com",
    "subscriptionType": "Max"
  }
}`), 0o600); err != nil {
		t.Fatal(err)
	}

	opts := discovery.Options{
		HomeDir:          home,
		EnvLookup:        func(string) string { return "" },
		DisableLocalHTTP: true,
		ProxyPort:        27483,
	}

	scan := scanLocalSourcesWithOptions(opts)
	if !scan.OK || len(scan.Sources) != 1 {
		t.Fatalf("unexpected scan result: %+v", scan)
	}
	if scan.Sources[0].CredentialRef != nativeCreds {
		t.Fatalf("expected native cred ref %q, got %q", nativeCreds, scan.Sources[0].CredentialRef)
	}

	imported := importLocalSourcesWithOptions(nil, opts, false)
	if !imported.OK || imported.ImportedCount != 1 || len(imported.SubscriptionAccounts) != 1 {
		t.Fatalf("unexpected import result: %+v", imported)
	}
	if !imported.SubscriptionAccounts[0].NativeCredential {
		t.Fatalf("expected NativeCredential=true for reused external path")
	}

	// Removing the reused account from clovapi must NOT delete the native CLI credential file!
	saved := SaveProfiles(SaveInput{
		Profiles:             imported.Profiles,
		SubscriptionAccounts: []UISubscriptionAccount{},
	})
	if !saved.OK {
		t.Fatalf("SaveProfiles failed: %+v", saved)
	}
	if _, err := os.Stat(nativeCreds); err != nil {
		t.Fatalf("native credential file was deleted unexpectedly: %v", err)
	}

	// Meanwhile, removing an internal clovapi-managed subscription credential DOES delete it.
	subDir, err := config.SubscriptionDir()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(subDir, 0o700); err != nil {
		t.Fatal(err)
	}
	managedPath := filepath.Join(subDir, "claude-test.json")
	if err := os.WriteFile(managedPath, []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	removeSubscriptionCredential(profile.SubscriptionAccount{
		ID:            "managed-1",
		ProviderID:    "claude-code",
		CredentialRef: "subscription/claude-test.json",
	})
	if _, err := os.Stat(managedPath); !os.IsNotExist(err) {
		t.Fatalf("expected managed credential file to be removed, stat err = %v", err)
	}
}
