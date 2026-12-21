package profile

import (
	"fmt"
	"strings"

	"github.com/clovapi/switcher/internal/provider"
)

const (
	AgentIngressPrefix = "/_clovapi/agent"
	GroupModelPrefix   = "group/"

	RoutingStrategyPriority   = "priority"
	RoutingStrategyRoundRobin = "round_robin"
	RoutingStrategyManual     = "manual"
)

func normalizeRoutingStrategy(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case RoutingStrategyRoundRobin, "weighted":
		return RoutingStrategyRoundRobin
	case RoutingStrategyManual:
		return RoutingStrategyManual
	default:
		return RoutingStrategyPriority
	}
}

// NormalizeRoutingGroups normalizes all RoutingGroup entries on s.
func NormalizeRoutingGroups(s *Store) {
	if s == nil || len(s.RoutingGroups) == 0 {
		return
	}
	seenGroupIDs := map[string]bool{}
	out := make([]RoutingGroup, 0, len(s.RoutingGroups))
	for i, raw := range s.RoutingGroups {
		name := strings.TrimSpace(raw.Name)
		id := provider.Slug(firstNonEmpty(raw.ID, name))
		if id == "" {
			id = fmt.Sprintf("group-%d", i+1)
		}
		baseID := id
		for suffix := 2; seenGroupIDs[strings.ToLower(id)]; suffix++ {
			id = fmt.Sprintf("%s-%d", baseID, suffix)
		}
		seenGroupIDs[strings.ToLower(id)] = true
		if name == "" {
			name = id
		}

		members := make([]RoutingGroupMember, 0, len(raw.Members))
		seenMembers := map[string]bool{}
		for _, m := range raw.Members {
			pid := strings.TrimSpace(m.ProviderID)
			mid := strings.TrimSpace(m.ModelID)
			if pid == "" || mid == "" {
				continue
			}
			memberID := strings.TrimSpace(m.ID)
			if memberID == "" {
				memberID = pid + "/" + mid
			}
			key := strings.ToLower(memberID)
			if seenMembers[key] {
				continue
			}
			seenMembers[key] = true
			weight := m.Weight
			if weight <= 0 {
				weight = 1
			}
			members = append(members, RoutingGroupMember{
				ID:         memberID,
				ProviderID: pid,
				ModelID:    mid,
				Enabled:    m.Enabled,
				Weight:     weight,
			})
		}

		strategy := normalizeRoutingStrategy(raw.Strategy)
		pick := strings.TrimSpace(raw.Pick)
		out = append(out, RoutingGroup{
			ID:          id,
			Name:        name,
			Description: strings.TrimSpace(raw.Description),
			Strategy:    strategy,
			Pick:        pick,
			Enabled:     raw.Enabled,
			Members:     members,
		})
	}
	s.RoutingGroups = out
}

// FindRoutingGroup looks up an enabled RoutingGroup by `group/<id>` or bare `<id>`.
func (s *Store) FindRoutingGroup(requested string) (RoutingGroup, bool) {
	if s == nil {
		return RoutingGroup{}, false
	}
	req := strings.TrimSpace(requested)
	if req == "" {
		return RoutingGroup{}, false
	}
	if trimmed, ok := strings.CutPrefix(strings.ToLower(req), GroupModelPrefix); ok {
		req = strings.TrimSpace(trimmed)
	}
	for _, g := range s.RoutingGroups {
		if !g.Enabled {
			continue
		}
		if strings.EqualFold(g.ID, req) {
			return g, true
		}
	}
	return RoutingGroup{}, false
}

// FlatProfilesForRoutingGroup resolves enabled members of a RoutingGroup into
// ordered flat Profiles ready for outbound proxy execution.
func (s *Store) FlatProfilesForRoutingGroup(g RoutingGroup) []Profile {
	if s == nil || !g.Enabled {
		return nil
	}
	enabledMembers := make([]RoutingGroupMember, 0, len(g.Members))
	for _, m := range g.Members {
		if m.Enabled {
			enabledMembers = append(enabledMembers, m)
		}
	}
	if len(enabledMembers) == 0 {
		return nil
	}

	if g.Strategy == RoutingStrategyManual {
		picked := enabledMembers[0]
		if g.Pick != "" {
			for _, m := range enabledMembers {
				if strings.EqualFold(m.ID, g.Pick) {
					picked = m
					break
				}
			}
		}
		enabledMembers = []RoutingGroupMember{picked}
	}

	out := make([]Profile, 0, len(enabledMembers))
	for _, member := range enabledMembers {
		flats := s.FlatProfilesForProviderModel(member.ProviderID, member.ModelID)
		for _, flat := range flats {
			flat.RouteBackendID = fmt.Sprintf("group:%s:%s:%s/%s", g.ID, flat.RouteSourceID, member.ProviderID, member.ModelID)
			flat.RouteSourceType = "group"
			flat.RouteSourceID = g.ID
			flat.RouteSourceLabel = g.Name
			out = append(out, flat)
			// Only take the primary resolved backend per member unless multiple accounts back the same provider/model.
		}
	}
	return out
}
