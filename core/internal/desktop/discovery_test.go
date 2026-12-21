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

func TestAutoSyncRespectsUserRemovalAndPrunesLoggedOutNativeAccount(t *testing.T) {
	cfgDir := t.TempDir()
	config.SetDirOverride(cfgDir)
	t.Cleanup(func() { config.SetDirOverride("") })

	home := t.TempDir()
	codexDir := filepath.Join(home, ".codex")
	if err := os.MkdirAll(codexDir, 0o700); err != nil {
		t.Fatal(err)
	}
	codexAuth := filepath.Join(codexDir, "auth.json")
	if err := os.WriteFile(codexAuth, []byte(`{
  "tokens": {
    "access_token": "codex-native-token",
    "account_id": "acct-native-1",
    "email": "dev@example.com",
    "plan": "pro"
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

	// 1. Automatic sync picks up native Codex CLI login without manual import.
	res := syncLocalSourcesWithOptions(opts, false)
	if !res.OK || res.ImportedCount != 1 || len(res.SubscriptionAccounts) != 1 {
		t.Fatalf("expected 1 auto-synced subscription account, got %+v", res)
	}

	// 2. User removes that account via SaveProfiles -> ReconcileAfterUserSave marks it ignored.
	managed := scanLocalSourcesWithOptions(opts)
	if len(managed.Sources) != 1 || managed.Sources[0].ManagedAccount != res.SubscriptionAccounts[0].ID {
		t.Fatal("expected a managed local subscription")
	}
	saved := saveProfilesWithOptions(SaveInput{
		IgnoreLocalSources:   []string{managed.Sources[0].ID},
		Profiles:             res.Profiles,
		SubscriptionAccounts: []UISubscriptionAccount{},
	}, opts)
	if !saved.OK {
		t.Fatalf("SaveProfiles failed: %+v", saved)
	}
	if _, err := os.Stat(codexAuth); err != nil {
		t.Fatalf("configuration-only removal must keep the original file: %v", err)
	}

	// 3. Subsequent automatic sync respects user's removal and does NOT re-add it.
	res2 := syncLocalSourcesWithOptions(opts, false)
	if res2.ImportedCount != 0 || len(res2.SubscriptionAccounts) != 0 {
		t.Fatalf("auto-sync should not re-add user-removed source: %+v", res2)
	}
	scan := scanLocalSourcesWithOptions(opts)
	if len(scan.Sources) != 1 || !scan.Sources[0].Ignored {
		t.Fatalf("expected source to be marked Ignored=true in scan: %+v", scan.Sources)
	}

	// 4. Explicit re-import by ID re-enables it.
	reEnabled := importLocalSourcesWithOptions([]string{scan.Sources[0].ID}, opts, false)
	if !reEnabled.OK || reEnabled.ImportedCount != 1 || len(reEnabled.SubscriptionAccounts) != 1 {
		t.Fatalf("explicit re-enable failed: %+v", reEnabled)
	}

	// 5. If the user signs out of the native CLI (auth.json deleted), auto-sync prunes the stale link.
	if err := os.Remove(codexAuth); err != nil {
		t.Fatal(err)
	}
	pruned := syncLocalSourcesWithOptions(opts, false)
	if !pruned.OK || len(pruned.SubscriptionAccounts) != 0 {
		t.Fatalf("expected missing native auth.json to prune account, got %+v", pruned)
	}
}

func TestDeleteManagedLocalFileAndIgnoreRecreatedSource(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })
	opts := discovery.Options{HomeDir: t.TempDir(), EnvLookup: func(string) string { return "" }, DisableLocalHTTP: true}
	path := filepath.Join(opts.HomeDir, ".local", "share", "opencode", "auth.json")
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	writeSource := func() {
		if err := os.WriteFile(path, []byte(`{"opencode-go":{"type":"api","key":"test-key-123456"}}`), 0600); err != nil {
			t.Fatal(err)
		}
	}
	writeSource()
	res := syncLocalSourcesWithOptions(opts, false)
	scan := scanLocalSourcesWithOptions(opts)
	if !res.OK || len(scan.Sources) != 1 || scan.Sources[0].ManagedVendor == "" {
		t.Fatal("expected one managed API source")
	}
	src := scan.Sources[0]
	var keep []UIVendor
	for _, v := range res.Profiles {
		if v.Name != src.ManagedVendor {
			keep = append(keep, v)
		}
	}
	saved := saveProfilesWithOptions(SaveInput{Profiles: keep, DeleteLocalSources: []string{src.ID}}, opts)
	if !saved.OK {
		t.Fatal(saved.Error)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("expected the now-empty local file to be removed")
	}
	writeSource()
	if sync := syncLocalSourcesWithOptions(opts, false); !sync.OK || sync.ImportedCount != 0 {
		t.Fatal("recreated source should remain ignored until manually imported")
	}
}

func TestSyncLocalSourcesRetriesEmptySubscriptionModels(t *testing.T) {
	cfgDir := t.TempDir()
	config.SetDirOverride(cfgDir)
	t.Cleanup(func() { config.SetDirOverride("") })

	home := t.TempDir()
	codexDir := filepath.Join(home, ".codex")
	if err := os.MkdirAll(codexDir, 0o700); err != nil {
		t.Fatal(err)
	}
	codexAuth := filepath.Join(codexDir, "auth.json")
	if err := os.WriteFile(codexAuth, []byte(`{
  "tokens": {
    "access_token": "tok-codex",
    "refresh_token": "ref-codex",
    "account_id": "acct-codex"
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

	// Import without syncing models so the existing subscription account has 0 models.
	initial := syncLocalSourcesWithOptions(opts, false)
	if !initial.OK || len(initial.SubscriptionAccounts) != 1 {
		t.Fatalf("expected 1 subscription account, got %+v", initial)
	}

	var calls []string
	origSync := syncVendorModels
	syncVendorModels = func(vendorName, credentialRef string) ListModelsResult {
		calls = append(calls, vendorName+"|"+credentialRef)
		return ListModelsResult{OK: true}
	}
	t.Cleanup(func() { syncVendorModels = origSync })

	// Second sync has no new accounts, but must still retry syncing empty subscription models.
	retried := syncLocalSourcesWithOptions(opts, true)
	if !retried.OK {
		t.Fatalf("syncLocalSourcesWithOptions failed: %+v", retried)
	}
	if len(calls) != 1 {
		t.Fatalf("expected 1 model sync call for empty subscription account, got %v", calls)
	}
}
