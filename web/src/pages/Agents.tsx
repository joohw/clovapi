import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, GitFork, RefreshCw, RotateCcw } from 'lucide-react';
import { checked, useApp } from '../context';
import type { AgentStatus } from '../types';
import { Button, IconButton, PageHeading, ProviderIcon } from '../components/common';

export function Agents({ onGoToRouting }: { onGoToRouting: () => void }) {
  const { config, api, busy, run, tr } = useApp();
  const [agents, setAgents] = useState<AgentStatus[]>([]);
  const [draftGroups, setDraftGroups] = useState<Record<string, string>>({});

  const enabledGroups = useMemo(
    () => config.routingGroups.filter(g => g.enabled && g.members.some(m => m.enabled)),
    [config.routingGroups],
  );

  const loadAgents = useCallback(async () => {
    try {
      const res = checked(await api.agentsList());
      const list = res.agents || [];
      setAgents(list);
      setDraftGroups(current => {
        const next = { ...current };
        for (const a of list) {
          if (a.groupId) next[a.id] = a.groupId;
          else if (!next[a.id] && enabledGroups[0]) next[a.id] = enabledGroups[0].id;
        }
        return next;
      });
    } catch {
      /* ignore */
    }
  }, [api, enabledGroups]);

  useEffect(() => {
    void loadAgents();
  }, [loadAgents]);

  const bind = (agentId: string, groupId: string) => run(`agent-bind:${agentId}`, async () => {
    const res = checked(await api.agentsBind(agentId, groupId));
    if (res.agents) setAgents(res.agents);
    else await loadAgents();
  }, tr(`已将配置绑定到路由组 group/${groupId}`, `Bound to routing group group/${groupId}`));

  const restore = (agentId: string) => run(`agent-restore:${agentId}`, async () => {
    const res = checked(await api.agentsRestore(agentId));
    if (res.agents) setAgents(res.agents);
    else await loadAgents();
  }, tr('已恢复 Agent 原始配置', 'Restored original agent configuration'));

  return <>
    <PageHeading
      title="Agent"
      description={tr('一键将本机编码 Agent 接入 clovapi 统一网关。每个 Agent 仅可绑定到一个已启用的路由组。', 'Connect local coding agents to the unified gateway. Each agent can only bind to an enabled routing group.')}
    >
      <IconButton label={tr('刷新检测', 'Refresh')} onClick={() => void loadAgents()}>
        <RefreshCw size={15} />
      </IconButton>
    </PageHeading>

    {enabledGroups.length === 0 && (
      <section className="panel discovery-banner" aria-label={tr('请先创建路由组', 'Create a routing group first')}>
        <div className="discovery-banner-text">
          <GitFork size={16} aria-hidden="true" />
          <span>
            {tr(
              'Agent 只能绑定到指定路由组。请先在「路由」页面创建一个包含可用模型的路由组。',
              'Agents can only bind to a routing group. Create an enabled routing group in Routing first.',
            )}
          </span>
        </div>
        <Button variant="primary" onClick={onGoToRouting}>
          {tr('前往创建路由组', 'Go to Routing')}
          <ArrowRight size={14} />
        </Button>
      </section>
    )}

    <div className="agents-list">
      {agents.map(agent => {
        const selectedGroup = draftGroups[agent.id] || agent.groupId || enabledGroups[0]?.id || '';
        const isBusy = busy.has(`agent-bind:${agent.id}`) || busy.has(`agent-restore:${agent.id}`);
        const boundToKnownGroup = Boolean(agent.connected && agent.groupId && config.routingGroups.some(g => g.id === agent.groupId));
        return (
          <section className="panel agent-card" key={agent.id}>
            <div className="agent-card-head">
              <div className="agent-identity">
                <ProviderIcon id={agent.id} />
                <div>
                  <div className="routing-title-row">
                    <h2>{agent.name}</h2>
                    {agent.installed
                      ? <span className="protocol-tag">{tr('已检测到', 'Detected')}</span>
                      : <span className="protocol-tag">{tr('未初始化目录', 'Not initialized')}</span>}
                    {agent.connected ? (
                      <span className="test-state pass">
                        <Check size={12} />
                        {agent.groupId ? `group/${agent.groupId}` : tr('已接入本地网关', 'Connected')}
                      </span>
                    ) : (
                      <span className="protocol-tag">{tr('未接入', 'Not connected')}</span>
                    )}
                  </div>
                  <p className="agent-path muted">
                    <code>{agent.configPath}</code>
                    {!agent.connected && agent.currentModelRaw && (
                      <span> · {tr('当前模型', 'Current')}: <code>{agent.currentModelRaw}</code></span>
                    )}
                  </p>
                </div>
              </div>
              <div className="agent-controls">
                <select
                  aria-label={`${agent.name} ${tr('路由组', 'routing group')}`}
                  disabled={enabledGroups.length === 0 || isBusy}
                  value={selectedGroup}
                  onChange={event => setDraftGroups(current => ({ ...current, [agent.id]: event.target.value }))}
                >
                  {enabledGroups.length === 0 ? (
                    <option value="">{tr('暂无可用路由组', 'No routing groups')}</option>
                  ) : (
                    enabledGroups.map(g => (
                      <option key={g.id} value={g.id}>
                        {g.name} (group/{g.id})
                      </option>
                    ))
                  )}
                </select>
                <Button
                  variant={boundToKnownGroup && agent.groupId === selectedGroup ? 'default' : 'primary'}
                  busy={busy.has(`agent-bind:${agent.id}`)}
                  disabled={enabledGroups.length === 0 || !selectedGroup || isBusy}
                  onClick={() => void bind(agent.id, selectedGroup)}
                >
                  {agent.connected && agent.groupId === selectedGroup
                    ? tr('重新应用', 'Reapply')
                    : tr('应用路由组', 'Apply group')}
                </Button>
                {agent.hasBackup && (
                  <Button
                    variant="ghost"
                    busy={busy.has(`agent-restore:${agent.id}`)}
                    disabled={isBusy}
                    onClick={() => void restore(agent.id)}
                  >
                    <RotateCcw size={14} />
                    {tr('恢复原配置', 'Restore')}
                  </Button>
                )}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  </>;
}
