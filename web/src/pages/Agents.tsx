import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { checked, useApp } from '../context';
import type { AgentStatus } from '../types';
import { IconButton, PageHeading, ProviderIcon } from '../components/common';

const preferredGroupKey = 'clovapi-agent-preferred-groups';
const AUTO_GROUP_SENTINEL = '__auto__';

function loadPreferredGroups(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(preferredGroupKey) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export function Agents() {
  const { config, api, busy, run, refresh, tr } = useApp();
  const [agents, setAgents] = useState<AgentStatus[]>([]);
  const [preferredGroups, setPreferredGroups] = useState<Record<string, string>>(loadPreferredGroups);
  const [showUninstalled, setShowUninstalled] = useState(false);

  const enabledGroups = useMemo(
    () => config.routingGroups.filter(g => g.enabled && g.members.some(m => m.enabled)),
    [config.routingGroups],
  );

  const loadAgents = useCallback(async () => {
    try {
      const res = checked(await api.agentsList());
      const list = res.agents || [];
      setAgents(list);
      setPreferredGroups(current => {
        const next = { ...current };
        let changed = false;
        for (const a of list) {
          if (a.groupId && next[a.id] !== a.groupId) {
            next[a.id] = a.groupId;
            changed = true;
          }
        }
        if (changed) {
          try { localStorage.setItem(preferredGroupKey, JSON.stringify(next)); } catch {}
        }
        return changed ? next : current;
      });
    } catch {
      /* ignore */
    }
  }, [api]);

  useEffect(() => {
    void loadAgents();
  }, [loadAgents]);

  const setAgentPreferredGroup = (agentId: string, groupId: string) => {
    setPreferredGroups(current => {
      const next = { ...current, [agentId]: groupId };
      try { localStorage.setItem(preferredGroupKey, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const toggleAgent = (agent: AgentStatus, enable: boolean, groupId: string) => run(`agent:${agent.id}`, async () => {
    if (enable) {
      const res = checked(await api.agentsBind(agent.id, groupId));
      if (res.agents) setAgents(res.agents);
      if (res.agent?.groupId) setAgentPreferredGroup(agent.id, res.agent.groupId);
      await refresh();
    } else {
      const res = checked(await api.agentsRestore(agent.id));
      if (res.agents) setAgents(res.agents);
      await refresh();
    }
  });

  const handleGroupChange = (agent: AgentStatus, value: string) => {
    const nextGroupId = value === AUTO_GROUP_SENTINEL ? '' : value;
    setAgentPreferredGroup(agent.id, nextGroupId);
    if (agent.connected) {
      void toggleAgent(agent, true, nextGroupId);
    }
  };

  const detectedAgents = useMemo(() => agents.filter(a => a.installed || a.connected), [agents]);
  const undetectedAgents = useMemo(() => agents.filter(a => !a.installed && !a.connected), [agents]);
  const shownAgents = showUninstalled || detectedAgents.length === 0 ? agents : detectedAgents;

  return <>
    <PageHeading
      title="Agent"
      description={tr('开启即自动创建路由组并把 Agent 临时配置指向它；关闭即恢复原配置并移除该路由组。', 'Toggle on to create a routing group and bind the agent; toggle off to restore defaults and remove it.')}
    >
      <IconButton label={tr('刷新检测', 'Refresh')} onClick={() => void loadAgents()}>
        <RefreshCw size={15} />
      </IconButton>
    </PageHeading>

    <section className="panel agents-panel">
      {shownAgents.map(agent => {
        const savedPref = preferredGroups[agent.id];
        const prefExists = Boolean(savedPref && enabledGroups.some(g => g.id === savedPref));
        const selectedGroup = (agent.groupId && enabledGroups.some(g => g.id === agent.groupId) ? agent.groupId : '')
          || (prefExists ? savedPref : '')
          || '';
        const selectValue = selectedGroup || AUTO_GROUP_SENTINEL;
        const isBusy = busy.has(`agent:${agent.id}`);
        const groupObj = enabledGroups.find(g => g.id === (agent.groupId || selectedGroup));

        return (
          <div className="agent-row" key={agent.id}>
            <div className="agent-identity">
              <ProviderIcon id={agent.id} />
              <div className="agent-meta">
                <div className="agent-title-line">
                  <strong>{agent.name}</strong>
                </div>
                <div className="agent-status-line">
                  <span className={`status-dot ${agent.connected ? 'running' : ''}`} />
                  <span className="muted">
                    {agent.connected
                      ? tr(
                          `已接入 · ${groupObj ? `${groupObj.name} (group/${agent.groupId || selectedGroup})` : `group/${agent.groupId}`}`,
                          `Connected · group/${agent.groupId || selectedGroup}`,
                        )
                      : tr('未接入 · 使用默认配置', 'Off · Default settings')}
                  </span>
                </div>
              </div>
            </div>

            <div className="agent-actions">
              <Select
                disabled={isBusy}
                value={selectValue}
                onValueChange={val => handleGroupChange(agent, val)}
              >
                <SelectTrigger className="agent-group-select" aria-label={`${agent.name} ${tr('路由组', 'routing group')}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  <SelectItem value={AUTO_GROUP_SENTINEL}>
                    {tr(`自动路由组 (group/${agent.id})`, `Auto (group/${agent.id})`)}
                  </SelectItem>
                  {enabledGroups.map(g => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name} (group/{g.id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <button
                type="button"
                role="switch"
                aria-checked={agent.connected}
                aria-label={`${agent.name} ${agent.connected ? tr('关闭并恢复默认', 'Disable and restore defaults') : tr('开启路由组', 'Enable routing group')}`}
                className={`switch-toggle ${agent.connected ? 'on' : ''}`}
                disabled={isBusy}
                onClick={() => void toggleAgent(agent, !agent.connected, selectedGroup)}
              >
                <span className="switch-thumb" />
              </button>
            </div>
          </div>
        );
      })}

      {undetectedAgents.length > 0 && detectedAgents.length > 0 && (
        <div className="agents-footer">
          <button
            type="button"
            className="agents-expand-btn"
            onClick={() => setShowUninstalled(v => !v)}
          >
            <span>
              {showUninstalled
                ? tr('收起未检测到的 Agent', 'Hide undetected agents')
                : tr(`显示其余 ${undetectedAgents.length} 个`, `Show ${undetectedAgents.length} more`)}
            </span>
            <ChevronDown size={14} className={showUninstalled ? 'rotate-180' : ''} />
          </button>
        </div>
      )}
    </section>
  </>;
}
