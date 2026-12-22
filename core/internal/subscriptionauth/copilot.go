package subscriptionauth

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/config"
)

// GitHub Copilot uses RFC 8628 device flow followed by a session token exchange.

type copilotCreds struct {
	GitHubToken  string
	CopilotToken string
	ExpiresAt    int64
	APIBaseURL   string
	Login        string
	DisplayName  string
	Email        string
	Plan         string
}

func loginCopilot(ctx context.Context, credentialPath string, onPrompt func(LoginPrompt)) (string, string, error) {
	form := url.Values{}
	form.Set("client_id", copilotClientID)
	form.Set("scope", copilotScope)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, copilotDeviceCodeURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", copilotUserAgent)

	var dc struct {
		DeviceCode              string `json:"device_code"`
		UserCode                string `json:"user_code"`
		VerificationURI         string `json:"verification_uri"`
		VerificationURIComplete string `json:"verification_uri_complete"`
		ExpiresIn               int    `json:"expires_in"`
		Interval                int    `json:"interval"`
	}
	if err := doJSON(req, &dc, "GitHub device code request failed"); err != nil {
		return "", "", err
	}
	if strings.TrimSpace(dc.DeviceCode) == "" || strings.TrimSpace(dc.UserCode) == "" {
		return "", "", fmt.Errorf("GitHub device authorization response missing device_code or user_code")
	}
	verifyURL := firstNonEmpty(dc.VerificationURIComplete, dc.VerificationURI, "https://github.com/login/device")
	userCode := strings.TrimSpace(dc.UserCode)
	if onPrompt != nil {
		onPrompt(LoginPrompt{AuthorizeURL: verifyURL, UserCode: userCode})
	}

	interval := dc.Interval
	if interval < 2 {
		interval = 5
	}
	githubToken, err := pollCopilotDeviceToken(ctx, dc.DeviceCode, interval)
	if err != nil {
		return verifyURL, userCode, err
	}

	exchangeCtx, exchangeCancel := context.WithTimeout(ctx, tokenExchangeTimeout)
	defer exchangeCancel()
	creds, err := exchangeCopilotSessionToken(exchangeCtx, githubToken)
	if err != nil {
		return verifyURL, userCode, err
	}
	enrichCopilotUser(exchangeCtx, &creds)
	if credentialPath = strings.TrimSpace(credentialPath); credentialPath == "" {
		credentialPath = copilotAuthPath()
	}
	if err := writeCopilotOAuthCredentials(credentialPath, creds); err != nil {
		return verifyURL, userCode, err
	}
	return verifyURL, userCode, nil
}

func pollCopilotDeviceToken(ctx context.Context, deviceCode string, intervalSec int) (string, error) {
	wait := time.Duration(intervalSec) * time.Second
	for {
		select {
		case <-ctx.Done():
			return "", errCallbackCancelled
		case <-time.After(wait):
		}

		form := url.Values{}
		form.Set("client_id", copilotClientID)
		form.Set("device_code", deviceCode)
		form.Set("grant_type", "urn:ietf:params:oauth:grant-type:device_code")
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, copilotAccessTokenURL, strings.NewReader(form.Encode()))
		if err != nil {
			return "", err
		}
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		req.Header.Set("Accept", "application/json")
		req.Header.Set("User-Agent", copilotUserAgent)

		var out struct {
			AccessToken      string `json:"access_token"`
			Error            string `json:"error"`
			ErrorDescription string `json:"error_description"`
		}
		if err := doJSON(req, &out, "GitHub OAuth polling failed"); err != nil {
			return "", err
		}
		if tok := strings.TrimSpace(out.AccessToken); tok != "" {
			return tok, nil
		}
		switch strings.TrimSpace(out.Error) {
		case "", "authorization_pending":
			continue
		case "slow_down":
			wait += 5 * time.Second
			continue
		default:
			return "", fmt.Errorf("GitHub authorization failed: %s", firstNonEmpty(out.ErrorDescription, out.Error))
		}
	}
}

func exchangeCopilotSessionToken(ctx context.Context, githubToken string) (copilotCreds, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, copilotTokenExchangeURL, nil)
	if err != nil {
		return copilotCreds{}, err
	}
	req.Header.Set("Authorization", "token "+strings.TrimSpace(githubToken))
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", copilotUserAgent)
	req.Header.Set("Editor-Version", copilotEditorVersion)
	req.Header.Set("Editor-Plugin-Version", copilotPluginVersion)

	resp, err := oauthHTTPClient.Do(req)
	if err != nil {
		return copilotCreds{}, formatOAuthHTTPError("Copilot token exchange failed", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return copilotCreds{}, fmt.Errorf("Copilot token exchange failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var out struct {
		Token     string `json:"token"`
		ExpiresAt int64  `json:"expires_at"`
		SKU       string `json:"sku"`
		Endpoints *struct {
			API string `json:"api"`
		} `json:"endpoints"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return copilotCreds{}, fmt.Errorf("Copilot token response invalid JSON: %w", err)
	}
	if strings.TrimSpace(out.Token) == "" {
		return copilotCreds{}, fmt.Errorf("Copilot subscription not active for this GitHub account")
	}
	expiresMs := time.Now().Add(25 * time.Minute).UnixMilli()
	if out.ExpiresAt > 0 {
		expiresMs = out.ExpiresAt*1000 - 2*60*1000
	}
	apiBase := copilotDefaultBaseURL
	if out.Endpoints != nil && strings.TrimSpace(out.Endpoints.API) != "" {
		apiBase = strings.TrimRight(strings.TrimSpace(out.Endpoints.API), "/")
	}
	return copilotCreds{
		GitHubToken:  strings.TrimSpace(githubToken),
		CopilotToken: strings.TrimSpace(out.Token),
		ExpiresAt:    expiresMs,
		APIBaseURL:   apiBase,
		Plan:         strings.TrimSpace(out.SKU),
	}, nil
}

// RefreshCopilotToken exchanges the durable GitHub OAuth token for a fresh
// short-lived Copilot session token and persists it to writePath.
func RefreshCopilotToken(ctx context.Context, githubToken, writePath string) (copilotToken, apiBaseURL string, expiresAt int64, ok bool) {
	gt := strings.TrimSpace(githubToken)
	if gt == "" {
		return "", "", 0, false
	}
	if strings.TrimSpace(writePath) == "" {
		writePath = copilotAuthPath()
	}
	creds, err := exchangeCopilotSessionToken(ctx, gt)
	if err != nil {
		return "", "", 0, false
	}
	if err := writeCopilotOAuthCredentials(writePath, creds); err != nil {
		return "", "", 0, false
	}
	return creds.CopilotToken, creds.APIBaseURL, creds.ExpiresAt, true
}

func enrichCopilotUser(ctx context.Context, creds *copilotCreds) {
	if creds == nil || strings.TrimSpace(creds.GitHubToken) == "" {
		return
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, copilotUserURL, nil)
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "token "+creds.GitHubToken)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", copilotUserAgent)
	var u struct {
		Login string `json:"login"`
		Name  string `json:"name"`
		Email string `json:"email"`
	}
	if doJSON(req, &u, "GitHub user request failed") == nil {
		creds.Login = strings.TrimSpace(u.Login)
		creds.DisplayName = firstNonEmpty(u.Name, u.Login)
		creds.Email = strings.TrimSpace(u.Email)
	}
}

func writeCopilotOAuthCredentials(path string, creds copilotCreds) error {
	var existing map[string]any
	if data, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(data, &existing)
	}
	doc := map[string]any{
		"github_token":  firstNonEmpty(creds.GitHubToken, stringFromMap(existing, "github_token")),
		"copilot_token": creds.CopilotToken,
		"expires_at":    creds.ExpiresAt,
		"api_base_url":  firstNonEmpty(creds.APIBaseURL, stringFromMap(existing, "api_base_url"), copilotDefaultBaseURL),
	}
	setFirst(doc, "login", creds.Login, stringFromMap(existing, "login"))
	setFirst(doc, "display_name", creds.DisplayName, stringFromMap(existing, "display_name"))
	setFirst(doc, "email", creds.Email, stringFromMap(existing, "email"))
	setFirst(doc, "plan", creds.Plan, stringFromMap(existing, "plan"))
	return writeJSON0600(path, doc)
}

func copilotAuthPath() string {
	if p, err := config.CopilotSubscriptionAuthPath(); err == nil {
		return p
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".config", "clovapi", "subscription", "copilot.json")
}
