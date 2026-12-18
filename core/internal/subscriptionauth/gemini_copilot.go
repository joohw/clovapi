package subscriptionauth

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/clovapi/switcher/internal/config"
)

type geminiCreds struct {
	AccessToken  string
	RefreshToken string
	ExpiresAt    int64
	ProjectID    string
	Email        string
	DisplayName  string
	Plan         string
}

func resolveGeminiOAuthClient() (clientID, clientSecret string, err error) {
	id := strings.TrimSpace(os.Getenv("CLOVAPI_GEMINI_CLIENT_ID"))
	secret := strings.TrimSpace(os.Getenv("CLOVAPI_GEMINI_CLIENT_SECRET"))
	if id != "" && secret != "" {
		return id, secret, nil
	}
	if dID, dSecret := discoverLocalGeminiCLIClient(); dID != "" && dSecret != "" {
		return dID, dSecret, nil
	}
	return "", "", fmt.Errorf("Gemini OAuth client credentials not configured: install @google/gemini-cli or set CLOVAPI_GEMINI_CLIENT_ID and CLOVAPI_GEMINI_CLIENT_SECRET")
}

func discoverLocalGeminiCLIClient() (string, string) {
	var candidates []string
	var bundles []string
	if binPath, err := exec.LookPath("gemini"); err == nil {
		if resolved, err := filepath.EvalSymlinks(binPath); err == nil {
			binPath = resolved
		}
		dir := filepath.Dir(binPath)
		bundles = append(bundles, filepath.Join(dir, "node_modules", "@google", "gemini-cli", "bundle"))
		if filepath.Base(dir) == "bundle" {
			bundles = append(bundles, dir)
		}
		candidates = append(candidates,
			filepath.Join(dir, "node_modules", "@google", "gemini-cli-core", "dist", "src", "code_assist", "oauth2.js"),
			filepath.Join(dir, "..", "node_modules", "@google", "gemini-cli-core", "dist", "src", "code_assist", "oauth2.js"),
			filepath.Join(dir, "..", "lib", "node_modules", "@google", "gemini-cli", "node_modules", "@google", "gemini-cli-core", "dist", "src", "code_assist", "oauth2.js"),
		)
	}
	if appData := strings.TrimSpace(os.Getenv("APPDATA")); appData != "" {
		bundles = append(bundles, filepath.Join(appData, "npm", "node_modules", "@google", "gemini-cli", "bundle"))
		candidates = append(candidates,
			filepath.Join(appData, "npm", "node_modules", "@google", "gemini-cli", "node_modules", "@google", "gemini-cli-core", "dist", "src", "code_assist", "oauth2.js"),
			filepath.Join(appData, "npm", "node_modules", "@google", "gemini-cli-core", "dist", "src", "code_assist", "oauth2.js"),
		)
	}
	for _, dir := range bundles {
		files, _ := filepath.Glob(filepath.Join(dir, "chunk-*.js"))
		candidates = append(candidates, files...)
		candidates = append(candidates, filepath.Join(dir, "gemini.js"))
	}
	idRe := regexp.MustCompile(`\bOAUTH_CLIENT_ID\s*=\s*['"]([^'"]+)['"]`)
	secRe := regexp.MustCompile(`\bOAUTH_CLIENT_SECRET\s*=\s*['"]([^'"]+)['"]`)
	for _, p := range candidates {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		mID := idRe.FindSubmatch(data)
		mSec := secRe.FindSubmatch(data)
		if len(mID) == 2 && len(mSec) == 2 {
			return string(mID[1]), string(mSec[1])
		}
	}
	return "", ""
}

func loginGemini(ctx context.Context, credentialPath string, onAuthorizeURL func(string)) (string, error) {
	clientID, clientSecret, err := resolveGeminiOAuthClient()
	if err != nil {
		return "", err
	}
	pkce, err := generatePKCE()
	if err != nil {
		return "", err
	}
	state, err := randomHex(16)
	if err != nil {
		return "", err
	}
	server, err := startCallbackServer(ctx, callbackOptions{
		Provider:           ProviderGemini,
		Port:               0,
		AllowEphemeralPort: true,
		Path:               geminiCallbackPath,
		Validate: func(values url.Values) (callbackData, callbackError) {
			if msg := values.Get("error"); msg != "" {
				return callbackData{}, callbackError{Status: http.StatusBadRequest, Message: "Google authorization was not completed.", Details: msg}
			}
			if strings.TrimSpace(values.Get("state")) != state {
				return callbackData{}, callbackError{Status: http.StatusBadRequest, Message: "OAuth state does not match."}
			}
			code := strings.TrimSpace(values.Get("code"))
			if code == "" {
				return callbackData{}, callbackError{Status: http.StatusBadRequest, Message: "Missing authorization code."}
			}
			return callbackData{Code: code}, callbackError{}
		},
	})
	if err != nil {
		return "", err
	}
	defer server.Close()

	redirectURI := fmt.Sprintf("http://%s:%d%s", callbackHost, server.Port(), geminiCallbackPath)
	authURL := buildGeminiAuthorizeURL(clientID, pkce, state, redirectURI)
	if onAuthorizeURL != nil {
		onAuthorizeURL(authURL)
	}
	cb, err := server.Wait(ctx)
	if err != nil {
		return authURL, err
	}
	exchangeCtx, exchangeCancel := context.WithTimeout(ctx, tokenExchangeTimeout)
	defer exchangeCancel()
	creds, err := exchangeGeminiCode(exchangeCtx, clientID, clientSecret, cb.Code, pkce.Verifier, redirectURI)
	if err != nil {
		return authURL, err
	}
	enrichGeminiProfile(exchangeCtx, &creds)
	if credentialPath = strings.TrimSpace(credentialPath); credentialPath == "" {
		credentialPath = geminiAuthPath()
	}
	if err := writeGeminiOAuthCredentials(credentialPath, creds); err != nil {
		return authURL, err
	}
	return authURL, nil
}

func buildGeminiAuthorizeURL(clientID string, pkce pkcePair, state, redirectURI string) string {
	q := url.Values{}
	q.Set("client_id", clientID)
	q.Set("redirect_uri", redirectURI)
	q.Set("response_type", "code")
	q.Set("scope", geminiScopes)
	q.Set("code_challenge", pkce.Challenge)
	q.Set("code_challenge_method", "S256")
	q.Set("state", state)
	q.Set("access_type", "offline")
	q.Set("prompt", "consent")
	return geminiAuthorizeURL + "?" + q.Encode()
}

func exchangeGeminiCode(ctx context.Context, clientID, clientSecret, code, verifier, redirectURI string) (geminiCreds, error) {
	form := url.Values{}
	form.Set("grant_type", "authorization_code")
	form.Set("client_id", clientID)
	form.Set("client_secret", clientSecret)
	form.Set("code", code)
	form.Set("code_verifier", verifier)
	form.Set("redirect_uri", redirectURI)
	var out struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
	}
	if err := postForm(ctx, geminiTokenURL, form, &out); err != nil {
		return geminiCreds{}, err
	}
	if strings.TrimSpace(out.AccessToken) == "" {
		return geminiCreds{}, fmt.Errorf("Gemini token response is missing access_token")
	}
	expires := time.Now().Add(55 * time.Minute).UnixMilli()
	if out.ExpiresIn > 0 {
		expires = time.Now().Add(time.Duration(out.ExpiresIn)*time.Second - 2*time.Minute).UnixMilli()
	}
	return geminiCreds{
		AccessToken:  strings.TrimSpace(out.AccessToken),
		RefreshToken: strings.TrimSpace(out.RefreshToken),
		ExpiresAt:    expires,
	}, nil
}

// RefreshGeminiToken exchanges a Google refresh token for a fresh access token
// and persists it back to clovapi's own credential file.
func RefreshGeminiToken(ctx context.Context, refreshToken, writePath string) (access string, expiresAt int64, ok bool) {
	rt := strings.TrimSpace(refreshToken)
	if rt == "" {
		return "", 0, false
	}
	clientID, clientSecret, err := resolveGeminiOAuthClient()
	if err != nil {
		return "", 0, false
	}
	if strings.TrimSpace(writePath) == "" {
		writePath = geminiAuthPath()
	}
	form := url.Values{}
	form.Set("grant_type", "refresh_token")
	form.Set("client_id", clientID)
	form.Set("client_secret", clientSecret)
	form.Set("refresh_token", rt)
	var out struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
	}
	if err := postForm(ctx, geminiTokenURL, form, &out); err != nil || strings.TrimSpace(out.AccessToken) == "" {
		return "", 0, false
	}
	expires := time.Now().Add(55 * time.Minute).UnixMilli()
	if out.ExpiresIn > 0 {
		expires = time.Now().Add(time.Duration(out.ExpiresIn)*time.Second - 2*time.Minute).UnixMilli()
	}
	creds := geminiCreds{
		AccessToken:  strings.TrimSpace(out.AccessToken),
		RefreshToken: firstNonEmpty(out.RefreshToken, rt),
		ExpiresAt:    expires,
	}
	if err := writeGeminiOAuthCredentials(writePath, creds); err != nil {
		return "", 0, false
	}
	return creds.AccessToken, creds.ExpiresAt, true
}

func enrichGeminiProfile(ctx context.Context, creds *geminiCreds) {
	if creds == nil || strings.TrimSpace(creds.AccessToken) == "" {
		return
	}
	// Best-effort Google account email & display name
	if req, err := http.NewRequestWithContext(ctx, http.MethodGet, geminiUserInfoURL, nil); err == nil {
		req.Header.Set("Authorization", "Bearer "+creds.AccessToken)
		req.Header.Set("Accept", "application/json")
		var ui struct {
			Email string `json:"email"`
			Name  string `json:"name"`
		}
		if doJSON(req, &ui, "Google userinfo request failed") == nil {
			creds.Email = strings.TrimSpace(ui.Email)
			creds.DisplayName = strings.TrimSpace(ui.Name)
		}
	}

	// Discover Code Assist companion project ID & subscription tier
	loadReq := map[string]any{
		"cloudaicompanionProject": "",
		"metadata": map[string]string{
			"ideType":    "IDE_UNSPECIFIED",
			"platform":   "PLATFORM_UNSPECIFIED",
			"pluginType": "GEMINI",
		},
	}
	var loadResp struct {
		CloudAICompanionProject string `json:"cloudaicompanionProject"`
		CurrentTier             *struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"currentTier"`
		PaidTier *struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"paidTier"`
		AllowedTiers []struct {
			ID        string `json:"id"`
			IsDefault bool   `json:"isDefault"`
		} `json:"allowedTiers"`
	}
	if postAuthJSON(ctx, strings.TrimRight(geminiCodeAssistBaseURL, "/")+"/v1internal:loadCodeAssist", creds.AccessToken, loadReq, &loadResp) == nil {
		creds.ProjectID = strings.TrimSpace(loadResp.CloudAICompanionProject)
		if loadResp.PaidTier != nil {
			creds.Plan = firstNonEmpty(loadResp.PaidTier.Name, loadResp.PaidTier.ID)
		} else if loadResp.CurrentTier != nil {
			creds.Plan = firstNonEmpty(loadResp.CurrentTier.Name, loadResp.CurrentTier.ID)
		}
		if creds.ProjectID == "" && len(loadResp.AllowedTiers) > 0 {
			tierID := loadResp.AllowedTiers[0].ID
			for _, t := range loadResp.AllowedTiers {
				if t.IsDefault && strings.TrimSpace(t.ID) != "" {
					tierID = t.ID
					break
				}
			}
			if strings.TrimSpace(tierID) != "" {
				onboardReq := map[string]any{
					"tierId": tierID,
					"metadata": map[string]string{
						"ideType":    "IDE_UNSPECIFIED",
						"platform":   "PLATFORM_UNSPECIFIED",
						"pluginType": "GEMINI",
					},
				}
				var onboardResp struct {
					Response *struct {
						CloudAICompanionProject *struct {
							ID string `json:"id"`
						} `json:"cloudaicompanionProject"`
					} `json:"response"`
				}
				if postAuthJSON(ctx, strings.TrimRight(geminiCodeAssistBaseURL, "/")+"/v1internal:onboardUser", creds.AccessToken, onboardReq, &onboardResp) == nil &&
					onboardResp.Response != nil && onboardResp.Response.CloudAICompanionProject != nil {
					creds.ProjectID = strings.TrimSpace(onboardResp.Response.CloudAICompanionProject.ID)
				}
			}
		}
	}
}

func postAuthJSON(ctx context.Context, rawURL, bearer string, payload any, dest any) error {
	raw, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, rawURL, strings.NewReader(string(raw)))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(bearer))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	return doJSON(req, dest, "request failed")
}

func writeGeminiOAuthCredentials(path string, creds geminiCreds) error {
	var existing map[string]any
	if data, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(data, &existing)
	}
	doc := map[string]any{
		"access_token":  creds.AccessToken,
		"refresh_token": firstNonEmpty(creds.RefreshToken, stringFromMap(existing, "refresh_token")),
		"expiry_date":   creds.ExpiresAt,
	}
	setFirst(doc, "project_id", creds.ProjectID, stringFromMap(existing, "project_id"))
	setFirst(doc, "email", creds.Email, stringFromMap(existing, "email"))
	setFirst(doc, "display_name", creds.DisplayName, stringFromMap(existing, "display_name"))
	setFirst(doc, "plan", creds.Plan, stringFromMap(existing, "plan"))
	return writeJSON0600(path, doc)
}

func geminiAuthPath() string {
	if p, err := config.GeminiSubscriptionAuthPath(); err == nil {
		return p
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".config", "clovapi", "subscription", "gemini.json")
}

// --- GitHub Copilot (RFC 8628 Device Flow + /copilot_internal/v2/token) ---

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
