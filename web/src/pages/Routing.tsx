import { arrayMove } from '@dnd-kit/sortable';
import { SortableList, SortableRow } from '../components/SortableList';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, CircleAlert, GitFork, LoaderCircle, Pencil, PlugZap, Plus, Power, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { checked, useApp } from '../context';
import { groupSlug, pickGroupMember, removeRoutingGroup, reorderGroupMember, saveRoutingGroup } from '../domain';
import type { BackendHealth, RoutingGroup, RoutingGroupMember, RoutingStrategy } from '../types';
import { useModelTests } from '../model-tests';
import { Button, Confirm, CopyButton, Dialog, Empty, IconButton, PageHeading, ProviderIcon, ProviderName } from '../components/common';

export function Routing() {
  const { config, models, api, busy, run, mutate, tr } = useApp();
  const [editor, setEditor] = useState<{ group?: RoutingGroup } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => Promise<void> } | null>(null);
  const [health, setHealth] = useState<Record<string, BackendHealth>>({});
  const { tests, test } = useModelTests();

  const availableModels = useMemo(
    () => models.filter(item => item.providerId !== 'group'),
    [models],
  );

  const loadHealth = useCallback(async () => {
    try {
      const res = await api.routingHealth();
      if (!res.ok) return;
      const map: Record<string, BackendHealth> = {};
      for (const item of res.backends || []) {
        map[item.key.toLowerCase()] = item;
      }
      setHealth(map);
    } catch {
      /* ignore when proxy stopped */
    }
  }, [api]);

  useEffect(() => {
    void loadHealth();
    const timer = setInterval(() => {
      if (!document.hidden) void loadHealth();
    }, 10000);
    return () => clearInterval(timer);
  }, [loadHealth]);

  const strategyLabel = (strategy: RoutingStrategy) => {
    switch (strategy) {
      case 'round_robin':
        return tr('轮询负载均衡', 'Round-robin');
      case 'manual':
        return tr('手动锁定', 'Manual lock');
      default:
        return tr('优先级故障转移', 'Priority failover');
    }
  };

  const createQuickSampleGroup = () => run('save-group', async () => {
    const members: RoutingGroupMember[] = availableModels.slice(0, 5).map(m => ({
      id: `${m.providerId}/${m.modelId}`,
      providerId: m.providerId,
      modelId: m.modelId,
      enabled: true,
      weight: 1,
    }));
    await mutate(current => saveRoutingGroup(current, {
      id: 'coding',
      name: tr('主力编程组', 'Coding Pool'),
      description: tr('供 Cursor / Claude Code / Codex 调用的模型路由组', 'Model pool for coding agents'),
      strategy: 'priority',
      enabled: true,
      members,
    }));
  }, tr('已创建主力路由组 group/coding', 'Created routing group group/coding'));

  const groups = config.routingGroups;

  return <>
    <PageHeading
      title={tr('路由', 'Routing')}
      description={tr('将多个供应商与模型编排为一组路由配置，让 Agent 通过单一模型 ID 自动故障转移、轮询或一键切换。', 'Group models across providers into one virtual model ID for agent failover, rotation, or instant switching.')}
    >
      <IconButton label={tr('刷新健康状态', 'Refresh health')} onClick={() => void loadHealth()}>
        <RefreshCw size={15} />
      </IconButton>
      <Button variant="primary" onClick={() => setEditor({})}>
        <Plus size={15} />
        {tr('新建路由组', 'New group')}
      </Button>
    </PageHeading>

    <div className="routing-list">
      {groups.length > 0 ? groups.map(group => {
        const groupModelId = `group/${group.id}`;
        const activeManualId = group.strategy === 'manual'
          ? (group.members.find(m => m.enabled && m.id === group.pick)?.id || group.members.find(m => m.enabled)?.id || '')
          : '';
        return (
          <section className={`panel routing-card ${group.enabled ? '' : 'disabled'}`} key={group.id}>
            <div className="routing-card-head">
              <div className="routing-card-title">
                <div className="routing-title-row">
                  <h2>{group.name}</h2>
                  <span className="protocol-tag">{strategyLabel(group.strategy)}</span>
                  {!group.enabled && <span className="protocol-tag">{tr('已停用', 'Disabled')}</span>}
                </div>
                <div className="routing-id-row">
                  <span className="muted">{tr('Agent 调用模型 ID：', 'Agent model ID:')}</span>
                  <code>{groupModelId}</code>
                  <CopyButton value={groupModelId} label={`${tr('复制', 'Copy')}: ${groupModelId}`} />
                  <span className="muted">({tr('或裸名', 'or')} <code>{group.id}</code>)</span>
                  {group.description && <span className="muted">· {group.description}</span>}
                </div>
              </div>
              <div className="actions">
                <IconButton
                  label={group.enabled ? tr('停用路由组', 'Disable group') : tr('启用路由组', 'Enable group')}
                  onClick={() => void run(`toggle-group:${group.id}`, () => mutate(current => ({
                    ...current,
                    routingGroups: current.routingGroups.map(g => g.id === group.id ? { ...g, enabled: !g.enabled } : g),
                  })))}
                >
                  <Power size={14} />
                </IconButton>
                <IconButton label={tr('编辑路由组', 'Edit group')} onClick={() => setEditor({ group })}>
                  <Pencil size={14} />
                </IconButton>
                <IconButton
                  label={tr('删除路由组', 'Delete group')}
                  onClick={() => setConfirm({
                    title: tr('删除路由组？', 'Delete routing group?'),
                    description: `${group.name} (${groupModelId})`,
                    action: () => mutate(current => removeRoutingGroup(current, group.id)),
                  })}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </div>

            <div className="routing-members">
              {group.members.length > 0 ? <SortableList members={group.members} onMove={(from, to) => run(`order:${group.id}`, () => mutate(current => reorderGroupMember(current, group.id, from, to)))}>{(member, index) => {
                const unifiedId = `${member.providerId}/${member.modelId}`;
                const h = health[unifiedId.toLowerCase()];
                const coolingSec = h?.state === 'cooling' && h.cooldownUntil
                  ? Math.max(0, Math.ceil((Date.parse(h.cooldownUntil) - Date.now()) / 1000))
                  : 0;
                const isCooling = h?.state === 'cooling' && coolingSec > 0;
                const testState = tests[unifiedId];
                const isPicked = group.strategy === 'manual' && activeManualId === member.id;
                return (
                  <SortableRow id={member.id} className={`${member.enabled ? '' : 'muted-row'} ${isPicked ? 'picked' : ''}`}>
                    <span className="account-order">{index + 1}</span>
                    <ProviderIcon id={member.providerId} small />
                    <div className="routing-member-info">
                      <strong>{unifiedId}</strong>
                      <span className="muted"><ProviderName id={member.providerId} /></span>
                    </div>

                    {isCooling ? (
                      <span className="protocol-tag failed" title={h?.lastError}>
                        {tr(`冷却中 ${coolingSec}s`, `Cooling ${coolingSec}s`)}
                      </span>
                    ) : h?.state === 'healthy' ? (
                      <span className="test-state pass">
                        <Check size={12} />
                        {h.latencyMs ? `${h.latencyMs}ms` : tr('健康', 'Healthy')}
                      </span>
                    ) : null}

                    {testState && (
                      <span className={`test-state ${testState.status}`} title={testState.summary}>
                        {testState.status === 'pass'
                          ? <Check size={12} />
                          : testState.status === 'fail'
                            ? <CircleAlert size={12} />
                            : <LoaderCircle size={12} className="spin" />}
                      </span>
                    )}

                    <div className="row-actions">
                      {group.strategy === 'manual' && member.enabled && (
                        <Button
                          variant={isPicked ? 'primary' : 'ghost'}
                          onClick={() => void run(`pick:${group.id}`, () => mutate(current => pickGroupMember(current, group.id, member.id)))}
                        >
                          {isPicked ? tr('当前使用', 'Active') : tr('切换至此', 'Use')}
                        </Button>
                      )}
                      {group.strategy !== 'manual' && (
                        <>
                          <IconButton
                            label={tr('上移优先级', 'Move up')}
                            disabled={index === 0}
                            onClick={() => void run(`order:${group.id}`, () => mutate(current => reorderGroupMember(current, group.id, index, index - 1)))}
                          >
                            <ArrowUp size={13} />
                          </IconButton>
                          <IconButton
                            label={tr('下移优先级', 'Move down')}
                            disabled={index === group.members.length - 1}
                            onClick={() => void run(`order:${group.id}`, () => mutate(current => reorderGroupMember(current, group.id, index, index + 1)))}
                          >
                            <ArrowDown size={13} />
                          </IconButton>
                        </>
                      )}
                      <IconButton
                        label={member.enabled ? tr('暂停成员', 'Disable member') : tr('启用成员', 'Enable member')}
                        onClick={() => void run(`member-toggle:${group.id}`, () => mutate(current => ({
                          ...current,
                          routingGroups: current.routingGroups.map(g => g.id !== group.id ? g : {
                            ...g,
                            members: g.members.map(m => m.id === member.id ? { ...m, enabled: !m.enabled } : m),
                          }),
                        })))}
                      >
                        <Power size={13} />
                      </IconButton>
                      <IconButton
                        label={`${tr('测试成员', 'Test member')}: ${unifiedId}`}
                        disabled={testState?.status === 'testing'}
                        onClick={() => void test(member.providerId, member.modelId)}
                      >
                        <PlugZap size={13} />
                      </IconButton>
                    </div>
                  </SortableRow>
                );
              }}</SortableList> : (
                <div className="subtle-empty">
                  {tr('此路由组还没有成员模型，点击右上角编辑添加。', 'No models in this group yet. Edit the group to add models.')}
                </div>
              )}
            </div>
          </section>
        );
      }) : (
        <div className="panel provider-empty">
          <Empty
            title={tr('创建供 Agent 调用的模型路由组', 'Create a model routing group for your agents')}
            description={tr('将来自 Claude、Codex、DeepSeek、OpenRouter 或 Ollama 的多个模型排成一组（如 group/coding），Agent 只需填一个模型名，即可自动按优先级故障转移、轮询或手动一键切换。', 'Combine models from Claude, Codex, DeepSeek, OpenRouter, or Ollama into one virtual ID (e.g. group/coding) with automatic failover, round-robin, or instant manual switching.')}
            action={
              <div className="actions">
                <Button variant="primary" onClick={() => setEditor({})}>
                  <GitFork size={15} />
                  {tr('新建路由组', 'New routing group')}
                </Button>
                {availableModels.length > 0 && (
                  <Button busy={busy.has('save-group')} onClick={() => void createQuickSampleGroup()}>
                    <Sparkles size={15} />
                    {tr('一键生成示例组', 'Quick create group/coding')}
                  </Button>
                )}
              </div>
            }
          />
        </div>
      )}
    </div>

    {editor && (
      <RoutingGroupEditor
        key={editor.group?.id || 'new-group'}
        group={editor.group}
        availableModels={availableModels}
        onClose={() => setEditor(null)}
      />
    )}
    {confirm && (
      <Confirm
        {...confirm}
        busy={busy.has('delete')}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run('delete', confirm.action, tr('已删除', 'Deleted')).then(ok => { if (ok) setConfirm(null); })}
      />
    )}
  </>;
}

function RoutingGroupEditor({
  group,
  availableModels,
  onClose,
}: {
  group?: RoutingGroup;
  availableModels: Array<{ providerId: string; modelId: string; vendorName: string; label: string; apiStyle: string }>;
  onClose: () => void;
}) {
  const { tr, mutate, run, busy } = useApp();
  const [name, setName] = useState(group?.name || '');
  const [id, setId] = useState(group?.id || '');
  const [idEdited, setIdEdited] = useState(Boolean(group));
  const [description, setDescription] = useState(group?.description || '');
  const [strategy, setStrategy] = useState<RoutingStrategy>(group?.strategy || 'priority');
  const [members, setMembers] = useState<RoutingGroupMember[]>(group?.members || []);
  const [selectedModelKey, setSelectedModelKey] = useState('');

  const addableModels = useMemo(
    () => availableModels.filter(item => !members.some(m => m.providerId === item.providerId && m.modelId === item.modelId)),
    [availableModels, members],
  );

  const addMember = (key: string) => {
    const found = availableModels.find(item => `${item.providerId}/${item.modelId}` === key);
    if (!found) return;
    setMembers(current => [
      ...current,
      { id: `${found.providerId}/${found.modelId}`, providerId: found.providerId, modelId: found.modelId, enabled: true, weight: 1 },
    ]);
    setSelectedModelKey('');
  };

  const moveMember = (from: number, to: number) => {
    if (to < 0 || to >= members.length) return;
    const next = [...members];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setMembers(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('save-group', async () => {
      if (members.length === 0) throw new Error(tr('请至少添加一个成员模型', 'Add at least one model to this group'));
      await mutate(current => saveRoutingGroup(current, {
        id: id.trim(),
        name: name.trim(),
        description: description.trim(),
        strategy,
        pick: group?.pick,
        enabled: group?.enabled ?? true,
        members,
      }, group?.id));
    }, tr('路由组已保存', 'Routing group saved'));
    if (ok) onClose();
  };

  return (
    <Dialog
      wide
      title={group ? tr('编辑路由组', 'Edit routing group') : tr('新建路由组', 'New routing group')}
      description={tr('编排多个模型作为一个统一虚拟模型供 Agent 调用。', 'Configure an ordered model pool exposed as one virtual model ID for agents.')}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field">
            {tr('路由组名称', 'Group name')}
            <Input
              required
              autoFocus
              value={name}
              onChange={event => {
                setName(event.target.value);
                if (!idEdited) setId(groupSlug(event.target.value));
              }}
              placeholder={tr('主力编程', 'Coding')}
            />
          </label>
          <label className="field">
            {tr('路由 ID（Agent 调用名）', 'Group ID (model name for agents)')}
            <Input
              required
              disabled={Boolean(group)}
              value={id}
              onChange={event => {
                setIdEdited(true);
                setId(event.target.value);
              }}
              placeholder="coding"
            />
            <small>{tr(`客户端传入 group/${id || 'coding'} 或 ${id || 'coding'}`, `Call via group/${id || 'coding'} or ${id || 'coding'}`)}</small>
          </label>
        </div>

        <div className="form-grid">
          <label className="field">
            {tr('路由策略', 'Routing strategy')}
            <Select value={strategy} onValueChange={v => setStrategy(v as RoutingStrategy)}>
              <SelectTrigger className="field-select" aria-label={tr('路由策略', 'Routing strategy')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectItem value="priority">{tr('优先级故障转移（推荐）', 'Priority failover (Recommended)')}</SelectItem>
                <SelectItem value="round_robin">{tr('轮询负载均衡', 'Round-robin')}</SelectItem>
                <SelectItem value="manual">{tr('手动锁定单一模型', 'Manual lock')}</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="field">
            {tr('用途备注（可选）', 'Description (optional)')}
            <Input value={description} onChange={event => setDescription(event.target.value)} placeholder={tr('例如：Cursor / Claude Code 主力代码模型', 'e.g. Primary pool for Cursor & Claude Code')} />
          </label>
        </div>

        <div className="field">
          <span>{tr('添加成员模型', 'Add member models')}</span>
          <div className="proxy-address-input">
            <Select
              value={selectedModelKey || '__pick__'}
              onValueChange={val => {
                if (val && val !== '__pick__') {
                  addMember(val);
                }
              }}
            >
              <SelectTrigger className="field-select" aria-label={tr('添加成员模型', 'Add member models')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectItem value="__pick__">
                  {addableModels.length ? tr('选择要加入的模型…', 'Pick a model to add…') : tr('所有已配置模型均已加入或暂无模型', 'No more models available')}
                </SelectItem>
                {addableModels.map(m => {
                  const key = `${m.providerId}/${m.modelId}`;
                  return <SelectItem key={key} value={key}>{key} ({m.apiStyle})</SelectItem>;
                })}
              </SelectContent>
            </Select>
          </div>
        </div>

        {members.length > 0 && (
          <div className="routing-editor-members">
            <SortableList members={members} scrollable onMove={(from, to) => setMembers(arrayMove(members, from, to))}>{(member, index) => (
              <SortableRow id={member.id}>
                <span className="account-order">{index + 1}</span>
                <ProviderIcon id={member.providerId} small />
                <div className="routing-member-info">
                  <strong>{member.providerId}/{member.modelId}</strong>
                </div>
                <div className="row-actions">
                  <IconButton label={tr('上移', 'Move up')} disabled={index === 0} onClick={() => moveMember(index, index - 1)}><ArrowUp size={13} /></IconButton>
                  <IconButton label={tr('下移', 'Move down')} disabled={index === members.length - 1} onClick={() => moveMember(index, index + 1)}><ArrowDown size={13} /></IconButton>
                  <IconButton label={tr('移除成员', 'Remove')} onClick={() => setMembers(current => current.filter(m => m.id !== member.id))}><Trash2 size={13} /></IconButton>
                </div>
              </SortableRow>
            )}</SortableList>
          </div>
        )}

        <div className="dialog-actions">
          <Button onClick={onClose} disabled={busy.has('save-group')}>{tr('取消', 'Cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy.has('save-group')}>{tr('保存路由组', 'Save group')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
