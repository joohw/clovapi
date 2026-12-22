package profile

import (
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
	"github.com/clovapi/switcher/internal/provider"
)

func TestRetireGeminiPreservesOtherProvidersAndRoutes(t *testing.T) {
	const endpoint = "https://generativelanguage.googleapis.com/v1beta"
	retired := DerivedRouteBackendID("subscription", "old", "gemini-cli", "model")
	retiredAPI := DerivedRouteBackendID("api", "acc", "google-gemini", "model")
	keep := DerivedRouteBackendID("api", "acc", "relay", "gemini-model")
	s := NormalizeDesktopStore(&Store{
		List: []Profile{
			{Kind: "subscription", Name: "Gemini Subscription", SubscriptionProviderID: "gemini-cli"},
			{Kind: "api", Name: "Google Gemini", BaseURL: endpoint},
			{Kind: "api", Name: "Relay", APIStyle: apistyle.Gemini, BaseURL: "https://relay.example"},
		},
		Subscriptions: []SubscriptionAccount{{ID: "old", ProviderID: "gemini-cli"}, {ID: "keep", ProviderID: "codex"}},
		RouteBackends: []RouteBackend{{ID: retired}, {ID: keep}, {ID: retiredAPI}},
		Routes:        []SmartRoute{{ProviderID: "gemini-cli"}, {BackendIDs: []string{retired, keep}}},
		RoutingGroups: []RoutingGroup{{ID: "test", Pick: "old", Members: []RoutingGroupMember{
			{ID: "old", ProviderID: "gemini-cli", ModelID: "model"},
			{ID: "api", ProviderID: "google-gemini", ModelID: "model"},
			{ID: "keep", ProviderID: "relay", ModelID: "gemini-model"},
		}}},
	})
	if s.Index("Gemini Subscription") >= 0 || s.Index("Google Gemini") >= 0 || s.Index("Relay") < 0 ||
		len(s.Subscriptions) != 1 || s.Subscriptions[0].ID != "keep" {
		t.Fatal("incorrect provider or subscription cleanup")
	}
	g := s.RoutingGroups[0]
	if g.Pick != "" || len(g.Members) != 1 || g.Members[0].ID != "keep" ||
		len(s.RouteBackends) != 1 || s.RouteBackends[0].ID != keep ||
		len(s.Routes) != 1 || len(s.Routes[0].BackendIDs) != 1 || s.Routes[0].BackendIDs[0] != keep {
		t.Fatal("incorrect route cleanup")
	}
	mixed := Profile{Kind: "api", Name: "Google Gemini", BaseURL: endpoint,
		Accounts: []APIAccount{{BaseURL: endpoint}, {BaseURL: "https://relay.example"}}}
	if isLegacyGeminiPreset(mixed) {
		t.Fatal("should preserve mixed custom endpoints")
	}
}

func TestMergeVendorModelsRefreshesRawIDLabel(t *testing.T) {
	merged := MergeVendorModels([]Model{
		{
			ID:       "claude-opus-4-8",
			Label:    "claude-opus-4-8",
			Model:    "claude-opus-4-8",
			APIStyle: apistyle.Claude,
		},
	}, []Model{
		{
			ID:       "claude-opus-4-8",
			Label:    "Claude Opus 4.8",
			Model:    "claude-opus-4-8",
			APIStyle: apistyle.Claude,
		},
	})
	if len(merged) != 1 {
		t.Fatalf("expected 1 merged model, got %d", len(merged))
	}
	if merged[0].Label != "Claude Opus 4.8" {
		t.Fatalf("expected refreshed label, got %q", merged[0].Label)
	}
}

func TestReplaceVendorModelsDropsMissingModels(t *testing.T) {
	replaced := ReplaceVendorModels([]Model{{
		ID:    "current",
		Label: "Current",
		Model: "current",
	}})
	if len(replaced) != 1 || replaced[0].ID != "current" {
		t.Fatalf("replaced models = %+v", replaced)
	}
}

func TestEnsureDefaultSubscriptionAccountsAddsCompatibilityAccounts(t *testing.T) {
	store := &Store{
		Version: StoreVersion,
		List: []Profile{
			{
				Name:                   provider.CodexVendorName,
				Kind:                   "subscription",
				SubscriptionProviderID: provider.CodexProviderID,
				Models: []Model{{
					ID:    "gpt-5",
					Model: "gpt-5",
				}},
			},
			{
				Name:                   provider.ClaudeCodeVendorName,
				Kind:                   "subscription",
				SubscriptionProviderID: provider.ClaudeCodeProviderID,
				Models: []Model{{
					ID:    "claude-sonnet",
					Model: "claude-sonnet",
				}},
			},
		},
	}

	if !EnsureDefaultSubscriptionAccounts(store) {
		t.Fatal("expected compatibility accounts to be added")
	}
	if len(store.Subscriptions) != 2 {
		t.Fatalf("subscriptions len = %d, want 2", len(store.Subscriptions))
	}
	if store.Subscriptions[0].ID != DefaultCodexSubscriptionAccountID {
		t.Fatalf("first account id = %q", store.Subscriptions[0].ID)
	}
	if store.Subscriptions[1].ID != DefaultClaudeSubscriptionAccountID {
		t.Fatalf("second account id = %q", store.Subscriptions[1].ID)
	}
	if EnsureDefaultSubscriptionAccounts(store) {
		t.Fatal("second ensure should not modify store")
	}
}

func TestEnsureDefaultSubscriptionAccountsSkipsEmptySubscriptionVendors(t *testing.T) {
	store := &Store{
		Version: StoreVersion,
		List: []Profile{{
			Name:                   provider.CodexVendorName,
			Kind:                   "subscription",
			SubscriptionProviderID: provider.CodexProviderID,
			Models: []Model{{
				ID:    "default",
				Model: "default",
			}},
		}},
	}
	if EnsureDefaultSubscriptionAccounts(store) {
		t.Fatal("empty/placeholder subscription vendor should not add compatibility account")
	}
	if len(store.Subscriptions) != 0 {
		t.Fatalf("subscriptions len = %d, want 0", len(store.Subscriptions))
	}
}

func TestEnsureDefaultSubscriptionAccountsPrunesEmptyDefaultAccounts(t *testing.T) {
	store := &Store{
		Version: StoreVersion,
		List: []Profile{{
			Name:                   provider.CodexVendorName,
			Kind:                   "subscription",
			SubscriptionProviderID: provider.CodexProviderID,
		}},
		Subscriptions: []SubscriptionAccount{{
			ID:         DefaultCodexSubscriptionAccountID,
			ProviderID: provider.CodexProviderID,
			Label:      provider.CodexVendorName,
		}},
	}
	if !EnsureDefaultSubscriptionAccounts(store) {
		t.Fatal("expected stale default account to be pruned")
	}
	if len(store.Subscriptions) != 0 {
		t.Fatalf("subscriptions len = %d, want 0", len(store.Subscriptions))
	}
}

func TestDerivedRouteBackendsIncludesProfileAndSubscriptionAccountModels(t *testing.T) {
	enabled := true
	store := &Store{
		Version: StoreVersion,
		List: []Profile{
			{
				Name:         CustomAPIProfileName,
				Kind:         "api",
				ModelAdapter: "manual",
				Models: []Model{{
					ID:       "gpt-5.5",
					Model:    "gpt-5.5",
					APIStyle: apistyle.OpenAIResponses,
				}},
			},
		},
		Subscriptions: []SubscriptionAccount{{
			ID:         "codex-team",
			ProviderID: provider.CodexProviderID,
			Label:      "Codex Team",
			Models: []Model{{
				ID:       "gpt-5.5",
				Model:    "gpt-5.5",
				APIStyle: apistyle.OpenAIResponses,
			}},
		}},
		RouteBackends: []RouteBackend{{
			ID:       "subscription__codex-team__codex__gpt-5.5",
			Enabled:  &enabled,
			Priority: 10,
			Weight:   2,
		}},
	}

	backends := store.DerivedRouteBackends()
	if len(backends) != 2 {
		t.Fatalf("backends len = %d, want 2: %+v", len(backends), backends)
	}
	gotSubscription := backends[0]
	if gotSubscription.SourceType != "subscription" ||
		gotSubscription.SourceID != "codex-team" ||
		gotSubscription.Priority != 10 ||
		gotSubscription.Weight != 2 {
		t.Fatalf("subscription backend = %+v", gotSubscription)
	}
	gotAPI := backends[1]
	if gotAPI.SourceType != "api" ||
		gotAPI.ProviderID != provider.CustomAPIProviderID ||
		gotAPI.Priority != 100 ||
		gotAPI.Weight != 1 {
		t.Fatalf("api backend = %+v", gotAPI)
	}
}

func TestDerivedRouteBackendsSkipsCompatibilityVendorWhenAccountExists(t *testing.T) {
	model := Model{
		ID:       "gpt-5.5",
		Label:    "GPT-5.5",
		Model:    "gpt-5.5",
		APIStyle: apistyle.OpenAIResponses,
	}
	store := &Store{
		Version: StoreVersion,
		List: []Profile{{
			Name:                   provider.CodexVendorName,
			Kind:                   "subscription",
			SubscriptionProviderID: provider.CodexProviderID,
			Models:                 []Model{model},
		}},
		Subscriptions: []SubscriptionAccount{{
			ID:         "codex-personal",
			ProviderID: provider.CodexProviderID,
			Label:      "Codex 1",
			Models:     []Model{model},
		}},
	}

	backends := store.DerivedRouteBackends()
	if len(backends) != 1 {
		t.Fatalf("backends len = %d, want 1: %+v", len(backends), backends)
	}
	if backends[0].SourceID != "codex-personal" {
		t.Fatalf("source id = %q, want codex-personal", backends[0].SourceID)
	}
}

func TestMergeVendorModelsPreservesCustomLabel(t *testing.T) {
	merged := MergeVendorModels([]Model{
		{
			ID:       "claude-opus-4-8",
			Label:    "My Opus",
			Model:    "claude-opus-4-8",
			APIStyle: apistyle.Claude,
		},
	}, []Model{
		{
			ID:       "claude-opus-4-8",
			Label:    "Claude Opus 4.8",
			Model:    "claude-opus-4-8",
			APIStyle: apistyle.Claude,
		},
	})
	if len(merged) != 1 {
		t.Fatalf("expected 1 merged model, got %d", len(merged))
	}
	if merged[0].Label != "My Opus" {
		t.Fatalf("expected custom label to be preserved, got %q", merged[0].Label)
	}
}

func TestMergeVendorModelsSortsAdvancedModelsFirst(t *testing.T) {
	merged := MergeVendorModels([]Model{
		{ID: "claude-sonnet-4-6", Label: "Claude Sonnet 4.6", Model: "claude-sonnet-4-6", APIStyle: apistyle.Claude},
		{ID: "claude-opus-4-7", Label: "Claude Opus 4.7", Model: "claude-opus-4-7", APIStyle: apistyle.Claude},
	}, []Model{
		{ID: "claude-opus-4-8", Label: "Claude Opus 4.8", Model: "claude-opus-4-8", APIStyle: apistyle.Claude},
		{ID: "claude-haiku-4-5-20251001", Label: "Claude Haiku 4.5", Model: "claude-haiku-4-5-20251001", APIStyle: apistyle.Claude},
		{ID: "claude-opus-4-5-20251101", Label: "Claude Opus 4.5", Model: "claude-opus-4-5-20251101", APIStyle: apistyle.Claude},
	})
	want := []string{
		"claude-opus-4-8",
		"claude-opus-4-7",
		"claude-sonnet-4-6",
		"claude-opus-4-5-20251101",
		"claude-haiku-4-5-20251001",
	}
	if len(merged) != len(want) {
		t.Fatalf("expected %d merged models, got %d", len(want), len(merged))
	}
	for i, expected := range want {
		if merged[i].ID != expected {
			t.Fatalf("model %d id = %q, want %q", i, merged[i].ID, expected)
		}
	}
}

func TestMergeVendorModelsSortsCodexAdvancedModelsFirst(t *testing.T) {
	merged := MergeVendorModels([]Model{
		{ID: "gpt-5.4-mini", Label: "GPT-5.4 mini", Model: "gpt-5.4-mini", APIStyle: apistyle.OpenAIResponses},
		{ID: "gpt-5.4", Label: "GPT-5.4", Model: "gpt-5.4", APIStyle: apistyle.OpenAIResponses},
	}, []Model{
		{ID: "codex-auto-review", Label: "Auto Review", Model: "codex-auto-review", APIStyle: apistyle.OpenAIResponses},
		{ID: "gpt-5.5", Label: "GPT-5.5", Model: "gpt-5.5", APIStyle: apistyle.OpenAIResponses},
		{ID: "gpt-5.3-codex-spark", Label: "GPT-5.3 Codex Spark", Model: "gpt-5.3-codex-spark", APIStyle: apistyle.OpenAIResponses},
	})
	want := []string{
		"gpt-5.5",
		"gpt-5.4",
		"gpt-5.4-mini",
		"gpt-5.3-codex-spark",
		"codex-auto-review",
	}
	if len(merged) != len(want) {
		t.Fatalf("expected %d merged models, got %d", len(want), len(merged))
	}
	for i, expected := range want {
		if merged[i].ID != expected {
			t.Fatalf("model %d id = %q, want %q", i, merged[i].ID, expected)
		}
	}
}

func TestNormalizeDesktopStorePreservesNamedAPIProviders(t *testing.T) {
	store := NormalizeDesktopStore(&Store{
		List: []Profile{
			{
				Name:         "DeepSeek",
				Kind:         "api",
				ModelAdapter: "openai-compatible",
				BaseURL:      "https://api.deepseek.com/v1",
				APIKey:       "sk-ds",
				Models: []Model{
					{ID: "deepseek-chat", Model: "deepseek-chat", APIStyle: apistyle.OpenAIChat},
				},
			},
			{
				Name:         "OpenRouter",
				Kind:         "api",
				ModelAdapter: "openai-compatible",
				BaseURL:      "https://openrouter.ai/api/v1",
				APIKey:       "sk-or",
				Models: []Model{
					{ID: "anthropic/claude-sonnet-4", Model: "anthropic/claude-sonnet-4", APIStyle: apistyle.OpenAIChat},
				},
			},
		},
	})
	if store.Index("DeepSeek") < 0 {
		t.Fatalf("expected DeepSeek profile to be preserved, got %+v", store.List)
	}
	if store.Index("OpenRouter") < 0 {
		t.Fatalf("expected OpenRouter profile to be preserved, got %+v", store.List)
	}
	if store.Index(CustomAPIProfileName) < 0 {
		t.Fatalf("expected default Custom API profile to also exist")
	}
	if pid := ProviderIDFromStoreProfile(store.List[store.Index("DeepSeek")]); pid != "deepseek" {
		t.Fatalf("DeepSeek provider id = %q, want deepseek", pid)
	}
	if pid := ProviderIDFromStoreProfile(store.List[store.Index("OpenRouter")]); pid != "openrouter" {
		t.Fatalf("OpenRouter provider id = %q, want openrouter", pid)
	}
}

func TestMultiAccountAPIVendorDerivedRoutesAndFlatProfiles(t *testing.T) {
	store := NormalizeDesktopStore(&Store{
		Version: StoreVersion,
		List: []Profile{{
			Name:         "DeepSeek",
			Kind:         "api",
			ModelAdapter: "openai-compatible",
			APIStyle:     apistyle.OpenAIChat,
			BaseURL:      "https://api.deepseek.com/v1",
			APIKey:       "sk-primary",
			Accounts: []APIAccount{
				{ID: "acc-1", Label: "Main", BaseURL: "https://api.deepseek.com/v1", APIKey: "sk-1", OutboundProxy: "direct"},
				{ID: "acc-2", Label: "Backup", BaseURL: "https://relay.deepseek.example/v1", APIKey: "sk-2", OutboundProxy: "socks5://127.0.0.1:7891"},
			},
			Models: []Model{
				{ID: "deepseek-chat", Model: "deepseek-chat", APIStyle: apistyle.OpenAIChat},
			},
		}},
		RouteBackends: []RouteBackend{
			{ID: DerivedRouteBackendID("api", "acc-1", "deepseek", "deepseek-chat"), Priority: 2},
			{ID: DerivedRouteBackendID("api", "acc-2", "deepseek", "deepseek-chat"), Priority: 1},
		},
	})

	backends := store.DerivedRouteBackends()
	var apiBackends []DerivedRouteBackend
	for _, b := range backends {
		if b.ProviderID == "deepseek" {
			apiBackends = append(apiBackends, b)
		}
	}
	if len(apiBackends) != 2 {
		t.Fatalf("expected 2 per-account backends, got %+v", apiBackends)
	}

	flats := store.FlatProfilesForProviderModel("deepseek", "deepseek-chat")
	if len(flats) != 2 {
		t.Fatalf("expected 2 flat profiles, got %+v", flats)
	}
	// acc-2 has priority 1, acc-1 has priority 2
	if flats[0].APIKey != "sk-2" || flats[0].BaseURL != "https://relay.deepseek.example/v1" || flats[0].OutboundProxy != "socks5://127.0.0.1:7891" {
		t.Fatalf("unexpected first flat profile: %+v", flats[0])
	}
	if flats[1].APIKey != "sk-1" || flats[1].BaseURL != "https://api.deepseek.com/v1" || flats[1].OutboundProxy != "direct" {
		t.Fatalf("unexpected second flat profile: %+v", flats[1])
	}
}
