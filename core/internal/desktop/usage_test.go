package desktop

import (
	"testing"

	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/usage"
)

func TestResolveVendorCredentialsFallsBackToModelConnection(t *testing.T) {
	baseURL, apiKey, template, err := resolveVendorCredentials(profile.Profile{
		Kind: "api",
		Models: []profile.Model{{
			BaseURL: "https://api.kimi.com/coding/v1",
			APIKey:  "sk-model",
		}},
	})
	if err != nil {
		t.Fatalf("resolveVendorCredentials() err = %v", err)
	}
	if baseURL != "https://api.kimi.com/coding/v1" || apiKey != "sk-model" {
		t.Fatalf("credentials = %q %q", baseURL, apiKey)
	}
	if template != usage.TemplateAuto {
		t.Fatalf("template = %q want %q", template, usage.TemplateAuto)
	}
}

func TestQuerySubscriptionVendorUsageRequiresLogin(t *testing.T) {
	profile.SetClaudeCredentialsPathOverride(t.TempDir() + "/missing-claude.json")
	t.Cleanup(func() { profile.SetClaudeCredentialsPathOverride("") })

	result := querySubscriptionVendorUsage(profile.Profile{
		Kind:                   "subscription",
		SubscriptionProviderID: "claude-code",
	})
	if result.Success {
		t.Fatal("expected usage query to fail without subscription credentials")
	}
	if result.Error != "subscription not logged in" {
		t.Fatalf("error = %q want %q", result.Error, "subscription not logged in")
	}
}

func TestVendorToUISetsUsageSupportedOnlyForBuiltinVendors(t *testing.T) {
	ds := vendorToUI(profile.Profile{
		Name:    "DeepSeek",
		Kind:    "api",
		BaseURL: "https://api.deepseek.com/v1",
		APIKey:  "sk-ds",
	})
	if !ds.UsageSupported {
		t.Fatalf("expected DeepSeek UsageSupported=true")
	}
	mm := vendorToUI(profile.Profile{
		Name:    "MiniMax Code",
		Kind:    "api",
		BaseURL: "https://api.minimaxi.com/anthropic",
		APIKey:  "sk-mm",
	})
	if !mm.UsageSupported {
		t.Fatalf("expected MiniMax Code UsageSupported=true")
	}
	custom := vendorToUI(profile.Profile{
		Name:    "OpenAI",
		Kind:    "api",
		BaseURL: "https://api.openai.com/v1",
		APIKey:  "sk-openai",
	})
	if custom.UsageSupported {
		t.Fatalf("expected OpenAI UsageSupported=false (no built-in balance endpoint)")
	}
}
