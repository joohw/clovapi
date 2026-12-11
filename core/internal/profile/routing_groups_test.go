package profile

import (
	"testing"

	"github.com/clovapi/switcher/internal/apistyle"
)

func TestRoutingGroupsNormalizeAndResolve(t *testing.T) {
	store := NormalizeDesktopStore(&Store{
		List: []Profile{
			{
				Name:    "DeepSeek",
				Kind:    "api",
				BaseURL: "https://api.deepseek.com/v1",
				APIKey:  "sk-ds",
				Models:  []Model{{ID: "deepseek-chat", Model: "deepseek-chat", APIStyle: apistyle.OpenAIChat}},
			},
			{
				Name:    "Anthropic",
				Kind:    "api",
				BaseURL: "https://api.anthropic.com",
				APIKey:  "sk-ant",
				Models:  []Model{{ID: "claude-sonnet-4-5", Model: "claude-sonnet-4-5", APIStyle: apistyle.Claude}},
			},
		},
		RoutingGroups: []RoutingGroup{
			{
				Name:     "Coding Pool",
				Strategy: RoutingStrategyPriority,
				Enabled:  true,
				Members: []RoutingGroupMember{
					{ProviderID: "anthropic", ModelID: "claude-sonnet-4-5", Enabled: true, Weight: 2},
					{ProviderID: "deepseek", ModelID: "deepseek-chat", Enabled: true, Weight: 1},
				},
			},
		},
	})

	if len(store.RoutingGroups) != 1 || store.RoutingGroups[0].ID != "coding-pool" {
		t.Fatalf("unexpected normalized routing groups: %+v", store.RoutingGroups)
	}

	g, ok := store.FindRoutingGroup("group/coding-pool")
	if !ok {
		t.Fatal("expected FindRoutingGroup to match group/coding-pool")
	}
	flats := store.FlatProfilesForRoutingGroup(g)
	if len(flats) != 2 {
		t.Fatalf("expected 2 resolved group members, got %d", len(flats))
	}
	if flats[0].Name != "anthropic/claude-sonnet-4-5" || flats[1].Name != "deepseek/deepseek-chat" {
		t.Fatalf("unexpected member order: %s, %s", flats[0].Name, flats[1].Name)
	}
	if flats[0].RouteSourceType != "group" || flats[0].RouteSourceID != "coding-pool" {
		t.Fatalf("unexpected route source metadata: %+v", flats[0])
	}

	// Manual mode picks only the selected member.
	g.Strategy = RoutingStrategyManual
	g.Pick = "deepseek/deepseek-chat"
	manualFlats := store.FlatProfilesForRoutingGroup(g)
	if len(manualFlats) != 1 || manualFlats[0].Name != "deepseek/deepseek-chat" {
		t.Fatalf("manual pick failed, got %+v", manualFlats)
	}
}
