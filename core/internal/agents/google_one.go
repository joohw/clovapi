package agents

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/usage"
)

// GoogleOneStatus describes the current agy session. Google owns the sign-in,
// plan selection and credentials. A signed-in session alone proves no paid tier.
type GoogleOneStatus struct {
	State  string        `json:"state"`
	Email  string        `json:"email,omitempty"`
	Tiers  []usage.Tier  `json:"tiers,omitempty"`
	Models []GeminiModel `json:"models,omitempty"`
}

type GeminiModel = profile.GoogleOneModel

var agyEmail = regexp.MustCompile(`[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}`)
var geminiModelID = regexp.MustCompile(`^gemini-[a-z0-9][a-z0-9._-]{0,126}$`)

func agyPath(opts Options) string {
	path, err := opts.LookPath("agy")
	if err != nil || !filepath.IsAbs(path) {
		return ""
	}
	return path
}

// LoginGoogleOne delegates account selection and browser sign-in to agy.
func LoginGoogleOne() error {
	opts := defaultOptions(Options{})
	target := launchTarget{path: agyPath(opts), kind: "terminal", args: []string{"login"}}
	if target.path == "" {
		return fmt.Errorf("Antigravity CLI (agy) is not installed")
	}
	return startAgent(target, opts.HomeDir)
}

func CheckGoogleOne(ctx context.Context, details bool) (GoogleOneStatus, error) {
	opts := defaultOptions(Options{})
	path := agyPath(opts)
	return checkGoogleOne(ctx, path, opts.HomeDir, details)
}

func checkGoogleOne(ctx context.Context, path, dir string, details bool) (GoogleOneStatus, error) {
	if path == "" {
		return GoogleOneStatus{State: "missing"}, nil
	}
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	run := func(args ...string) ([]byte, error) {
		cmd := exec.CommandContext(ctx, path, args...)
		cmd.Dir = dir
		cmd.WaitDelay = time.Second
		hideCommandWindow(cmd)
		return cmd.Output()
	}
	out, err := run("login", "--status")
	status, err := parseAgyLogin(out, err)
	if err != nil || status.State != "signed-in" || !details {
		return status, err
	}
	// Both commands contact Google. Keep the results independent if only one
	// is available, without serializing their network round trips.
	var wg sync.WaitGroup
	wg.Go(func() {
		if data, err := run("models"); err == nil {
			status.Models = geminiModels(data)
		}
	})
	if out, err = run("usage", "--json"); err == nil {
		status.Tiers = geminiQuota(out)
	}
	wg.Wait()
	return status, nil
}

// agy models prints a tab-separated ID and display name per model. Keep
// distinct effort variants and exclude other model families on the same plan.
func geminiModels(data []byte) []GeminiModel {
	var models []GeminiModel
	seen := make(map[string]bool)
	for line := range strings.Lines(string(data)) {
		id, label, ok := strings.Cut(strings.TrimSpace(line), "\t")
		if !ok || !geminiModelID.MatchString(id) || seen[id] {
			continue
		}
		seen[id] = true
		models = append(models, GeminiModel{ID: id, Label: strings.TrimSpace(label)})
	}
	return models
}

func parseAgyLogin(out []byte, err error) (GoogleOneStatus, error) {
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		out = exit.Stderr
	}
	line := strings.ToLower(string(out))
	if err != nil {
		if exit != nil && exit.ExitCode() == 1 && strings.Contains(line, "not signed in") {
			return GoogleOneStatus{State: "signed-out"}, nil
		}
		if strings.Contains(line, "gemini_api_key") {
			return GoogleOneStatus{State: "other"}, nil
		}
		return GoogleOneStatus{}, fmt.Errorf("Could not check Antigravity CLI sign-in. Run agy login --status in a terminal.")
	}
	// Exit code zero also covers API keys and business accounts. Require a
	// personal account signed in via the CLI's Google OAuth flow.
	email := agyEmail.FindString(line)
	if !strings.Contains(line, "(google oauth)") || !(strings.HasSuffix(email, "@gmail.com") || strings.HasSuffix(email, "@googlemail.com")) {
		return GoogleOneStatus{State: "other"}, nil
	}
	return GoogleOneStatus{State: "signed-in", Email: email}, nil
}

// The CLI reports multiple model families and fractions remaining. Only expose
// the Gemini windows to the UI, using its normal percentage-used convention.
func geminiQuota(out []byte) []usage.Tier {
	var report struct {
		Status  string
		Command struct {
			Data struct {
				Groups []struct {
					Buckets []struct {
						ID        string
						Window    string
						Remaining *float64 `json:"remaining_fraction"`
						ResetTime string   `json:"reset_time"`
					}
				}
			}
		}
	}
	if json.Unmarshal(out, &report) != nil || report.Status != "SUCCESS" {
		return nil
	}
	var tiers []usage.Tier
	for _, group := range report.Command.Data.Groups {
		for _, b := range group.Buckets {
			if !strings.HasPrefix(b.ID, "gemini-") || b.Remaining == nil || *b.Remaining < 0 || *b.Remaining > 1 {
				continue
			}
			name := b.Window
			switch name {
			case "weekly":
				name = "weekly_limit"
			case "5h":
				name = "five_hour"
			}
			tiers = append(tiers, usage.Tier{Name: name, Utilization: (1 - *b.Remaining) * 100, ResetsAt: b.ResetTime})
		}
	}
	return tiers
}
