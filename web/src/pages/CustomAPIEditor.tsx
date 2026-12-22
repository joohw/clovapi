import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button, Dialog, IconButton } from '../components/common';
import { useApp } from '../context';
import { customModelOptions, editCustomGroup, upsertVendor, groupCustomModels, maskAPIKey, modelSlug, type CustomAccount, type CustomGroup } from '../domain';
import type { APIAccount, Vendor, VendorModel } from '../types';
import { upsertAPIAccount } from '../domain';
import { ProxyPicker } from './Outbound';

function ProviderFields({ locked, name, setName, apiStyle, setApiStyle }: {
  locked: boolean;
  name: string;
  setName: (value: string) => void;
  apiStyle: string;
  setApiStyle: (value: string) => void;
}) {
  const { tr } = useApp();
  return (
    <div className="form-grid">
      <label className="field">
        {tr('供应商名称', 'Provider name')}
        <Input disabled={locked} value={name} onChange={event => setName(event.target.value)} placeholder={tr('留空使用自定义 API 分组', 'Leave empty to group under Custom API')} />
      </label>
      <label className="field">
        {tr('默认 API 格式', 'Default API format')}
        <Select disabled={locked} value={apiStyle} onValueChange={setApiStyle}>
          <SelectTrigger className="field-select" aria-label={tr('默认 API 格式', 'Default API format')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value="chat">OpenAI Chat Completions</SelectItem>
            <SelectItem value="responses">OpenAI Responses</SelectItem>
            <SelectItem value="message">Anthropic Messages</SelectItem>
            <SelectItem value="gemini">{tr('Gemini 协议', 'Gemini protocol')}</SelectItem>
            <SelectItem value="decision">OpenAI Decisions</SelectItem>
            <SelectItem value="gemini-decision">Gemini Decisions</SelectItem>
            <SelectItem value="systemone">TypeSafe Jev</SelectItem>
          </SelectContent>
        </Select>
      </label>
    </div>
  );
}

type ModelRow = { key: string; existing: boolean; model: VendorModel };

type CustomAPIProps = {
  modelsOnly?: boolean;
  vendor?: Vendor;
  apiAccount?: APIAccount;
  group?: CustomGroup;
  readOnOpen?: boolean;
  onClose: () => void;
};

export function CustomAPIForm({ vendor, apiAccount, group, modelsOnly = false, readOnOpen = false, onClose, active = true, saving, setSaving }: CustomAPIProps & {
  active?: boolean;
  saving: boolean;
  setSaving: (saving: boolean) => void;
}) {
  const { config, tr, mutate, notify } = useApp();
  const [name, setName] = useState(vendor?.name || '');
  const [apiStyle, setApiStyle] = useState(vendor?.apiStyle || group?.models[0]?.apiStyle || 'chat');
  const providerName = name.trim();
  const [baseUrl, setBaseUrl] = useState(group?.customAccount.baseUrl || apiAccount?.baseUrl || vendor?.baseUrl || '');
  const [apiKey, setApiKey] = useState(group?.customAccount.apiKey ?? apiAccount?.apiKey ?? vendor?.apiKey ?? '');
  const [label, setLabel] = useState(apiAccount?.label || '');
  const [outboundProxy, setOutboundProxy] = useState(group?.customAccount.outboundProxy ?? apiAccount?.outboundProxy ?? (modelsOnly ? vendor?.outboundProxy : '') ?? '');
  const accountOnly = !modelsOnly && Boolean(apiAccount || group);
  const [showKey, setShowKey] = useState(false);
  const [reading, setReading] = useState(readOnOpen);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<ModelRow[]>(() => (group?.models || vendor?.models || []).map(model => ({
    key: model.id, existing: true, model: { ...model, label: model.label || model.id, model: model.model || model.id },
  })));
  const account = { outboundProxy, baseUrl: baseUrl.trim(), apiKey: apiKey.trim() };
  const updateRow = (key: string, patch: Partial<VendorModel>) => {
    setRows(current => current.map(row => row.key === key ? { ...row, model: { ...row.model, ...patch } } : row));
  };
  const append = (models: VendorModel[]) => {
    const added = models.map(model => ({ key: crypto.randomUUID(), existing: false, model }));
    setRows(current => [...current, ...added]);
    setReading(false);
    setError('');
    requestAnimationFrame(() => {
      const list = listRef.current;
      if (list) list.scrollTop = list.scrollHeight;
    });
  };
  const validateAccount = () => {
    if (!URL.canParse(account.baseUrl) || !/^https?:\/\//i.test(account.baseUrl)) {
      setError(tr('请输入 HTTP 或 HTTPS 地址', 'Enter an HTTP or HTTPS URL'));
      return false;
    }
    if (!account.apiKey) {
      setError(tr('请输入 API Key', 'Enter an API key'));
      return false;
    }
    setError('');
    return true;
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || (!modelsOnly && !validateAccount())) return;
    const draft = rows.map(({ model }) => ({
      ...model, id: model.id.trim(), label: model.label.trim(), model: model.model.trim(),
    }));
    if (!accountOnly && (!draft.length || draft.some(model => !model.id || !model.label || !model.model))) {
      setError(tr('请添加模型并填写完整的模型信息', 'Add a model and complete all fields'));
      return;
    }
    setSaving(true);
    try {
      if (providerName) {
        if (providerName.toLowerCase() === 'custom api') throw new Error(tr('请留空以使用自定义 API 分组', 'Leave the name empty to use Custom API'));
        if (new Set(draft.map(model => model.id.toLowerCase())).size !== draft.length) {
          throw new Error(tr('模型 ID 不能重复', 'Duplicate model ID'));
        }
        if (vendor && modelsOnly) {
          await mutate(current => ({
            ...current,
            profiles: current.profiles.map(item => item.name === vendor.name ? { ...item, models: draft } : item),
          }));
        } else if (vendor && apiAccount) {
          await mutate(current => upsertAPIAccount(current, vendor.name, { ...apiAccount, ...account, label }, apiAccount.id));
        } else await mutate(current => upsertVendor(current, {
          name: providerName, kind: 'api', localProvider: '', subscriptionProviderId: '',
          modelAdapter: 'openai-compatible', apiStyle, ...account,
          accounts: [{ id: 'acc-1', label: tr('默认账号', 'Default account'), ...account }],
          models: draft.map(({ id, label, model, apiStyle }) => ({ id, label, model, apiStyle })),
        }));
      } else {
        await mutate(current => editCustomGroup(current, group?.customAccount, group?.models || [], account, accountOnly ? group?.models : draft));
      }
      notify(modelsOnly ? tr('模型列表已保存', 'Model list saved') : tr('自定义 API 已保存', 'Custom API saved'));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  if (!active) return null;
  if (reading) {
    const vendor = providerName ? undefined : config.profiles.find(item => item.name === 'Custom API');
    const originalIds = new Set(group?.models.map(model => model.id));
    const otherModels = (vendor?.models || []).filter(model => !originalIds.has(model.id));
    const sameAccount = vendor && groupCustomModels({ ...vendor, models: otherModels }).find(({ customAccount }) =>
      customAccount.apiKey === account.apiKey && customAccount.baseUrl.replace(/\/+$/, '') === account.baseUrl.replace(/\/+$/, '')
    );
    return <ModelPicker defaultStyle={group ? undefined : apiStyle} account={account} draft={[...rows.map(row => row.model), ...(sameAccount?.models || [])]}
      otherModels={otherModels} onBack={() => setReading(false)} onAdd={append} />;
  }

  return (
      <form onSubmit={submit}>
        {!modelsOnly && <>
        <div className="mb-4">
          <ProviderFields locked={!!vendor || !!group} name={group ? 'Custom API' : name} setName={setName} apiStyle={apiStyle} setApiStyle={setApiStyle} />
        </div>
        {apiAccount && <label className="field">{tr('账号名称 / 备注', 'Account label')}
          <Input value={label} onChange={event => setLabel(event.target.value)} />
        </label>}
        {(apiAccount || group) && <label className="field">{tr('出站代理', 'Outbound proxy')}
          <ProxyPicker endpoint={baseUrl} value={outboundProxy} onChange={setOutboundProxy} />
        </label>}
        <label className="field">
          Base URL
          <Input required type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://api.deepseek.com/v1" />
        </label>
        <label className="field">
          API Key
          <div className="password-input">
            <Input required type={showKey ? 'text' : 'password'} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="sk-…" />
            <IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
          </div>
        </label>
        </>}
        {!accountOnly && <>
        <div className="flex flex-wrap items-center justify-between">
          <h3>{tr('模型列表', 'Models')} ({rows.length})</h3>
          <div className="actions">
            <Button disabled={saving} onClick={() => { if (validateAccount()) setReading(true); }}>
              <RefreshCw />{tr('自动读取', 'Fetch models')}
            </Button>
            <Button disabled={saving} variant="ghost" onClick={() => append([{ id: '', model: '', label: '', apiStyle }])}>
              <Plus />{tr('添加模型', 'Add model')}
            </Button>
          </div>
        </div>
        <div className="group-model-list" ref={listRef}>
          <table>
            <thead><tr>
              <th>{tr('模型 ID', 'Model ID')}</th>
              <th>{tr('显示名称', 'Display name')}</th>
              <th>{tr('上游模型', 'Upstream model')}</th>
              <th>{tr('API 格式', 'API format')}</th>
              <th aria-label={tr('操作', 'Actions')} />
            </tr></thead>
            <tbody>{rows.map(({ key, existing, model }) => <tr key={key}>
              <td><Input aria-label={tr('模型 ID', 'Model ID')} required disabled={existing} value={model.id} onChange={e => updateRow(key, { id: e.target.value })} /></td>
              <td><Input aria-label={tr('显示名称', 'Display name')} required value={model.label} onChange={e => updateRow(key, { label: e.target.value })} /></td>
              <td><Input aria-label={tr('上游模型', 'Upstream model')} required value={model.model} onChange={e => {
                const upstream = e.target.value;
                const patch: Partial<VendorModel> = { model: upstream };
                if (!existing && (!model.id || model.id === modelSlug(model.model))) patch.id = upstream ? modelSlug(upstream) : '';
                if (!model.label || model.label === model.model) patch.label = upstream;
                updateRow(key, patch);
              }} /></td>
              <td>
                <Select value={model.apiStyle} onValueChange={apiStyle => updateRow(key, { apiStyle })}>
                  <SelectTrigger size="sm" aria-label={tr('API 格式', 'API format')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {['chat', 'responses', 'message', 'gemini', 'decision', 'gemini-decision', 'systemone'].map(style => (
                      <SelectItem key={style} value={style} className="py-1.5">{style}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </td>
              <td><IconButton type="button" label={tr('移除模型', 'Remove model')} disabled={Boolean(group) && rows.length === 1}
                onClick={() => setRows(current => current.filter(row => row.key !== key))}><Trash2 size={14} /></IconButton></td>
            </tr>)}</tbody>
          </table>
          {!rows.length && <p className="muted text-center py-3">{tr('自动读取上游模型，或手动添加模型。', 'Fetch available models or add one manually.')}</p>}
        </div>
        </>}
        {error && <p role="alert" className="mt-2 text-destructive wrap-anywhere">{error}</p>}
        <div className="dialog-actions">
          <Button onClick={onClose} disabled={saving}>{tr('取消', 'Cancel')}</Button>
          <Button type="submit" variant="primary" disabled={!accountOnly && !rows.length} busy={saving}>
            {accountOnly ? tr('保存账号', 'Save account') : tr('保存', 'Save')}
          </Button>
        </div>
      </form>
  );
}

function ModelPicker({ defaultStyle, account, draft, otherModels, onBack, onAdd }: {
  defaultStyle?: string;
  account: CustomAccount;
  draft: VendorModel[];
  otherModels: VendorModel[];
  onBack: () => void;
  onAdd: (models: VendorModel[]) => void;
}) {
  const { api, tr } = useApp();
  const [models, setModels] = useState<VendorModel[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { baseUrl, apiKey, outboundProxy } = account;
  const styles = new Set(draft.map(model => model.apiStyle));
  const apiStyle = defaultStyle ?? (styles.size === 1 ? draft[0].apiStyle : 'chat');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.previewModels({ baseUrl, apiKey, apiStyle, outboundProxy }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.ok) setModels(result.models || []);
      else setError(result.error || 'Request failed');
      setLoading(false);
    });
    return () => controller.abort();
  }, [api, apiKey, baseUrl, apiStyle, outboundProxy, revision]);

  const options = useMemo(() => customModelOptions(models, draft, otherModels), [models, draft, otherModels]);
  const search = query.trim().toLowerCase();
  const visible = options.filter(({ model }) => [model.model, model.label, model.id].some(text => text.toLowerCase().includes(search)));
  const available = visible.filter(item => !item.added);
  const chosen = options.filter(({ model, added }) => !added && selected.has(model.model));
  const all = available.length > 0 && available.every(({ model }) => selected.has(model.model));
  const partial = !all && available.some(({ model }) => selected.has(model.model));
  const toggle = (items: typeof options, checked: boolean) => {
    const next = new Set(selected);
    for (const { model } of items) {
      if (checked) next.add(model.model);
      else next.delete(model.model);
    }
    setSelected(next);
  };

  return <Dialog wide title={tr('读取上游模型', 'Fetch available models')}
    description={`${baseUrl} · ${maskAPIKey(apiKey)}`} onClose={onBack}>
    <div className="model-picker">
      <div className="flex items-center gap-3">
        <label className="search">
          <Search size={16} />
          <Input autoFocus value={query} onChange={e => setQuery(e.target.value)}
            placeholder={tr('搜索模型…', 'Search models…')} aria-label={tr('搜索模型', 'Search models')} />
        </label>
        <Button busy={loading} onClick={() => setRevision(value => value + 1)}>
          <RefreshCw />{tr('重新读取', 'Refresh')}
        </Button>
      </div>
      {error && <p role="alert" className="mt-3 text-destructive wrap-anywhere">
        {tr('读取失败，可返回手动添加模型。', 'Fetch failed. Go back to add models manually.')} {error}
      </p>}
      <div className="group-model-list" aria-busy={loading}>
        <div className="model-picker-header">
          <div className="flex items-center gap-4">
            <label>
              <input type="checkbox" checked={all} disabled={!available.length || loading}
                ref={input => { if (input) input.indeterminate = partial; }}
                onChange={e => toggle(available, e.target.checked)} />
              {search ? tr('全选搜索结果', 'Select matches') : tr('全选', 'Select all')}
            </label>
            <button type="button" className="text-muted-foreground hover:text-foreground disabled:hover:text-muted-foreground"
              disabled={!selected.size} onClick={() => setSelected(new Set())}>
              {tr('全不选', 'Deselect all')}
            </button>
          </div>
          <span className="muted">{tr(`共 ${models.length} 个模型 · 已选 ${chosen.length} 个新模型`, `${models.length} models · ${chosen.length} new selected`)}</span>
        </div>
        {visible.map(item => <label key={item.model.model} className="model-picker-row">
          <input type="checkbox" checked={!item.added && selected.has(item.model.model)} disabled={item.added || loading}
            onChange={e => toggle([item], e.target.checked)} />
          <span className="min-w-0 wrap-anywhere">{item.model.model}</span>
          {item.model.label !== item.model.model && <span className="muted truncate">{item.model.label}</span>}
          {item.added && <span className="protocol-tag ml-auto">{tr('已添加', 'Added')}</span>}
        </label>)}
        {loading && <p role="status" className="muted text-center py-4">{tr('正在读取模型…', 'Fetching models…')}</p>}
        {!loading && !error && !visible.length && <p className="muted text-center py-4">{tr('没有匹配的模型', 'No matching models')}</p>}
      </div>
      <div className="dialog-actions">
        <Button onClick={onBack}>{tr('取消', 'Cancel')}</Button>
        <Button variant="primary" disabled={loading || !chosen.length} onClick={() => onAdd(chosen.map(item => defaultStyle ? { ...item.model, apiStyle: defaultStyle } : item.model))}>
          {tr('保存所选', 'Save selection')}
        </Button>
      </div>
    </div>
  </Dialog>;
}
