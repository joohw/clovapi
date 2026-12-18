package desktop

import (
	"fmt"
	"strings"

	"github.com/clovapi/switcher/internal/agents"
	"github.com/clovapi/switcher/internal/profile"
)

type AgentsListResult struct {
	OK     bool                 `json:"ok"`
	Agents []agents.AgentStatus `json:"agents"`
	Error  string               `json:"error,omitempty"`
}

type AgentActionResult struct {
	OK            bool                 `json:"ok"`
	Agent         *agents.AgentStatus  `json:"agent,omitempty"`
	Agents        []agents.AgentStatus `json:"agents,omitempty"`
	RoutingGroups []UIRoutingGroup     `json:"routingGroups,omitempty"`
	Error         string               `json:"error,omitempty"`
}

// ListAgents returns status for supported local coding agents.
func ListAgents(refreshPath bool) AgentsListResult {
	store, err := profile.LoadDesktop()
	if err != nil {
		return AgentsListResult{OK: false, Error: err.Error()}
	}
	return AgentsListResult{OK: true, Agents: agents.List(store, agents.Options{RefreshPath: refreshPath})}
}

// BindAgentRoutingGroup binds one local agent to a RoutingGroup.
// If groupID is empty (or matches agentID when not created yet), it automatically
// creates a RoutingGroup for the agent from configured models before binding.
func BindAgentRoutingGroup(agentID, groupID string) AgentActionResult {
	return bindAgentRoutingGroupWithOptions(agentID, groupID, agents.Options{})
}

func bindAgentRoutingGroupWithOptions(agentID, groupID string, opts agents.Options) AgentActionResult {
	targetID := strings.TrimPrefix(strings.TrimSpace(groupID), profile.GroupModelPrefix)
	if targetID == "" {
		targetID = strings.TrimSpace(agentID)
	}

	var boundStatus agents.AgentStatus
	saved, err := profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		changed := false
		if _, ok := current.FindRoutingGroup(targetID); !ok {
			if targetID != strings.TrimSpace(agentID) {
				return false, fmt.Errorf("agent can only be bound to an enabled routing group (not found: %q)", groupID)
			}
			var rawModel string
			for _, st := range agents.List(current, opts) {
				if st.ID == agentID {
					rawModel = st.CurrentModelRaw
					break
				}
			}
			members := agents.AutoGroupMembers(current, agentID, rawModel)
			if len(members) == 0 {
				return false, fmt.Errorf("请先在「供应商」中添加或扫描可用模型，再开启 %s", agents.AgentDisplayName(agentID))
			}
			// Remove disabled group with same id if any
			filtered := current.RoutingGroups[:0]
			for _, g := range current.RoutingGroups {
				if strings.EqualFold(g.ID, targetID) {
					continue
				}
				filtered = append(filtered, g)
			}
			current.RoutingGroups = append(filtered, profile.RoutingGroup{
				ID:          targetID,
				Name:        agents.AgentDisplayName(agentID),
				Description: "Auto-managed routing group for " + agents.AgentDisplayName(agentID),
				Strategy:    profile.RoutingStrategyPriority,
				Enabled:     true,
				Members:     members,
			})
			profile.NormalizeRoutingGroups(current)
			changed = true
		}

		st, err := agents.Bind(current, agentID, targetID, opts)
		if err != nil {
			return false, err
		}
		boundStatus = st
		return changed, nil
	})
	if err != nil {
		return AgentActionResult{OK: false, Error: err.Error()}
	}

	ui := storeToUI(saved)
	return AgentActionResult{
		OK:            true,
		Agent:         &boundStatus,
		Agents:        agents.List(saved, opts),
		RoutingGroups: ui.RoutingGroups,
	}
}

// RestoreAgentConfig restores one local agent's pre-clovapi configuration from
// backup and removes its auto-created per-agent routing group if present.
func RestoreAgentConfig(agentID string) AgentActionResult {
	return restoreAgentConfigWithOptions(agentID, agents.Options{})
}

func restoreAgentConfigWithOptions(agentID string, opts agents.Options) AgentActionResult {
	var restoredStatus agents.AgentStatus
	saved, err := profile.WithLockedDesktopStore(func(current *profile.Store) (bool, error) {
		st, err := agents.Restore(current, agentID, opts)
		if err != nil {
			return false, err
		}
		restoredStatus = st

		changed := false
		kept := make([]profile.RoutingGroup, 0, len(current.RoutingGroups))
		for _, g := range current.RoutingGroups {
			if strings.EqualFold(g.ID, strings.TrimSpace(agentID)) {
				changed = true
				continue
			}
			kept = append(kept, g)
		}
		if changed {
			current.RoutingGroups = kept
		}
		return changed, nil
	})
	if err != nil {
		return AgentActionResult{OK: false, Error: err.Error()}
	}

	ui := storeToUI(saved)
	return AgentActionResult{
		OK:            true,
		Agent:         &restoredStatus,
		Agents:        agents.List(saved, opts),
		RoutingGroups: ui.RoutingGroups,
	}
}
