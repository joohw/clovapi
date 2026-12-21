import { ModelStatus } from '../components/ModelStatus';
import { arrayMove } from '@dnd-kit/sortable';
import { SortableList, SortableRow } from '../components/SortableList';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronRight, GitFork, Pencil, PlugZap, Plus, Power, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../context';
import { defaultGroupMembers, MAX_GROUP_MODELS, groupSlug, pickGroupMember, removeRoutingGroup, reorderGroupMember, saveRoutingGroup } from '../domain';
import type { BackendHealth, ModelListItem, RoutingGroup, RoutingGroupMember, RoutingStrategy } from '../types';
import { useModelTests } from '../model-tests';
import { Button, Confirm, CopyButton, Dialog, Empty, IconButton, PageHeading, ProviderIcon, ProviderName } from '../components/common';

function groupDescription(raw: string, tr: ReturnType<typeof useApp>['tr']) {
  const agent = /^Auto-managed routing group for (.+)$/.exec(raw)?.[1];
  return agent ? tr(`${agent} 的自动管理路由组`, raw) : raw;
}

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
    const members = defaultGroupMembers(availableModels);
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
  const updateMembers = (id: string, change: (members: RoutingGroupMember[]) => RoutingGroupMember[]) =>
    mutate(current => {
      const group = current.routingGroups.find(g => g.id === id);
      if (!group) throw new Error(tr('路由组已删除', 'Group removed'));
      return saveRoutingGroup(current, { ...group, members: change(group.members) }, id);
    });

  return <>
    <PageHeading
      title={tr('路由', 'Routing')}
      description={tr('将多个供应商与模型编排为一组路由配置，让 Agent 通过单一模型 ID 自动故障转移、轮询或一键切换。', 'Group models across providers into one virtual model ID for agent failover, rotation, or instant switching.')}
    >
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
                  {group.description && <span className="muted">· {groupDescription(group.description, tr)}</span>}
                </div>
              </div>
              <div className="actions">
                {!group.enabled && <IconButton
                  label={tr('启用路由组', 'Enable group')}
                  onClick={() => void run(`enable-group:${group.id}`, () => mutate(current => ({
                    ...current,
                    routingGroups: current.routingGroups.map(g => g.id === group.id ? { ...g, enabled: true } : g),
                  })))}
                >
                  <Power size={14} />
                </IconButton>}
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
                const testState = tests[unifiedId];
                const isPicked = group.strategy === 'manual' && activeManualId === member.id;
                return (
                  <SortableRow dragWholeRow id={member.id} className={`routing-member-row ${member.enabled ? '' : 'muted-row'} ${isPicked ? 'picked' : ''}`}>
                    <span className="account-order">{index + 1}</span>
                    <ProviderIcon id={member.providerId} small />
                    <div className="routing-member-info">
                      <strong>{unifiedId}</strong>
                      <span className="muted"><ProviderName id={member.providerId} /></span>
                    </div>

                    <ModelStatus testState={testState} health={health[unifiedId.toLowerCase()]} />

                    <div className="row-actions">
                      {group.strategy === 'manual' && member.enabled && (
                        <Button
                          variant={isPicked ? 'primary' : 'ghost'}
                          onClick={() => void run(`pick:${group.id}`, () => mutate(current => pickGroupMember(current, group.id, member.id)))}
                        >
                          {isPicked ? tr('当前使用', 'Active') : tr('切换至此', 'Use')}
                        </Button>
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
                      <IconButton label={tr('移除模型', 'Remove model')} onClick={() => setConfirm({
                        title: tr('从路由组移除模型？', 'Remove model from group?'),
                        description: `${group.name} · ${unifiedId}`,
                        action: () => updateMembers(group.id, items => items.filter(m => m.id !== member.id)),
                      })}>
                        <Trash2 size={13} />
                      </IconButton>
                    </div>
                  </SortableRow>
                );
              }}</SortableList> : (
                <div className="subtle-empty">
                  {tr('此路由组还没有成员模型。', 'No models in this group yet.')}
                </div>
              )}
            </div>
            <MemberPicker models={availableModels} members={group.members} onAdd={member =>
              void run(`add:${group.id}`, () => updateMembers(group.id, items =>
                items.some(m => m.id === member.id) ? items : [...items, member]))
            } />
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
  availableModels: ModelListItem[];
  onClose: () => void;
}) {
  const { tr, mutate, run, busy } = useApp();
  const [name, setName] = useState(group?.name || '');
  const [id, setId] = useState(group?.id || '');
  const [idEdited, setIdEdited] = useState(Boolean(group));
  const initialDescription = groupDescription(group?.description || '', tr);
  const [description, setDescription] = useState(initialDescription);
  const [strategy, setStrategy] = useState<RoutingStrategy>(group?.strategy || 'priority');
  const [members, setMembers] = useState<RoutingGroupMember[]>(() => group ? [] : defaultGroupMembers(availableModels));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('save-group', async () => {
      if (!group && !members.length) throw new Error(tr('请至少添加一个成员模型', 'Add at least one model to this group'));
      await mutate(current => {
        const latest = group && current.routingGroups.find(item => item.id === group.id);
        if (group && !latest) throw new Error(tr('路由组已删除', 'Group removed'));
        return saveRoutingGroup(current, {
          id: id.trim(),
          name: name.trim(),
          description: description === initialDescription ? latest?.description : description.trim(),
          strategy,
          pick: latest?.pick,
          enabled: latest?.enabled ?? true,
          members: latest?.members ?? members,
        }, group?.id);
      });
    }, tr('路由组已保存', 'Routing group saved'));
    if (ok) onClose();
  };

  return (
    <Dialog
      wide={!group}
      title={group ? tr('编辑路由组', 'Edit routing group') : tr('新建路由组', 'New routing group')}
      description={group ? undefined : tr('编排多个模型作为一个统一虚拟模型供 Agent 调用。', 'Configure an ordered model pool exposed as one virtual model ID for agents.')}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="form-grid" style={group ? { gridTemplateColumns: '1fr' } : undefined}>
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

        {!group && <>
          <MemberPicker models={availableModels} members={members} onAdd={member => setMembers([...members, member])} />

          {members.length > 0 && (
            <div className="routing-editor-members">
              <SortableList members={members} scrollable onMove={(from, to) => setMembers(arrayMove(members, from, to))}>{(member, index) => (
                <SortableRow dragWholeRow id={member.id} className="routing-member-row">
                  <span className="account-order">{index + 1}</span>
                  <ProviderIcon id={member.providerId} small />
                  <div className="routing-member-info">
                    <strong>{member.providerId}/{member.modelId}</strong>
                  </div>
                  <div className="row-actions">
                    <IconButton label={tr('移除成员', 'Remove')} onClick={() => setMembers(current => current.filter(m => m.id !== member.id))}><Trash2 size={13} /></IconButton>
                  </div>
                </SortableRow>
              )}</SortableList>
            </div>
          )}
        </>}

        <div className="dialog-actions">
          <Button onClick={onClose} disabled={busy.has('save-group')}>{tr('取消', 'Cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy.has('save-group')}>{tr('保存路由组', 'Save group')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function MemberPicker({ models, members, onAdd }: {
  models: ModelListItem[];
  members: RoutingGroupMember[];
  onAdd: (member: RoutingGroupMember) => void;
}) {
  const { tr } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) searchInput.current?.focus();
  }, [open]);
  const full = members.length >= MAX_GROUP_MODELS;
  const choices = useMemo(() => {
    const used = new Set(members.map(m => `${m.providerId}/${m.modelId}`));
    return models.filter(m => !used.has(`${m.providerId}/${m.modelId}`));
  }, [models, members]);
  const search = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const results = new Map<string, ModelListItem[]>();
    if (!open) return results;
    const terms = search.split(/\s+/);
    for (const model of choices) {
      const { providerId, modelId, vendorName, label } = model;
      const text = `${providerId}/${modelId} ${vendorName} ${label}`.toLowerCase();
      if (!terms.every(term => text.includes(term))) continue;
      const group = results.get(providerId);
      if (group) group.push(model);
      else results.set(providerId, [model]);
    }
    return results;
  }, [choices, open, search]);

  const add = ({ providerId, modelId }: ModelListItem) => {
    if (full) return;
    onAdd({ id: `${providerId}/${modelId}`, providerId, modelId, enabled: true, weight: 1 });
    setOpen(false);
  };
  const title = tr('添加模型', 'Add model');
  const placeholder = tr('搜索供应商、模型名称或 ID', 'Search providers, model names or IDs');
  return <div className="routing-picker">
    <Button disabled={full || !choices.length} onClick={() => { setQuery(''); setOpen(true); }}>
      <Plus size={14} />
      {full ? tr('已达模型上限', 'Model limit reached') :
        choices.length ? title : tr('暂无可添加模型', 'No available models')}
    </Button>
    <span className="muted">{members.length} / {MAX_GROUP_MODELS}</span>
    {open && <Dialog title={title} onClose={() => setOpen(false)}>
      <Input ref={searchInput} type="search" value={query} aria-label={placeholder} placeholder={placeholder}
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          const first = groups.values().next().value;
          if (search && first?.length === 1 && groups.size === 1) add(first[0]);
        }}
      />
      <div className="routing-results" key={search}>
        {!groups.size && <div className="subtle-empty">{tr('没有匹配的模型', 'No matching models')}</div>}
        {Array.from(groups, ([id, items]) => (
          <details key={id} open={Boolean(search) || groups.size === 1}>
            <summary>
              <ChevronRight size={14} />
              <ProviderIcon id={id} small />
              <strong>{items[0].vendorName || id}</strong>
              <span className="muted">{items.length}</span>
            </summary>
            {items.map(model => (
              <button type="button" key={model.modelId} onClick={() => add(model)}>
                <span>
                  <strong>{model.label || model.modelId}</strong>
                  <small className="muted">{id}/{model.modelId}</small>
                </span>
                <Plus size={14} />
              </button>
            ))}
          </details>
        ))}
      </div>
    </Dialog>}
  </div>;
}
