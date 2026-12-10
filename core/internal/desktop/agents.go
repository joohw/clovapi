package desktop

import (
	"github.com/clovapi/switcher/internal/agents"
	"github.com/clovapi/switcher/internal/profile"
)

type AgentsListResult struct {
	OK     bool                 `json:"ok"`
	Agents []agents.AgentStatus `json:"agents"`
	Error  string               `json:"error,omitempty"`
}

type AgentActionResult struct {
	OK     bool                 `json:"ok"`
	Agent  *agents.AgentStatus  `json:"agent,omitempty"`
	Agents []agents.AgentStatus `json:"agents,omitempty"`
	Error  string               `json:"error,omitempty"`
}

// ListAgents returns status for supported local coding agents.
func ListAgents() AgentsListResult {
	store, err := profile.LoadDesktop()
	if err != nil {
		return AgentsListResult{OK: false, Error: err.Error()}
	}
	return AgentsListResult{OK: true, Agents: agents.List(store, agents.Options{})}
}

// BindAgentRoutingGroup writes one local agent's config to point to clovapi using ONLY a configured RoutingGroup.
func BindAgentRoutingGroup(agentID, groupID string) AgentActionResult {
	store, err := profile.LoadDesktop()
	if err != nil {
		return AgentActionResult{OK: false, Error: err.Error()}
	}
	status, err := agents.Bind(store, agentID, groupID, agents.Options{})
	if err != nil {
		return AgentActionResult{OK: false, Error: err.Error()}
	}
	return AgentActionResult{
		OK:     true,
		Agent:  &status,
		Agents: agents.List(store, agents.Options{}),
	}
}

// RestoreAgentConfig restores one local agent's pre-clovapi configuration from backup.
func RestoreAgentConfig(agentID string) AgentActionResult {
	store, err := profile.LoadDesktop()
	if err != nil {
		return AgentActionResult{OK: false, Error: err.Error()}
	}
	status, err := agents.Restore(store, agentID, agents.Options{})
	if err != nil {
		return AgentActionResult{OK: false, Error: err.Error()}
	}
	return AgentActionResult{
		OK:     true,
		Agent:  &status,
		Agents: agents.List(store, agents.Options{}),
	}
}
