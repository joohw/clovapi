import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { checked, useApp } from '../context';
import { agentStatusKind, partitionAgents } from '../domain';
import type { AgentStatus } from '../types';
import { IconButton, PageHeading, ProviderIcon } from '../components/common';

const preferredGroupKey = 'clovapi-agent-preferred-groups';
const AUTO_GROUP_SENTINEL = '__auto__';

function AgentIcon({ id, grayscale }: { id: string; grayscale?: boolean }) {
  return <ProviderIcon id={id === 'claude-code' ? 'claude' : id} grayscale={grayscale} />;
}

function loadPreferredGroups(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(preferredGroupKey) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export function Agents({ embedded = false }: { embedded?: boolean }) {
  const { config, api, busy, run, refresh, tr } = useApp();
  const [agents, updateAgents] = useState<AgentStatus[]>([]);
  const panel = useRef<HTMLElement>(null);
  const previousTops = useRef(new Map<Element, number>());
  const setAgents = useCallback((next: AgentStatus[]) => {
    const tops = previousTops.current;
    tops.clear();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      panel.current?.querySelectorAll('.agent-row').forEach(row => {
        tops.set(row, row.getBoundingClientRect().top);
      });
    }
    updateAgents(next);
  }, []);

  useLayoutEffect(() => {
    const moves = Array.from(previousTops.current, ([row, top]) => ({
      row, delta: top - row.getBoundingClientRect().top,
    }));
    previousTops.current.clear();
    const animations = moves.filter(({ row, delta }) => row.isConnected && delta).map(({ row, delta }) =>
      row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
        { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }),
    );
    return () => animations.forEach(animation => animation.cancel());
  }, [agents]);
  const [preferredGroups, setPreferredGroups] = useState<Record<string, string>>(loadPreferredGroups);

  const enabledGroups = useMemo(
    () => config.routingGroups.filter(g => g.enabled && g.members.some(m => m.enabled)),
    [config.routingGroups],
  );

  const requestId = useRef(0);
  const loadAgents = useCallback(async (refreshPath = false) => {
    const id = ++requestId.current;
    try {
      const res = checked(await api.agentsList(refreshPath));
      if (id !== requestId.current) return;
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
  }, [api, setAgents]);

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

  const { rows, iconsOnly } = useMemo(
    () => partitionAgents(agents),
    [agents],
  );

  const renderAgentRow = (agent: AgentStatus) => {
    const launch = () => void run(`launch:${agent.id}`, async () => {
      checked(await api.agentsLaunch(agent.id));
    });
    const hint = agent.launchKind === 'terminal'
      ? tr(`双击在终端启动 ${agent.name}`, `Double-click to launch ${agent.name} in a terminal`)
      : tr(`双击打开 ${agent.name}`, `Double-click to open ${agent.name}`);
    const status = agentStatusKind(agent);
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
          {agent.launchKind ? (
            <button type="button" className="agent-launch" title={hint} aria-label={hint}
              disabled={busy.has(`launch:${agent.id}`)}
              onDoubleClick={launch} onClick={event => { if (event.detail === 0) launch(); }}>
              <AgentIcon id={agent.id} grayscale={false} />
            </button>
          ) : <AgentIcon id={agent.id} grayscale={!agent.installed} />}
          <div className="agent-meta">
            <div className="agent-title-line">
              <strong>{agent.name}</strong>
            </div>
            <div className="agent-status-line">
              <span className={`status-dot ${agent.installed && agent.connected ? 'running' : ''}`} />
              <span className="muted">
                {status === 'connected-missing' ? tr('已接入 · 未检测到程序', 'Connected · App not detected')
                  : status === 'config-only' ? tr('仅发现配置', 'Config only')
                  : status === 'connected' ? tr(
                      `已接入 · ${groupObj ? groupObj.name : `group/${agent.groupId || selectedGroup}`}`,
                      `Connected · group/${agent.groupId || selectedGroup}`,
                    )
                  : tr('未接入', 'Off')}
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
                {tr(`自动 · group/${agent.id}`, `Auto · group/${agent.id}`)}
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
  };

  return <>
    {!embedded && <PageHeading
      title="Agent"
      description={tr('开启即自动创建路由组并把 Agent 临时配置指向它；关闭即恢复原配置并移除该路由组。', 'Toggle on to create a routing group and bind the agent; toggle off to restore defaults and remove it.')}
    >
      <IconButton label={tr('刷新检测', 'Refresh')} onClick={() => void loadAgents(true)}>
        <RefreshCw size={15} />
      </IconButton>
    </PageHeading>}

    <section ref={panel} className="panel agents-panel">
      {rows.map(renderAgentRow)}

      {iconsOnly.length > 0 && (
        <div className="agents-uninstalled">
          <div className="agents-uninstalled-icons">
            {iconsOnly.map(agent => (
              <span
                className="agent-uninstalled-item"
                key={agent.id}
                title={agent.name}
                aria-label={`${agent.name} · ${tr('未安装', 'Not installed')}`}
              >
                <AgentIcon id={agent.id} grayscale />
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  </>;
}
