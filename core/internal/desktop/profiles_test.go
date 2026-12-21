package desktop

import (
	"path/filepath"
	"testing"

	"github.com/clovapi/switcher/internal/config"
	"github.com/clovapi/switcher/internal/profile"
	"github.com/clovapi/switcher/internal/syslog"
)

func TestReplacementOnlyRetiresUnreferencedCredentials(t *testing.T) {
	dir := t.TempDir()
	old := profile.SubscriptionAccount{ID: "a", CredentialRef: filepath.Join(dir, "old.json")}
	next := profile.SubscriptionAccount{ID: "a", CredentialRef: filepath.Join(dir, "new.json")}
	before := []profile.SubscriptionAccount{old}
	after := []profile.SubscriptionAccount{next}
	if removed := removedSubscriptionAccounts(before, after); len(removed) != 1 || removed[0].CredentialRef != old.CredentialRef {
		t.Fatalf("unexpected retired credentials: %+v", removed)
	}
	after = append(after, profile.SubscriptionAccount{ID: "b", CredentialRef: old.CredentialRef})
	if len(removedSubscriptionAccounts(before, after)) != 0 {
		t.Fatal("credential still in use by another account")
	}
}

func TestCustomAccountProxySurvivesUIRoundTrip(t *testing.T) {
	v := profile.Profile{Name: profile.CustomAPIProfileName, Kind: "api", ModelAdapter: "manual",
		Models: []profile.Model{
			{ID: "one", Model: "one", BaseURL: "https://one.example", APIKey: "a", OutboundProxy: "direct"},
			{ID: "two", Model: "two", BaseURL: "https://two.example", APIKey: "b"},
		}}
	s := profile.Store{List: []profile.Profile{profile.NormalizeVendorProfile(vendorFromUI(vendorToUI(v)), 0)}}
	s.Proxy.OutboundProxy = "http://localhost:9876"
	for id, want := range map[string]string{"one": "direct", "two": s.Proxy.OutboundProxy} {
		_, _, routes := s.FlatProfilesForUnifiedModel("custom/" + id)
		if len(routes) != 1 || routes[0].OutboundProxy != want {
			t.Fatalf("wrong proxy for %s", id)
		}
	}
}

func TestParseSaveInputIgnoresLegacyActive(t *testing.T) {
	raw := []byte(`{
		"profiles": [],
		"active": {
			"codex": {"provider_id": "codex", "model_id": "gpt-5.4"}
		}
	}`)
	input, err := ParseSaveInput(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(input.Profiles) != 0 {
		t.Fatalf("unexpected profiles: %+v", input.Profiles)
	}
}

func TestParseSaveInputPreservesProfiles(t *testing.T) {
	raw := []byte(`{
		"profiles": [{"name": "Custom API", "kind": "api", "modelAdapter": "manual", "models": []}]
	}`)
	input, err := ParseSaveInput(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(input.Profiles) != 1 || input.Profiles[0].Name != "Custom API" {
		t.Fatalf("unexpected profiles: %+v", input.Profiles)
	}
}

func TestParseSaveInputPreservesSubscriptionRoutingFields(t *testing.T) {
	raw := []byte(`{
		"profiles": [],
		"subscriptionAccounts": [{
			"id": "codex-personal",
			"providerId": "codex",
			"label": "Codex 1",
			"credentialRef": "subscription/codex-personal.json",
			"status": "active",
			"models": [{"id": "gpt-5.5", "label": "GPT-5.5", "model": "gpt-5.5", "apiStyle": "responses"}]
		}],
		"routeBackends": [{
			"id": "subscription__codex-personal__codex__gpt-5.5",
			"sourceType": "subscription",
			"sourceId": "codex-personal",
			"providerId": "codex",
			"modelId": "gpt-5.5",
			"upstreamModel": "gpt-5.5",
			"apiStyle": "responses",
			"enabled": true,
			"priority": 1,
			"weight": 1
		}]
	}`)
	input, err := ParseSaveInput(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(input.SubscriptionAccounts) != 1 || input.SubscriptionAccounts[0].ID != "codex-personal" {
		t.Fatalf("unexpected subscription accounts: %+v", input.SubscriptionAccounts)
	}
	if len(input.RouteBackends) != 1 || input.RouteBackends[0].SourceID != "codex-personal" {
		t.Fatalf("unexpected route backends: %+v", input.RouteBackends)
	}
}

func TestSaveProfilesSkipsUnchangedNormalizedStore(t *testing.T) {
	config.SetDirOverride(t.TempDir())
	t.Cleanup(func() { config.SetDirOverride("") })

	first := SaveProfiles(SaveInput{Profiles: []UIVendor{{
		Name:         "Custom API",
		Kind:         "api",
		ModelAdapter: "manual",
		Models:       []UIModel{},
	}}})
	if !first.OK {
		t.Fatalf("first save failed: %s", first.Error)
	}
	before, err := syslog.List(0)
	if err != nil {
		t.Fatal(err)
	}

	proxyConfig := first.Proxy
	second := SaveProfiles(SaveInput{
		Profiles:             first.Profiles,
		Proxy:                &proxyConfig,
		SubscriptionAccounts: first.SubscriptionAccounts,
		RouteBackends:        first.RouteBackends,
	})
	if !second.OK {
		t.Fatalf("second save failed: %s", second.Error)
	}
	after, err := syslog.List(0)
	if err != nil {
		t.Fatal(err)
	}
	if len(after) != len(before) {
		t.Fatalf("unchanged save added system logs: before=%d after=%d", len(before), len(after))
	}
}
