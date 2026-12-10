package profile

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func writeClaudeStore(t *testing.T, dir, body string) string {
	t.Helper()
	path := filepath.Join(dir, "claude.json")
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestLoadClaudeSubscriptionCredentialsValid(t *testing.T) {
	path := writeClaudeStore(t, t.TempDir(), `{
  "claudeAiOauth": {
    "accessToken": "sk-ant-oat-valid",
    "refreshToken": "rt",
    "expiresAt": 9999999999999
  }
}`)
	SetClaudeCredentialsPathOverride(path)
	t.Cleanup(func() { SetClaudeCredentialsPathOverride("") })

	creds, ok := loadClaudeSubscriptionCredentials()
	if !ok {
		t.Fatal("expected valid subscription credentials")
	}
	if creds.APIKey != "sk-ant-oat-valid" {
		t.Fatalf("unexpected api key: %q", creds.APIKey)
	}
	if creds.BaseURL != anthropicOAuthBaseURL {
		t.Fatalf("unexpected base url: %q", creds.BaseURL)
	}
}

func TestLoadClaudeSubscriptionCredentialsExpiredWithoutRefreshTokenFails(t *testing.T) {
	expired := time.Now().Add(-time.Hour).UnixMilli()
	path := writeClaudeStore(t, t.TempDir(), `{
  "claudeAiOauth": {
    "accessToken": "sk-ant-oat-expired",
    "expiresAt": `+itoa(expired)+`
  }
}`)
	SetClaudeCredentialsPathOverride(path)
	t.Cleanup(func() { SetClaudeCredentialsPathOverride("") })

	if _, ok := loadClaudeSubscriptionCredentials(); ok {
		t.Fatal("expired token without refresh token must not resolve")
	}
}

func TestLoadClaudeSubscriptionCredentialsMissingStoreFails(t *testing.T) {
	SetClaudeCredentialsPathOverride(filepath.Join(t.TempDir(), "does-not-exist.json"))
	t.Cleanup(func() { SetClaudeCredentialsPathOverride("") })

	if _, ok := loadClaudeSubscriptionCredentials(); ok {
		t.Fatal("missing clovapi store must not resolve")
	}
}

func TestLoadCodexSubscriptionCredentialsValid(t *testing.T) {
	path := filepath.Join(t.TempDir(), "codex.json")
	body := `{
  "auth_mode": "chatgpt",
  "tokens": {
    "access_token": "codex-access",
    "account_id": "acct-456"
  }
}`
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	SetCodexCredentialsPathOverride(path)
	t.Cleanup(func() { SetCodexCredentialsPathOverride("") })

	creds, ok := loadCodexSubscriptionCredentials()
	if !ok {
		t.Fatal("expected valid codex subscription credentials")
	}
	if creds.APIKey != "codex-access" {
		t.Fatalf("unexpected api key: %q", creds.APIKey)
	}
	if creds.AccountID != "acct-456" {
		t.Fatalf("unexpected account id: %q", creds.AccountID)
	}
	if creds.BaseURL != codexBackendBaseURL {
		t.Fatalf("unexpected base url: %q", creds.BaseURL)
	}
}

func itoa(v int64) string {
	neg := v < 0
	if neg {
		v = -v
	}
	if v == 0 {
		return "0"
	}
	var buf [20]byte
	i := len(buf)
	for v > 0 {
		i--
		buf[i] = byte('0' + v%10)
		v /= 10
	}
	if neg {
		i--
		buf[i] = '-'
	}
	return string(buf[i:])
}

func TestResolveSubscriptionAccountMeta(t *testing.T) {
	dir := t.TempDir()
	claudePath := filepath.Join(dir, "claude.json")
	if err := os.WriteFile(claudePath, []byte(`{
  "claudeAiOauth": {
    "accessToken": "sk-ant-oat",
    "displayName": "Alice",
    "email": "alice@example.com",
    "subscriptionType": "Max"
  }
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	meta := ResolveSubscriptionAccountMeta(SubscriptionAccount{
		ProviderID:    "claude-code",
		CredentialRef: claudePath,
	})
	if meta.AccountName != "Alice" || meta.Email != "alice@example.com" || meta.Plan != "Max" {
		t.Fatalf("unexpected claude meta: %+v", meta)
	}

	jwtPayload := base64.RawURLEncoding.EncodeToString([]byte(`{"https://api.openai.com/profile":{"email":"bob@example.com"},"https://api.openai.com/auth":{"chatgpt_account_id":"acct_1","chatgpt_plan_type":"plus"}}`))
	codexPath := filepath.Join(dir, "codex.json")
	if err := os.WriteFile(codexPath, []byte(`{
  "auth_mode": "chatgpt",
  "tokens": {
    "access_token": "hdr.`+jwtPayload+`.sig",
    "account_id": "acct_1"
  }
}`), 0o600); err != nil {
		t.Fatal(err)
	}
	codexMeta := ResolveSubscriptionAccountMeta(SubscriptionAccount{
		ProviderID:    "codex",
		CredentialRef: codexPath,
	})
	if codexMeta.AccountName != "bob@example.com" || codexMeta.Email != "bob@example.com" || codexMeta.Plan != "plus" {
		t.Fatalf("unexpected codex meta: %+v", codexMeta)
	}
}
