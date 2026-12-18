package profile

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/subscriptionauth"
)

const (
	anthropicOAuthBaseURL = "https://api.anthropic.com"
	codexBackendBaseURL   = "https://chatgpt.com/backend-api"
	geminiCodeAssistURL   = "https://cloudcode-pa.googleapis.com"
	copilotDefaultBaseURL = "https://api.githubcopilot.com"
)

var (
	claudeCredentialsPathOverride  string
	codexCredentialsPathOverride   string
	geminiCredentialsPathOverride  string
	copilotCredentialsPathOverride string
	claudeRefreshMu                sync.Mutex
	geminiRefreshMu                sync.Mutex
	copilotRefreshMu               sync.Mutex
)

// SetClaudeCredentialsPathOverride pins Claude OAuth file path (tests only).
func SetClaudeCredentialsPathOverride(path string) {
	claudeCredentialsPathOverride = strings.TrimSpace(path)
}

// SetCodexCredentialsPathOverride pins Codex OAuth file path (tests only).
func SetCodexCredentialsPathOverride(path string) {
	codexCredentialsPathOverride = strings.TrimSpace(path)
}

// SetGeminiCredentialsPathOverride pins Gemini OAuth file path (tests only).
func SetGeminiCredentialsPathOverride(path string) {
	geminiCredentialsPathOverride = strings.TrimSpace(path)
}

// SetCopilotCredentialsPathOverride pins Copilot OAuth file path (tests only).
func SetCopilotCredentialsPathOverride(path string) {
	copilotCredentialsPathOverride = strings.TrimSpace(path)
}

type subscriptionCredentials struct {
	BaseURL   string
	APIKey    string
	AccountID string
}

type claudeOAuthBlob struct {
	AccessToken      string  `json:"accessToken"`
	RefreshToken     string  `json:"refreshToken"`
	ExpiresAt        float64 `json:"expiresAt"`
	Email            string  `json:"email,omitempty"`
	DisplayName      string  `json:"displayName,omitempty"`
	SubscriptionType string  `json:"subscriptionType,omitempty"`
}

type claudeCredentialsFile struct {
	ClaudeAiOauth *claudeOAuthBlob `json:"claudeAiOauth"`
}

type codexTokensBlob struct {
	AccessToken string `json:"access_token"`
	AccessAlt   string `json:"accessToken"`
	IDToken     string `json:"id_token"`
	AccountID   string `json:"account_id"`
	Email       string `json:"email"`
	DisplayName string `json:"display_name"`
	Plan        string `json:"plan"`
}

type codexAuthFile struct {
	Email       string           `json:"email"`
	DisplayName string           `json:"display_name"`
	Tokens      *codexTokensBlob `json:"tokens"`
}

// claudeCredentialsPath returns clovapi's own Claude OAuth store. It is independent
// from Claude Code's ~/.claude/.credentials.json; clovapi never reads that file.
func claudeCredentialsPath() (string, error) {
	if claudeCredentialsPathOverride != "" {
		return claudeCredentialsPathOverride, nil
	}
	return config.ClaudeSubscriptionAuthPath()
}

type geminiAuthFile struct {
	AccessToken  string  `json:"access_token"`
	RefreshToken string  `json:"refresh_token"`
	ExpiresAt    float64 `json:"expiry_date"`
	ProjectID    string  `json:"project_id"`
	Email        string  `json:"email"`
	DisplayName  string  `json:"display_name"`
	Plan         string  `json:"plan"`
}

type copilotAuthFile struct {
	GitHubToken  string  `json:"github_token"`
	CopilotToken string  `json:"copilot_token"`
	ExpiresAt    float64 `json:"expires_at"`
	APIBaseURL   string  `json:"api_base_url"`
	Login        string  `json:"login"`
	DisplayName  string  `json:"display_name"`
	Email        string  `json:"email"`
	Plan         string  `json:"plan"`
}

func geminiAuthPath() (string, error) {
	if geminiCredentialsPathOverride != "" {
		return geminiCredentialsPathOverride, nil
	}
	return config.GeminiSubscriptionAuthPath()
}

func copilotAuthPath() (string, error) {
	if copilotCredentialsPathOverride != "" {
		return copilotCredentialsPathOverride, nil
	}
	return config.CopilotSubscriptionAuthPath()
}

func codexAuthPath() (string, error) {
	if codexCredentialsPathOverride != "" {
		return codexCredentialsPathOverride, nil
	}
	return config.CodexSubscriptionAuthPath()
}

func readJSONFile(path string, dest any) bool {
	data, err := os.ReadFile(path)
	if err != nil {
		return false
	}
	return json.Unmarshal(data, dest) == nil
}

func claudeSubscriptionCredentialsValid(oauth *claudeOAuthBlob) bool {
	if oauth == nil {
		return false
	}
	token := strings.TrimSpace(oauth.AccessToken)
	if token == "" {
		return false
	}
	expiresAt := oauth.ExpiresAt
	if expiresAt > 0 && float64(time.Now().UnixMilli()) > expiresAt {
		return false
	}
	return true
}

func loadClaudeSubscriptionCredentials() (subscriptionCredentials, bool) {
	path, err := claudeCredentialsPath()
	if err != nil {
		return subscriptionCredentials{}, false
	}
	return loadClaudeSubscriptionCredentialsFromPath(path)
}

func loadClaudeSubscriptionCredentialsFromPath(path string) (subscriptionCredentials, bool) {
	var raw claudeCredentialsFile
	if !readJSONFile(path, &raw) || raw.ClaudeAiOauth == nil {
		return subscriptionCredentials{}, false
	}
	if !claudeSubscriptionCredentialsValid(raw.ClaudeAiOauth) {
		fresh, ok := refreshClaudeCredentials(path, "")
		if !ok {
			return subscriptionCredentials{}, false
		}
		raw = fresh
	}
	if raw.ClaudeAiOauth == nil {
		return subscriptionCredentials{}, false
	}
	return subscriptionCredentials{
		BaseURL: anthropicOAuthBaseURL,
		APIKey:  strings.TrimSpace(raw.ClaudeAiOauth.AccessToken),
	}, true
}

func loadClaudeCredentialsDocument() (claudeCredentialsFile, bool) {
	path, err := claudeCredentialsPath()
	if err != nil {
		return claudeCredentialsFile{}, false
	}
	var raw claudeCredentialsFile
	if !readJSONFile(path, &raw) || raw.ClaudeAiOauth == nil {
		return claudeCredentialsFile{}, false
	}
	if claudeSubscriptionCredentialsValid(raw.ClaudeAiOauth) {
		return raw, true
	}
	// Access token expired: refresh using clovapi's own refresh token and persist
	// back to clovapi's own store. Claude Code's credentials are never touched.
	return refreshClaudeCredentials(path, "")
}

// refreshClaudeCredentials mints a fresh access token from the stored refresh token.
// It serializes concurrent refreshes and re-checks the store after acquiring the lock
// so a burst of expired-token reads only triggers a single network refresh.
func refreshClaudeCredentials(path, rejected string) (claudeCredentialsFile, bool) {
	claudeRefreshMu.Lock()
	defer claudeRefreshMu.Unlock()

	var current claudeCredentialsFile
	if !readJSONFile(path, &current) || current.ClaudeAiOauth == nil {
		return current, false
	}
	if claudeSubscriptionCredentialsValid(current.ClaudeAiOauth) && strings.TrimSpace(current.ClaudeAiOauth.AccessToken) != rejected {
		return current, true
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if _, _, ok := subscriptionauth.RefreshClaudeToken(ctx, current.ClaudeAiOauth.RefreshToken, path); !ok {
		return claudeCredentialsFile{}, false
	}

	var fresh claudeCredentialsFile
	if readJSONFile(path, &fresh) && claudeSubscriptionCredentialsValid(fresh.ClaudeAiOauth) {
		return fresh, true
	}
	return claudeCredentialsFile{}, false
}

// ClaudeAuthRoot returns the Claude OAuth document for desktop auth status.
func ClaudeAuthRoot() (map[string]any, bool) {
	raw, ok := loadClaudeCredentialsDocument()
	if !ok || raw.ClaudeAiOauth == nil {
		return nil, false
	}
	o := raw.ClaudeAiOauth
	out := map[string]any{
		"accessToken": strings.TrimSpace(o.AccessToken),
		"expiresAt":   o.ExpiresAt,
	}
	return map[string]any{"claudeAiOauth": out}, true
}

func codexSubscriptionCredentialsValid(tokens *codexTokensBlob) bool {
	if tokens == nil {
		return false
	}
	access := strings.TrimSpace(tokens.AccessToken)
	if access == "" {
		access = strings.TrimSpace(tokens.AccessAlt)
	}
	if access == "" {
		return false
	}
	return strings.TrimSpace(tokens.AccountID) != "" || codexAccountIDFromAccessToken(access) != ""
}

func loadCodexSubscriptionCredentials() (subscriptionCredentials, bool) {
	path, err := codexAuthPath()
	if err != nil {
		return subscriptionCredentials{}, false
	}
	return loadCodexSubscriptionCredentialsFromPath(path)
}

func loadCodexSubscriptionCredentialsFromPath(path string) (subscriptionCredentials, bool) {
	var raw codexAuthFile
	if !readJSONFile(path, &raw) || !codexSubscriptionCredentialsValid(raw.Tokens) {
		return subscriptionCredentials{}, false
	}
	access := strings.TrimSpace(raw.Tokens.AccessToken)
	if access == "" {
		access = strings.TrimSpace(raw.Tokens.AccessAlt)
	}
	accountID := strings.TrimSpace(raw.Tokens.AccountID)
	if accountID == "" {
		accountID = codexAccountIDFromAccessToken(access)
	}
	return subscriptionCredentials{
		BaseURL:   codexBackendBaseURL,
		APIKey:    access,
		AccountID: accountID,
	}, true
}

func geminiTokenValid(raw geminiAuthFile) bool {
	if strings.TrimSpace(raw.AccessToken) == "" {
		return false
	}
	if raw.ExpiresAt > 0 && float64(time.Now().UnixMilli()) > raw.ExpiresAt {
		return false
	}
	return true
}

func loadGeminiSubscriptionCredentials() (subscriptionCredentials, bool) {
	path, err := geminiAuthPath()
	if err != nil {
		return subscriptionCredentials{}, false
	}
	return loadGeminiSubscriptionCredentialsFromPath(path)
}

func loadGeminiSubscriptionCredentialsFromPath(path string) (subscriptionCredentials, bool) {
	return readGeminiCredentials(path, "")
}
func readGeminiCredentials(path, rejected string) (subscriptionCredentials, bool) {
	var raw geminiAuthFile
	if !readJSONFile(path, &raw) {
		return subscriptionCredentials{}, false
	}
	if !geminiTokenValid(raw) || strings.TrimSpace(raw.AccessToken) == rejected {
		if strings.TrimSpace(raw.RefreshToken) == "" {
			return subscriptionCredentials{}, false
		}
		geminiRefreshMu.Lock()
		var current geminiAuthFile
		if !readJSONFile(path, &current) {
			geminiRefreshMu.Unlock()
			return subscriptionCredentials{}, false
		}
		if geminiTokenValid(current) && strings.TrimSpace(current.AccessToken) != rejected {
			raw = current
		} else {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			_, _, ok := subscriptionauth.RefreshGeminiToken(ctx, current.RefreshToken, path)
			cancel()
			if !ok || !readJSONFile(path, &raw) || !geminiTokenValid(raw) {
				geminiRefreshMu.Unlock()
				return subscriptionCredentials{}, false
			}
		}
		geminiRefreshMu.Unlock()
	}
	return subscriptionCredentials{
		BaseURL:   geminiCodeAssistURL,
		APIKey:    strings.TrimSpace(raw.AccessToken),
		AccountID: strings.TrimSpace(raw.ProjectID),
	}, true
}

func copilotTokenValid(raw copilotAuthFile) bool {
	if strings.TrimSpace(raw.CopilotToken) == "" {
		return false
	}
	if raw.ExpiresAt > 0 && float64(time.Now().UnixMilli()) > raw.ExpiresAt {
		return false
	}
	return true
}

func loadCopilotSubscriptionCredentials() (subscriptionCredentials, bool) {
	path, err := copilotAuthPath()
	if err != nil {
		return subscriptionCredentials{}, false
	}
	return loadCopilotSubscriptionCredentialsFromPath(path)
}

func loadCopilotSubscriptionCredentialsFromPath(path string) (subscriptionCredentials, bool) {
	return readCopilotCredentials(path, "")
}
func readCopilotCredentials(path, rejected string) (subscriptionCredentials, bool) {
	var raw copilotAuthFile
	if !readJSONFile(path, &raw) {
		return subscriptionCredentials{}, false
	}
	if !copilotTokenValid(raw) || strings.TrimSpace(raw.CopilotToken) == rejected {
		if strings.TrimSpace(raw.GitHubToken) == "" {
			return subscriptionCredentials{}, false
		}
		copilotRefreshMu.Lock()
		var current copilotAuthFile
		if !readJSONFile(path, &current) {
			copilotRefreshMu.Unlock()
			return subscriptionCredentials{}, false
		}
		if copilotTokenValid(current) && strings.TrimSpace(current.CopilotToken) != rejected {
			raw = current
		} else {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			_, _, _, ok := subscriptionauth.RefreshCopilotToken(ctx, current.GitHubToken, path)
			cancel()
			if !ok || !readJSONFile(path, &raw) || !copilotTokenValid(raw) {
				copilotRefreshMu.Unlock()
				return subscriptionCredentials{}, false
			}
		}
		copilotRefreshMu.Unlock()
	}
	base := strings.TrimRight(strings.TrimSpace(raw.APIBaseURL), "/")
	if base == "" {
		base = copilotDefaultBaseURL
	}
	return subscriptionCredentials{
		BaseURL:   base,
		APIKey:    strings.TrimSpace(raw.CopilotToken),
		AccountID: strings.TrimSpace(raw.GitHubToken),
	}, true
}

func HydrateSubscriptionCredentials(p *Profile) {
	if p == nil || strings.ToLower(strings.TrimSpace(p.Kind)) != "subscription" {
		return
	}
	var creds subscriptionCredentials
	var ok bool
	switch strings.TrimSpace(p.SubscriptionProviderID) {
	case "claude-code":
		creds, ok = loadClaudeSubscriptionCredentials()
	case "codex":
		creds, ok = loadCodexSubscriptionCredentials()
	case "gemini-cli":
		creds, ok = loadGeminiSubscriptionCredentials()
	case "copilot":
		creds, ok = loadCopilotSubscriptionCredentials()
	default:
		return
	}
	if !ok {
		return
	}
	if strings.TrimSpace(p.BaseURL) == "" {
		p.BaseURL = creds.BaseURL
	}
	if strings.TrimSpace(p.APIKey) == "" {
		p.APIKey = creds.APIKey
	}
	if strings.TrimSpace(p.AccountID) == "" && strings.TrimSpace(creds.AccountID) != "" {
		p.AccountID = creds.AccountID
	}
}

func subscriptionCredentialPathFromRef(ref string, providerID string) (string, error) {
	value := strings.TrimSpace(ref)
	if value == "" {
		switch strings.TrimSpace(providerID) {
		case "claude-code":
			return claudeCredentialsPath()
		case "codex":
			return codexAuthPath()
		case "gemini-cli":
			return geminiAuthPath()
		case "copilot":
			return copilotAuthPath()
		}
	}
	if filepath.IsAbs(value) {
		return value, nil
	}
	dir, err := config.Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, value), nil
}

// RefreshRejectedSubscription returns credentials for the same account after an upstream rejection.
func RefreshRejectedSubscription(providerID, ref, rejected string) (string, string, bool) {
	if rejected == "" {
		return "", "", false
	}
	path, err := subscriptionCredentialPathFromRef(ref, providerID)
	if err != nil {
		return "", "", false
	}
	var c subscriptionCredentials
	var ok bool
	switch providerID {
	case "claude-code":
		raw, ok := refreshClaudeCredentials(path, rejected)
		if ok {
			return strings.TrimSpace(raw.ClaudeAiOauth.AccessToken), "", true
		}
	case "gemini-cli":
		c, ok = readGeminiCredentials(path, rejected)
	case "copilot":
		c, ok = readCopilotCredentials(path, rejected)
	}
	return c.APIKey, c.AccountID, ok
}

// HydrateSubscriptionAccountCredentials hydrates a subscription flat profile
// from a specific account credential reference.
func HydrateSubscriptionAccountCredentials(p *Profile, account SubscriptionAccount) {
	if p == nil || strings.ToLower(strings.TrimSpace(p.Kind)) != "subscription" {
		return
	}
	p.CredentialRef = account.CredentialRef
	path, err := subscriptionCredentialPathFromRef(account.CredentialRef, account.ProviderID)
	if err != nil {
		return
	}
	var creds subscriptionCredentials
	var ok bool
	switch strings.TrimSpace(account.ProviderID) {
	case "claude-code":
		creds, ok = loadClaudeSubscriptionCredentialsFromPath(path)
	case "codex":
		creds, ok = loadCodexSubscriptionCredentialsFromPath(path)
	case "gemini-cli":
		creds, ok = loadGeminiSubscriptionCredentialsFromPath(path)
	case "copilot":
		creds, ok = loadCopilotSubscriptionCredentialsFromPath(path)
	default:
		return
	}
	if !ok {
		return
	}
	p.BaseURL = creds.BaseURL
	p.APIKey = creds.APIKey
	p.AccountID = creds.AccountID
}

const (
	codexJWTAuthClaim    = "https://api.openai.com/auth"
	codexJWTProfileClaim = "https://api.openai.com/profile"
)

type SubscriptionAccountMeta struct {
	AccountName string
	Email       string
	Plan        string
}

// ResolveSubscriptionAccountMeta reads non-sensitive display metadata (name, email, plan)
// from an account's stored OAuth credential file without making network requests.
func ResolveSubscriptionAccountMeta(account SubscriptionAccount) SubscriptionAccountMeta {
	path, err := subscriptionCredentialPathFromRef(account.CredentialRef, account.ProviderID)
	if err != nil || strings.TrimSpace(path) == "" {
		return SubscriptionAccountMeta{}
	}
	switch strings.TrimSpace(account.ProviderID) {
	case "claude-code":
		var raw claudeCredentialsFile
		if !readJSONFile(path, &raw) || raw.ClaudeAiOauth == nil {
			return SubscriptionAccountMeta{}
		}
		email := strings.TrimSpace(raw.ClaudeAiOauth.Email)
		displayName := strings.TrimSpace(raw.ClaudeAiOauth.DisplayName)
		return SubscriptionAccountMeta{
			AccountName: firstNonEmpty(displayName, email),
			Email:       email,
			Plan:        strings.TrimSpace(raw.ClaudeAiOauth.SubscriptionType),
		}
	case "codex":
		var raw codexAuthFile
		if !readJSONFile(path, &raw) {
			return SubscriptionAccountMeta{}
		}
		var email, displayName, plan, access, idToken string
		email = strings.TrimSpace(raw.Email)
		displayName = strings.TrimSpace(raw.DisplayName)
		if raw.Tokens != nil {
			email = firstNonEmpty(raw.Tokens.Email, email)
			displayName = firstNonEmpty(raw.Tokens.DisplayName, displayName)
			plan = strings.TrimSpace(raw.Tokens.Plan)
			access = firstNonEmpty(raw.Tokens.AccessToken, raw.Tokens.AccessAlt)
			idToken = strings.TrimSpace(raw.Tokens.IDToken)
		}
		for _, token := range []string{idToken, access} {
			claims := parseJWTClaims(token)
			if claims == nil {
				continue
			}
			if email == "" {
				if v, ok := claims["email"].(string); ok {
					email = strings.TrimSpace(v)
				}
			}
			if email == "" {
				if prof, ok := claims[codexJWTProfileClaim].(map[string]any); ok {
					if v, ok := prof["email"].(string); ok {
						email = strings.TrimSpace(v)
					}
				}
			}
			if displayName == "" {
				for _, k := range []string{"name", "preferred_username"} {
					if v, ok := claims[k].(string); ok && strings.TrimSpace(v) != "" {
						displayName = strings.TrimSpace(v)
						break
					}
				}
			}
			if plan == "" {
				if auth, ok := claims[codexJWTAuthClaim].(map[string]any); ok {
					if v, ok := auth["chatgpt_plan_type"].(string); ok {
						plan = strings.TrimSpace(v)
					}
				}
			}
		}
		return SubscriptionAccountMeta{
			AccountName: firstNonEmpty(displayName, email),
			Email:       email,
			Plan:        plan,
		}
	case "gemini-cli":
		var raw geminiAuthFile
		if !readJSONFile(path, &raw) {
			return SubscriptionAccountMeta{}
		}
		return SubscriptionAccountMeta{
			AccountName: firstNonEmpty(raw.DisplayName, raw.Email),
			Email:       strings.TrimSpace(raw.Email),
			Plan:        strings.TrimSpace(raw.Plan),
		}
	case "copilot":
		var raw copilotAuthFile
		if !readJSONFile(path, &raw) {
			return SubscriptionAccountMeta{}
		}
		return SubscriptionAccountMeta{
			AccountName: firstNonEmpty(raw.DisplayName, raw.Login, raw.Email),
			Email:       strings.TrimSpace(raw.Email),
			Plan:        strings.TrimSpace(raw.Plan),
		}
	default:
		return SubscriptionAccountMeta{}
	}
}

func parseJWTClaims(token string) map[string]any {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) < 2 {
		return nil
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil
	}
	var claims map[string]any
	if json.Unmarshal(payload, &claims) != nil {
		return nil
	}
	return claims
}

func codexAccountIDFromAccessToken(accessToken string) string {
	claims := parseJWTClaims(accessToken)
	if claims == nil {
		return ""
	}
	auth, _ := claims[codexJWTAuthClaim].(map[string]any)
	if auth == nil {
		return ""
	}
	id, _ := auth["chatgpt_account_id"].(string)
	return strings.TrimSpace(id)
}
