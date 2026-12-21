import { quotaDisplay, endpointKey, proxyUsage } from '../domain';
import { ProxyPicker, proxyLabel, useProxyOptions } from './Outbound';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, CircleAlert, Eye, EyeOff, FolderSearch, Globe, LoaderCircle, Pencil, PlugZap, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { checked, useApp } from '../context';
import { type Configuration, type CustomAccount, type CustomGroup, effectiveAPIAccounts, groupCustomModels, maskAPIKey, matchVendorPreset, modelSlug, providerId, removeAccount, removeAPIAccount, removeCustomGroup, removeVendor, reorderAccounts, reorderAPIAccounts, saveModel, sliceProviderModels, upsertAPIAccount, upsertVendor } from '../domain';
import type { APIAccount, DiscoveredSource, Preset, PresetCategory, SubscriptionAccount, Vendor, VendorModel, VendorUsageResult } from '../types';
import { CustomAPIEditor, CustomAPIForm, ProviderFields } from './CustomAPIEditor';
import { SortableList, SortableRow } from '../components/SortableList';
import { useModelTests } from '../model-tests';
import { Button, Confirm, CopyButton, Dialog, Empty, IconButton, PageHeading, ProviderIcon, ProviderName } from '../components/common';

function collectVendorModels(vendor: Vendor, accounts: SubscriptionAccount[]): VendorModel[] {
  if (vendor.kind !== 'subscription') return vendor.models;
  const merged: VendorModel[] = [];
  const seen = new Set<string>();
  const add = (list: VendorModel[] | undefined) => {
    for (const item of list || []) {
      const key = item.id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  };
  add(vendor.models);
  for (const account of accounts) {
    add(account.models);
  }
  return merged;
}

type ProviderCategory = PresetCategory | 'custom';
type ProviderGroup = { vendor: Vendor; models: VendorModel[]; key: string; customAccount?: CustomAccount };

function providerGroups(vendor: Vendor, accounts: SubscriptionAccount[]): ProviderGroup[] {
  const models = collectVendorModels(vendor, accounts);
  if (vendor.kind !== 'api' || vendor.name !== 'Custom API' || !models.length) {
    return [{ vendor, models, key: vendor.name }];
  }

  return groupCustomModels(vendor).map(group => ({
    ...group,
    vendor,
    key: JSON.stringify([vendor.name, group.models[0].id]),
  }));
}

export function Providers() {
  const { config, api, presets, busy, run, refresh, mutate, subscriptions, notify, tr } = useApp();
  const [search, setSearch] = useState('');
  const [providerEditor, setProviderEditor] = useState<{ vendor?: Vendor; category?: ProviderCategory } | null>(null);
  const [modelEditor, setModelEditor] = useState<{ vendor: Vendor; model?: VendorModel; customAccount?: CustomAccount } | null>(null);
  const proxyCounts = useMemo(() => proxyUsage(config), [config]);
  function proxyBadge(choice: string | undefined, endpoint: string) {
    const address = choice || config.proxy?.outboundProxy;
    if (!address) return null;
    const count = proxyCounts.get(address)?.get(endpointKey(endpoint))?.length;
    return <span className="protocol-tag" title={tr('同一端点使用该代理的账号数', 'Accounts on this endpoint using this proxy')}>
      {proxyLabel(config, address)}{count ? ' · ' + count : ''}
    </span>;
  }
  const [customEditor, setCustomEditor] = useState<{ group: CustomGroup; readOnOpen?: boolean } | null>(null);
  const [apiAccountEditor, setApiAccountEditor] = useState<{ vendor: Vendor; account?: APIAccount } | null>(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredSource[]>([]);
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => Promise<void> } | null>(null);
  const [localDelete, setLocalDelete] = useState<{ title: string; removeFiles: boolean; sources: DiscoveredSource[]; change: (current: Configuration) => Configuration } | null>(null);
  const chooseRemoval = (title: string, description: string, change: (current: Configuration) => Configuration, vendor?: string, account?: string) => run('prepare-delete', async () => {
    const scan = checked(await api.discoveryScan());
    const sources = (scan.sources || []).filter(s => s.sourcePath && s.managedAccount && s.managedVendor === vendor && (!account || s.managedAccount === account));
    if (sources.length) setLocalDelete({ title, sources, change, removeFiles: false });
    else setConfirm({ title, description, action: () => mutate(change) });
  });

  const [usage, setUsage] = useState<Record<string, VendorUsageResult>>({});
  const [expandedVendors, setExpandedVendors] = useState<Record<string, boolean>>({});
  const usageFetchedAt = useRef<Record<string, number>>({});
  const { tests, test } = useModelTests();

  const scanLocal = (openDialog = true, forceSync = false) => run('scan-local', async () => {
    if (forceSync) await refresh();
    const res = checked(await api.discoveryScan());
    setDiscovered(res.sources || []);
    if (openDialog) setDiscoveryOpen(true);
  });

  const importLocal = (ids?: string[]) => run('import-local', async () => {
    const res = checked(await api.discoveryImport(ids));
    await refresh();
    const scanRes = await api.discoveryScan();
    if (scanRes.ok) setDiscovered(scanRes.sources || []);
    const count = res.importedCount || 0;
    if (res.warnings?.length) {
      notify(tr(`已纳入 ${count} 项，部分同步提示：${res.warnings[0]}`, `Unified ${count} item(s), warning: ${res.warnings[0]}`));
    } else {
      notify(tr(`已纳入 ${count} 项本机配置`, `Unified ${count} local source(s)`));
    }
    if (!ids) setDiscoveryOpen(false);
  });

  const ollamaVendor = config.profiles.find(vendor => vendor.kind === 'local' || providerId(vendor) === 'ollama');
  const subscriptionVendors = ['codex', 'claude-code', 'gemini-cli', 'copilot'].map(id => ({
    id, vendor: config.profiles.find(vendor => vendor.kind === 'subscription' && vendor.subscriptionProviderId === id),
  }));

  const visibleVendors = useMemo(() => config.profiles.filter(vendor => {
    const id = providerId(vendor);
    if (vendor.kind === 'local' || id === 'ollama') return vendor.models.length > 0;
    if (vendor.kind === 'api') return vendor.name !== 'Custom API' || vendor.models.length > 0;
    return vendor.models.length > 0 || config.subscriptionAccounts.some(account => account.providerId === id)
      || subscriptions.some(item => item.id === id && item.loggedIn) || busy.has(`login:${id}`);
  }), [config.profiles, config.subscriptionAccounts, subscriptions, busy]);

  const totalModels = useMemo(() => visibleVendors.reduce((sum, vendor) => {
    const id = providerId(vendor);
    const accounts = vendor.kind === 'subscription' ? config.subscriptionAccounts.filter(a => a.providerId === id) : [];
    return sum + collectVendorModels(vendor, accounts).length;
  }, 0), [visibleVendors, config.subscriptionAccounts]);

  const query = search.trim().toLowerCase();
  const groups = useMemo(() => visibleVendors.flatMap(vendor => {
      const id = providerId(vendor);
      const accounts = vendor.kind === 'subscription'
        ? config.subscriptionAccounts.filter(account => account.providerId === id)
        : [];
      return providerGroups(vendor, accounts).map(group => ({ ...group, id, accounts }));
  }), [visibleVendors, config.subscriptionAccounts]);

  const filteredEntries = useMemo(() => {
    return groups.flatMap(({ vendor, id, accounts, models: vendorModels, key, customAccount }) => {
      if (!query) {
        return [{ vendor, id, accounts, key, customAccount, vendorModels, shownAccounts: accounts, shownModels: vendorModels }];
      }
      const vendorMatches = `${vendor.name} ${id} ${customAccount?.baseUrl || vendor.baseUrl} ${maskAPIKey(customAccount?.apiKey)}`.toLowerCase().includes(query);
      const shownAccounts = vendorMatches
        ? accounts
        : accounts.filter(account => `${account.accountName || ''} ${account.email || ''} ${account.label} ${account.plan || ''}`.toLowerCase().includes(query));
      const shownModels = vendorMatches
        ? vendorModels
        : vendorModels.filter(model => `${model.label} ${model.model} ${model.id} ${id}/${model.id} ${model.apiStyle}`.toLowerCase().includes(query));
      if (!vendorMatches && shownAccounts.length === 0 && shownModels.length === 0) return [];
      return [{ vendor, id, accounts, key, customAccount, vendorModels, shownAccounts, shownModels }];
    });
  }, [groups, query]);

  const refreshSingleUsage = async (vendorName: string, credentialRef?: string, stateKeyOverride?: string) => {
    const cacheKey = credentialRef ? `${vendorName}::${credentialRef}` : vendorName;
    const stateKey = stateKeyOverride
      || (credentialRef ? (config.subscriptionAccounts.find(a => a.credentialRef === credentialRef)?.id || `${vendorName}::${credentialRef}`) : vendorName);
    usageFetchedAt.current[cacheKey] = Date.now();
    try {
      const result = await api.profilesUsage(vendorName, credentialRef);
      if (result.ok) {
        setUsage(current => ({ ...current, [stateKey]: result }));
      }
    } catch {
      /* quiet background quota refresh */
    }
  };

  useEffect(() => {
    let active = true;
    const now = Date.now();
    const ttlMs = 60_000;
    const targets: Array<{ cacheKey: string; stateKey: string; vendorName: string; credentialRef?: string }> = [];

    for (const vendor of visibleVendors) {
      const id = providerId(vendor);
      if (vendor.kind === 'subscription') {
        const accounts = config.subscriptionAccounts.filter(account => account.providerId === id);
        if (accounts.length > 0) {
          for (const account of accounts) {
            targets.push({
              cacheKey: `${vendor.name}::${account.credentialRef}`,
              stateKey: account.id,
              vendorName: vendor.name,
              credentialRef: account.credentialRef,
            });
          }
        } else if (subscriptions.some(item => item.id === id && item.loggedIn)) {
          targets.push({ cacheKey: vendor.name, stateKey: vendor.name, vendorName: vendor.name });
        }
      } else if (vendor.kind === 'api' && vendor.usageSupported) {
        if (vendor.accounts && vendor.accounts.length > 0) {
          for (const acc of vendor.accounts) {
            const key = `${vendor.name}::${acc.id}`;
            targets.push({
              cacheKey: key,
              stateKey: key,
              vendorName: vendor.name,
              credentialRef: acc.id,
            });
          }
        } else {
          targets.push({ cacheKey: vendor.name, stateKey: vendor.name, vendorName: vendor.name });
        }
      }
    }

    for (const target of targets) {
      const prev = usageFetchedAt.current[target.cacheKey] || 0;
      if (now - prev < ttlMs) continue;
      usageFetchedAt.current[target.cacheKey] = now;
      void api.profilesUsage(target.vendorName, target.credentialRef)
        .then(result => {
          if (active && result.ok) {
            setUsage(current => ({ ...current, [target.stateKey]: result }));
          }
        })
        .catch(() => {});
    }

    return () => { active = false; };
  }, [api, visibleVendors, config.subscriptionAccounts, subscriptions]);

  const fetchModels = (vendor: Vendor, account?: SubscriptionAccount, apiAccount?: APIAccount) => run(`fetch:${account?.id || (apiAccount ? `${vendor.name}::${apiAccount.id}` : vendor.name)}`, async () => {
    const ref = account?.credentialRef || apiAccount?.id || '';
    checked(await api.profilesListModels(vendor.name, ref));
    if (vendor.kind === 'subscription' || vendor.usageSupported) {
      const stateKey = account?.id || (apiAccount ? `${vendor.name}::${apiAccount.id}` : vendor.name);
      void refreshSingleUsage(vendor.name, ref || undefined, stateKey);
    }
    await refresh();
  }, tr('模型列表已更新', 'Model list updated'));

  const addAccount = (vendor: Vendor) => run(`login:${providerId(vendor)}`, async () => {
    const provider = providerId(vendor);
    const id = `${provider}-${crypto.randomUUID().slice(0, 8)}`;
    const credentialRef = `subscription/${id}.json`;
    const result = await api.authLogin({ provider, credentialRef });
    if (result.cancelled) return;
    checked(result);
    await mutate(current => ({
      ...current,
      subscriptionAccounts: [
        ...current.subscriptionAccounts,
        {
          id,
          providerId: provider,
          credentialRef,
          label: vendor.name,
          status: 'active',
          models: [],
        },
      ],
    }));
    checked(await api.profilesListModels(vendor.name, credentialRef));
    await refresh();
  });

  const renderAddMenu = (align: 'start' | 'center' | 'end' = 'end') => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="primary" className="provider-add-trigger rounded-full">
          <Plus size={15} />
          {tr('添加供应商', 'Add provider')}
          <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="provider-add-options">
        <DropdownMenuLabel>{tr('API 供应商', 'API Providers')}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => setProviderEditor({ category: 'official' })}>
          <ProviderIcon id="openai" small />
          <span>{tr('官方 API（OpenAI / Anthropic / Gemini / Grok / DeepSeek / MiniMax…）', 'Official API (OpenAI / Anthropic / Gemini / Grok / DeepSeek…)')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setProviderEditor({ category: 'coding-plan' })}>
          <ProviderIcon id="minimax-code" small />
          <span>{tr('Coding Plan 套餐（OpenCode Go / MiniMax Code / Kimi Code…）', 'Coding Plan (OpenCode Go / MiniMax Code / Kimi Code…)')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setProviderEditor({ category: 'aggregator' })}>
          <ProviderIcon id="openrouter" small />
          <span>{tr('聚合网关 / 平台（OpenRouter / SiliconFlow / Groq…）', 'Aggregator / Platform (OpenRouter / SiliconFlow / Groq…)')}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{tr('官方订阅（OAuth）', 'Subscriptions (OAuth)')}</DropdownMenuLabel>
        {subscriptionVendors.map(({ id, vendor }) => (
          <DropdownMenuItem
            key={id}
            disabled={!vendor || busy.has(`login:${id}`)}
            onSelect={() => { if (vendor) void addAccount(vendor); }}
          >
            <ProviderIcon id={id} small />
            <span><ProviderName id={id} /> {id === 'gemini-cli' ? tr('Code Assist（需组织许可）', 'Code Assist (organization license required)') : tr('订阅', 'subscription')}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{tr('自定义 API 与本地模型', 'Custom API & Local Models')}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => setProviderEditor({ category: 'custom' })}>
          <ProviderIcon id="custom" small />
          <span>{tr('自定义 API', 'Custom API')}</span>
        </DropdownMenuItem>
        {ollamaVendor && (
          <DropdownMenuItem
            disabled={busy.has(`fetch:${ollamaVendor.name}`)}
            onSelect={() => void fetchModels(ollamaVendor)}
          >
            <ProviderIcon id="ollama" small />
            <span>{tr('扫描本地 Ollama', 'Scan local Ollama')}</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return <>
    <PageHeading
      title={tr('供应商', 'Providers')}
      description={tr('自动扫描并统一管理本机配置、官方 API、订阅账号与自定义端点。', 'Automatically unifies local configs, official APIs, subscriptions, and custom endpoints.')}
    >
      <Button variant="default" busy={busy.has('scan-local')} onClick={() => void scanLocal(true)}>
        <FolderSearch size={15} />
        {tr('本机配置状态', 'Local sources')}
      </Button>
      {renderAddMenu('end')}
    </PageHeading>

    {visibleVendors.length > 0 && (
      <div className="provider-toolbar">
        <span className="provider-summary muted">
          {tr(`${visibleVendors.length} 个供应商 · ${totalModels} 个模型`, `${visibleVendors.length} providers · ${totalModels} models`)}
        </span>
        <label className="search">
          <Search size={16} />
          <Input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder={tr('搜索供应商、账号或模型…', 'Search providers, accounts, or models…')}
            aria-label={tr('搜索供应商或模型', 'Search providers or models')}
          />
        </label>
      </div>
    )}

    <div className="provider-list" role="region" tabIndex={0} aria-label={tr('已添加的供应商', 'Added providers')}>
      {filteredEntries.length ? filteredEntries.map(({ vendor, id, accounts, key, customAccount, vendorModels, shownAccounts, shownModels }) => {
        const isNamedAPI = vendor.kind === 'api' && vendor.name !== 'Custom API';
        const isCustomAPI = vendor.kind === 'api' && vendor.name === 'Custom API';
        const matchedPreset = matchVendorPreset(vendor, presets);
        const categoryTag = isCustomAPI
          ? tr('自定义 API', 'Custom API')
          : matchedPreset?.category === 'official'
            ? tr('官方 API', 'Official API')
            : matchedPreset?.category === 'coding-plan'
              ? 'Coding Plan'
              : matchedPreset?.category === 'aggregator'
                ? tr('聚合平台', 'Aggregator')
                : '';
        const apiAccounts = isNamedAPI ? effectiveAPIAccounts(vendor) : [];
        const hasPersistedAPIAccounts = Boolean(vendor.accounts && vendor.accounts.length > 0);
        const loggedIn = accounts.length > 0 || subscriptions.some(item => item.id === id && item.loggedIn);
        return <section className="panel provider-panel" key={key}>
          <div className="provider-heading">
            <div className="provider-identity">
              <ProviderIcon id={matchedPreset?.id || id} />
              <div>
                <h2>
                  <ProviderName id={id} fallback={vendor.name} />
                  <span className="type-tag">
                    {vendor.kind === 'subscription' ? tr('官方订阅', 'Subscription') : vendor.kind === 'local' ? tr('本地模型', 'Local') : categoryTag || id}
                  </span>
                  {vendor.kind === 'api' && !isCustomAPI && categoryTag && <span className="type-tag">{matchedPreset?.id || id}</span>}
                </h2>
                <p>
                  {vendorModels.length} {tr('个模型', 'models')}
                  {vendor.kind === 'subscription' && <> · {accounts.length} {tr('个账号', 'accounts')} · {loggedIn ? tr('已连接', 'Connected') : tr('未登录', 'Not connected')}</>}
                  {customAccount && <> · 1 {tr('个账号', 'account')}</>}
                  {isNamedAPI && <> · {apiAccounts.length} {tr('个账号', 'accounts')}</>}
                  {isNamedAPI && apiAccounts.length === 0 && vendor.baseUrl && <> · <code>{vendor.baseUrl}</code></>}
                  {isNamedAPI && apiAccounts.length === 0 && vendor.outboundProxy && <> · <span className="protocol-tag">{proxyLabel(config, vendor.outboundProxy)}</span></>}
                </p>
                {isNamedAPI && apiAccounts.length === 0 && vendor.usageSupported && <Usage value={usage[vendor.name]} />}
                {vendor.kind === 'subscription' && accounts.length === 0 && loggedIn && <Usage value={usage[vendor.name]} />}
              </div>
            </div>
            <div className="actions">
              {vendor.kind === 'subscription' && <>
                {busy.has(`login:${id}`) && <Button onClick={() => void api.cancelAuthLogin(id)}>{tr('取消登录', 'Cancel sign-in')}</Button>}
                <Button variant="ghost" disabled={busy.has(`login:${id}`)} onClick={() => void addAccount(vendor)}>
                  <Plus size={14} />{tr('添加账号', 'Add account')}
                </Button>
                {(accounts.length > 0 || loggedIn) && (
                  <IconButton
                    label={tr('刷新订阅模型', 'Refresh subscription models')}
                    disabled={busy.has(`fetch:${accounts[0]?.id || vendor.name}`)}
                    onClick={() => void fetchModels(vendor, accounts[0])}
                  >
                    <RefreshCw size={14} className={busy.has(`fetch:${accounts[0]?.id || vendor.name}`) ? 'spin' : ''} />
                  </IconButton>
                )}
                {accounts.length === 0 && (loggedIn || vendorModels.length > 0) && (
                  <IconButton
                    label={tr('断开订阅连接', 'Disconnect subscription')}
                    onClick={() => setConfirm({
                      title: tr('断开订阅连接？', 'Disconnect subscription?'),
                      description: `${vendor.name} — ${tr('将移除本地凭据与订阅模型缓存。', 'Local credentials and cached subscription models will be removed.')}`,
                      action: async () => {
                        checked(await api.authLogout(id));
                        await refresh();
                      },
                    })}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                )}
              </>}
              {vendor.kind === 'api' && <>
                {isNamedAPI && (
                  <Button variant="ghost" onClick={() => setApiAccountEditor({ vendor })}><Plus size={14} />{tr('添加账号', 'Add account')}</Button>
                )}
                <Button variant="ghost" onClick={() => setModelEditor({ vendor, customAccount })}><Plus size={14} />{tr('添加模型', 'Add model')}</Button>
                {vendor.modelAdapter !== 'manual' && vendor.baseUrl && (
                  <IconButton label={tr('拉取上游模型', 'Fetch models')} disabled={busy.has(`fetch:${vendor.name}`)} onClick={() => void fetchModels(vendor)}>
                    <RefreshCw size={14} className={busy.has(`fetch:${vendor.name}`) ? 'spin' : ''} />
                  </IconButton>
                )}
                {customAccount && <>
                  <IconButton label={tr('自动读取模型', 'Fetch available models')}
                    onClick={() => setCustomEditor({ group: { customAccount, models: vendorModels }, readOnOpen: true })}>
                    <RefreshCw size={14} />
                  </IconButton>
                  <IconButton label={tr('编辑整组配置', 'Edit entire group')}
                    onClick={() => setCustomEditor({ group: { customAccount, models: vendorModels } })}>
                    <Pencil size={14} />
                  </IconButton>
                  <IconButton
                    label={tr('删除整组配置', 'Delete entire group')}
                    onClick={() => setConfirm({
                      title: tr('删除整组自定义 API 配置？', 'Delete this custom API group?'),
                      description: [
                        customAccount.baseUrl,
                        maskAPIKey(customAccount.apiKey),
                        tr(`将删除该账号及组内全部 ${vendorModels.length} 个模型。`, `This removes the account and all ${vendorModels.length} models in this group.`),
                      ].filter(Boolean).join(' · '),
                      action: () => mutate(current => removeCustomGroup(current, customAccount, vendorModels)),
                    })}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </>}
                {isNamedAPI && <>
                  <IconButton label={tr('编辑供应商', 'Edit provider')} onClick={() => setProviderEditor({ vendor })}><Pencil size={14} /></IconButton>
                  <IconButton label={tr('删除供应商', 'Delete provider')} onClick={() => void chooseRemoval(tr('删除供应商？', 'Delete provider?'), vendor.name, current => removeVendor(current, vendor.name), vendor.name)}><Trash2 size={14} /></IconButton>
                </>}
              </>}
              {vendor.kind === 'local' && <>
                <IconButton label={tr('扫描本地模型', 'Scan local models')} disabled={busy.has(`fetch:${vendor.name}`)} onClick={() => void fetchModels(vendor)}>
                  <RefreshCw size={14} className={busy.has(`fetch:${vendor.name}`) ? 'spin' : ''} />
                </IconButton>
                <IconButton
                  label={tr('移除本地供应商', 'Remove local provider')}
                  onClick={() => setConfirm({
                    title: tr('移除本地供应商？', 'Remove local provider?'),
                    description: `${vendor.name} (${vendor.models.length} ${tr('个模型', 'models')})`,
                    action: () => mutate(current => ({
                      ...current,
                      profiles: current.profiles.map(item => item.name === vendor.name ? { ...item, models: [] } : item),
                    })),
                  })}
                >
                  <Trash2 size={14} />
                </IconButton>
              </>}
            </div>
          </div>

          <div className="provider-content">
            {vendor.kind === 'subscription' && (
              <div className="accounts-section">
                {shownAccounts.length > 0 ? <SortableList members={shownAccounts} onMove={(from, to) => run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, from, to)))}>{(account, index) => {
                  const accountTitle = account.accountName || account.email || account.label;
                  return (
                    <SortableRow id={account.id} className="account-row">
                      <div className="account-info">
                        <div className="account-title-line">
                          <strong>{accountTitle}</strong>
                          {account.accountName && account.email && account.accountName !== account.email && (
                            <span className="muted account-email">{account.email}</span>
                          )}
                          {account.plan && <span className="protocol-tag">{account.plan}</span>}
                          {account.nativeCredential && <span className="protocol-tag">{tr('本机复用', 'Local reuse')}</span>}
                          {proxyBadge(account.outboundProxy, account.providerId)}
                        </div>
                        <Usage value={usage[account.id] || config.usageCache?.usages?.find(item => item.sourceId === account.id)} />
                      </div>
                      <div className="row-actions">
                        {accounts.length > 1 && <>
                          <IconButton label={tr('上移账号', 'Move account up')} disabled={index === 0 || busy.has(`order:${id}`) || Boolean(query)} onClick={() => void run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, index, index - 1)))}><ArrowUp size={14} /></IconButton>
                          <IconButton label={tr('下移账号', 'Move account down')} disabled={index === accounts.length - 1 || busy.has(`order:${id}`) || Boolean(query)} onClick={() => void run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, index, index + 1)))}><ArrowDown size={14} /></IconButton>
                        </>}
                        <AccountProxyMenu target={{ account }} />
                        <IconButton label={tr('刷新账号模型', 'Refresh account models')} disabled={busy.has(`fetch:${account.id}`)} onClick={() => void fetchModels(vendor, account)}><RefreshCw size={14} className={busy.has(`fetch:${account.id}`) ? 'spin' : ''} /></IconButton>
                        <IconButton label={tr('移除账号', 'Remove account')} onClick={() => void chooseRemoval(tr('移除订阅账号？', 'Remove subscription account?'), `${accountTitle} — ${account.nativeCredential ? tr('仅从 clovapi 取消复用关联，不会删除你本机原生 CLI 凭据。', 'Only unlinks from clovapi; your native CLI credentials stay intact.') : tr('将移除此账号的本地凭据与路由配置。', 'Local credentials and routes for this account will be removed.')}`, current => removeAccount(current, account), undefined, account.id)}><Trash2 size={14} /></IconButton>
                      </div>
                    </SortableRow>
                  );
                }}</SortableList> : !query && (
                  <div className="subtle-empty">
                    {tr('添加账号后即可同步订阅中的模型。', 'Add an account to sync your subscription models.')}
                    {loggedIn && <Button variant="ghost" onClick={() => void fetchModels(vendor)}>{tr('同步已有登录', 'Sync existing sign-in')}</Button>}
                  </div>
                )}
              </div>
            )}

            {customAccount && (
              <div className="accounts-section">
                <div className="account-row">
                  <div className="account-info">
                    <div className="account-title-line">
                      <strong>{tr('账号 1', 'Account 1')}</strong>
                      <span className="muted">API Key <code>{maskAPIKey(customAccount.apiKey) || tr('未配置', 'Not set')}</code></span>
                      <span className="muted account-email">Base URL <code>{customAccount.baseUrl || tr('未配置', 'Not set')}</code></span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {isNamedAPI && apiAccounts.length > 0 && (
              <div className="accounts-section">
                <SortableList members={apiAccounts} onMove={(from, to) => run(`order-api:${vendor.name}`, () => mutate(current => reorderAPIAccounts(current, vendor.name, from, to)))}>{(acc, index) => {
                  const accountTitle = acc.label || tr(`账号 ${index + 1}`, `Account ${index + 1}`);
                  const keyPreview = maskAPIKey(acc.apiKey);
                  const endpoint = acc.baseUrl || vendor.baseUrl;
                  const stateKey = hasPersistedAPIAccounts ? `${vendor.name}::${acc.id}` : vendor.name;
                  const cachedUsage = hasPersistedAPIAccounts
                    ? config.usageCache?.usages?.find(item => item.vendor === vendor.name && item.sourceId === acc.id)
                    : config.usageCache?.usages?.find(item => item.vendor === vendor.name);
                  return (
                    <SortableRow key={acc.id} id={acc.id} className="account-row">
                      <div className="account-info">
                        <div className="account-title-line">
                          <strong>{accountTitle}</strong>
                          {keyPreview && <code className="muted">{keyPreview}</code>}
                          {endpoint && <span className="muted account-email"><code>{endpoint}</code></span>}
                          {proxyBadge(acc.outboundProxy || vendor.outboundProxy, endpoint || vendor.name)}
                        </div>
                        {vendor.usageSupported && <Usage value={usage[stateKey] || cachedUsage} />}
                      </div>
                      <div className="row-actions">
                        {apiAccounts.length > 1 && <>
                          <IconButton label={tr('上移账号', 'Move account up')} disabled={index === 0 || busy.has(`order-api:${vendor.name}`) || Boolean(query)} onClick={() => void run(`order-api:${vendor.name}`, () => mutate(current => reorderAPIAccounts(current, vendor.name, index, index - 1)))}><ArrowUp size={14} /></IconButton>
                          <IconButton label={tr('下移账号', 'Move account down')} disabled={index === apiAccounts.length - 1 || busy.has(`order-api:${vendor.name}`) || Boolean(query)} onClick={() => void run(`order-api:${vendor.name}`, () => mutate(current => reorderAPIAccounts(current, vendor.name, index, index + 1)))}><ArrowDown size={14} /></IconButton>
                        </>}
                        <AccountProxyMenu target={{ vendor, account: acc }} />
                        {vendor.modelAdapter !== 'manual' && endpoint && (
                          <IconButton label={tr('刷新账号模型与额度', 'Refresh models & quota')} disabled={busy.has(`fetch:${vendor.name}::${acc.id}`)} onClick={() => void fetchModels(vendor, undefined, hasPersistedAPIAccounts ? acc : undefined)}><RefreshCw size={14} className={busy.has(`fetch:${vendor.name}::${acc.id}`) ? 'spin' : ''} /></IconButton>
                        )}
                        <IconButton label={tr('编辑账号', 'Edit account')} onClick={() => setApiAccountEditor({ vendor, account: acc })}><Pencil size={14} /></IconButton>
                        {apiAccounts.length > 1 && (
                          <IconButton label={tr('移除账号', 'Remove account')} onClick={() => void chooseRemoval(tr('移除 API 账号？', 'Remove API account?'), `${vendor.name} · ${accountTitle}`, current => removeAPIAccount(current, vendor.name, acc.id), vendor.name, acc.id)}><Trash2 size={14} /></IconButton>
                        )}
                      </div>
                    </SortableRow>
                  );
                }}</SortableList>
              </div>
            )}

            {shownModels.length > 0 ? (() => {
              const isExpanded = Boolean(expandedVendors[key]);
              const { visibleModels, hiddenCount, hasMore } = sliceProviderModels(shownModels, isExpanded);
              return (
                <div className={`provider-model-list ${(vendor.kind === 'subscription' || customAccount || (isNamedAPI && apiAccounts.length > 0)) ? 'with-accounts' : ''}`}>
                  {visibleModels.map(model => {
                    const unifiedId = `${id}/${model.id}`;
                    const displayName = model.label || model.model || model.id;
                    const upstreamNote = model.model && model.model !== model.id ? ` → ${model.model}` : '';
                    const result = tests[unifiedId];
                    return <div className="provider-model-row" key={model.id}>
                      <div className="provider-model-name" title={`${displayName} (${unifiedId}${upstreamNote})`}>
                        <strong>{unifiedId}</strong>
                      </div>
                      <span className={`test-state ${result?.status || ''}`} title={result?.summary}>
                        {result?.status === 'pass'
                          ? <Check size={12} />
                          : result?.status === 'fail'
                            ? <CircleAlert size={12} />
                            : result?.status === 'testing'
                              ? <LoaderCircle size={12} className="spin" />
                              : <span className="tiny-dash" />}
                        {result?.status === 'pass'
                          ? tr('正常', 'Pass')
                          : result?.status === 'fail'
                            ? tr('失败', 'Fail')
                            : result?.status === 'testing'
                              ? tr('测试中', 'Testing')
                              : tr('未测', 'Untested')}
                      </span>
                      <span className="protocol-tag">{model.apiStyle}</span>
                      <div className="row-actions">
                        <CopyButton value={unifiedId} label={`${tr('复制模型 ID', 'Copy model ID')}: ${unifiedId}`} />
                        <IconButton
                          label={`${tr('测试连接', 'Test connection')}: ${unifiedId}`}
                          disabled={result?.status === 'testing' || busy.has(`test:${unifiedId}`)}
                          onClick={() => void test(id, model.id)}
                        >
                          <PlugZap size={13} />
                        </IconButton>
                        {vendor.kind === 'api' && <>
                          {!customAccount && <IconButton label={tr('编辑模型', 'Edit model')} onClick={() => setModelEditor({ vendor, model })}><Pencil size={13} /></IconButton>}
                          <IconButton label={tr('删除模型', 'Delete model')} onClick={() => setConfirm({ title: tr('删除模型？', 'Delete model?'), description: unifiedId, action: () => mutate(current => ({ ...current, profiles: current.profiles.map(item => item.name === vendor.name ? { ...item, models: item.models.filter(entry => entry.id !== model.id) } : item) })) })}><Trash2 size={13} /></IconButton>
                        </>}
                      </div>
                    </div>;
                  })}
                  {hasMore && (
                    <div className="provider-models-toggle">
                      <button
                        type="button"
                        className="provider-models-toggle-btn"
                        onClick={() => setExpandedVendors(current => ({ ...current, [key]: !isExpanded }))}
                      >
                        <span>
                          {isExpanded
                            ? tr('收起部分模型', 'Show fewer')
                            : tr(`展开其余 ${hiddenCount} 个模型`, `Show ${hiddenCount} more`)}
                        </span>
                        <ChevronDown size={14} className={isExpanded ? 'rotate-180' : ''} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })() : !query && (vendor.kind !== 'subscription' || accounts.length > 0) && (
              <div className="subtle-empty">
                {tr('暂无模型资源，点击右上角刷新自动拉取，或手动添加模型。', 'No models yet. Refresh to fetch models automatically, or add one manually.')}
              </div>
            )}
          </div>
        </section>;
      }) : (
        <div className="panel provider-empty">
          {query ? (
            <Empty
              title={tr('没有匹配的供应商或模型', 'No matching providers or models')}
              description={tr('试试其他关键词，或清空搜索条件查看全部已添加资源。', 'Try another keyword, or clear search to view all added resources.')}
              action={<Button onClick={() => setSearch('')}>{tr('清空搜索', 'Clear search')}</Button>}
            />
          ) : (
            <Empty
              title={tr('暂无已添加的供应商', 'No providers added yet')}
              description={tr('点击「添加供应商」选择 API 供应商、官方订阅或本地 Ollama，添加后将直接在此展示其账号与模型资源。', 'Click "Add provider" to choose an API provider, subscription, or local Ollama. Added providers and their resources appear directly here.')}
              action={renderAddMenu('center')}
            />
          )}
        </div>
      )}
    </div>

    {discoveryOpen && (
      <DiscoveryDialog
        sources={discovered}
        busy={busy.has('import-local') || busy.has('scan-local')}
        onRescan={() => void scanLocal(true, true)}
        onImport={(ids) => void importLocal(ids)}
        onClose={() => setDiscoveryOpen(false)}
      />
    )}
    {customEditor && <CustomAPIEditor {...customEditor} onClose={() => setCustomEditor(null)} />}
    {providerEditor && <ProviderEditor key={`${providerEditor.vendor?.name || 'new-provider'}:${providerEditor.category || 'official'}`} vendor={providerEditor.vendor} initialCategory={providerEditor.category} presets={presets} onClose={() => setProviderEditor(null)} onNotify={notify} />}
    {modelEditor && <ModelEditor key={`${modelEditor.vendor.name}/${modelEditor.model?.id || 'new'}`} {...modelEditor} onClose={() => setModelEditor(null)} />}
    {apiAccountEditor && <APIAccountEditor key={`${apiAccountEditor.vendor.name}/${apiAccountEditor.account?.id || 'new'}`} {...apiAccountEditor} onClose={() => setApiAccountEditor(null)} />}
    {localDelete && <Confirm
      title={localDelete.title}
      description={localDelete.sources.map(s => s.sourcePath).join(' · ')}
      confirmLabel={tr('确认', 'Confirm')}
      busy={busy.has('delete')}
      onClose={() => setLocalDelete(null)}
      onConfirm={() => void run('delete', async () => {
        await mutate(localDelete.change, localDelete.removeFiles ? localDelete.sources.map(s => s.id) : undefined);
        setLocalDelete(null);
      }, tr('已删除', 'Deleted'))}
    >
      <fieldset className="grid gap-3" disabled={busy.has('delete')}>
        <legend className="sr-only">{tr('删除范围', 'Removal scope')}</legend>
        {[false, true].map(removeFiles => <label key={String(removeFiles)} className="flex cursor-pointer items-center gap-2">
          <input type="radio" name="removal-scope" checked={localDelete.removeFiles === removeFiles}
            onChange={() => setLocalDelete({ ...localDelete, removeFiles })} />
          {removeFiles ? tr('从列表和本地文件都删除', 'Remove from list and local files') : tr('从列表中删除', 'Remove from list')}
        </label>)}
      </fieldset>
    </Confirm>}
    {confirm && <Confirm {...confirm} confirmLabel={tr('确认', 'Confirm')} busy={busy.has('delete')} onClose={() => setConfirm(null)} onConfirm={() => void run('delete', confirm.action, tr('已删除', 'Deleted')).then(ok => { if (ok) setConfirm(null); })} />}
  </>;
}

function DiscoveryDialog({
  sources,
  busy,
  onRescan,
  onImport,
  onClose,
}: {
  sources: DiscoveredSource[];
  busy: boolean;
  onRescan: () => void;
  onImport: (ids?: string[]) => void;
  onClose: () => void;
}) {
  const { tr } = useApp();
  return (
    <Dialog
      wide
      title={tr('本机自动发现与统一纳管', 'Automatic local discovery')}
      description={tr('启动及刷新时自动只读扫描 ~/.claude、~/.codex、OpenCode、Ollama / LM Studio 与环境变量并统一纳管。若曾手动移除过某项，可在此重新接入。', 'Automatically scans ~/.claude, ~/.codex, OpenCode, Ollama/LM Studio, and env vars on startup/refresh. Manually removed items stay ignored unless re-enabled here.')}
      onClose={onClose}
    >
      {sources.length > 0 ? (
        <div className="discovery-list">
          {sources.map(src => {
            const title = src.accountName || src.email || src.name;
            return (
              <div className="discovery-row" key={src.id}>
                <ProviderIcon id={src.providerId} small />
                <div className="discovery-info">
                  <div className="discovery-title">
                    <strong>{title}</strong>
                    <span className="protocol-tag">{src.sourceTool}</span>
                    {src.plan && <span className="protocol-tag">{src.plan}</span>}
                    {src.apiStyle && <span className="protocol-tag">{src.apiStyle}</span>}
                  </div>
                  <div className="discovery-meta muted">
                    {src.sourcePath && <code>{src.sourcePath}</code>}
                    {src.baseUrl && <code>{src.baseUrl}</code>}
                    {src.apiKeyPreview && <code>{src.apiKeyPreview}</code>}
                    {!!src.models?.length && <span>{src.models.length} {tr('个模型', 'models')}</span>}
                  </div>
                </div>
                <div className="actions">
                  {src.alreadyAdded ? (
                    <span className="protocol-tag">{tr('已自动纳管', 'Unified')}</span>
                  ) : src.ignored ? (
                    <Button variant="default" disabled={busy} onClick={() => onImport([src.id])}>
                      {tr('重新接入', 'Re-enable')}
                    </Button>
                  ) : (
                    <Button variant="primary" disabled={busy} onClick={() => onImport([src.id])}>
                      {src.kind === 'subscription' ? tr('直接复用', 'Reuse') : tr('立即纳管', 'Unify')}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty
          title={tr('未发现本机已有配置', 'No local configurations found')}
          description={tr('未检测到可用的 ~/.claude、~/.codex、OpenCode、本地 Ollama/LM Studio 或环境变量密钥。', 'No ~/.claude, ~/.codex, OpenCode, local Ollama/LM Studio, or API key env vars were detected.')}
        />
      )}
      <div className="dialog-actions">
        <Button onClick={onRescan} disabled={busy}><RefreshCw size={14} />{tr('重新扫描', 'Rescan')}</Button>
      </div>
    </Dialog>
  );
}

function Usage({ value }: { value?: VendorUsageResult }) {
  const { tr } = useApp();
  if (!value) return null;
  const today = new Date().toDateString();
  const labels: Record<string, string> = {
    five_hour: tr('5 小时', '5 hours'),
    weekly_limit: tr('每周', 'Weekly'),
    seven_day: tr('每周', 'Weekly'),
    monthly_limit: tr('每月', 'Monthly'),
  };
  const tiers = value.usage?.tiers;
  const summary = value.text || value.usage?.data?.map(row => `${row.planName || ''} ${row.remaining ?? row.total ?? '—'} ${row.unit || ''}`.trim()).filter(Boolean).join(' · ');
  if (!tiers?.length && !summary) return null;
  return (
    <div className="usage-content">
      {tiers?.map(tier => {
        const { used, state } = quotaDisplay(tier.utilization);
        const name = labels[tier.name] || tier.name;
        const reset = tier.resetsAt ? new Date(tier.resetsAt) : null;
        const percent = Math.min(99.9, Math.round(used * 10) / 10);
        return (
          <div className="usage-tier" key={tier.name} data-state={state}>
            <span>{name}</span>
            <span className="quota-track" role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}>
              <span style={{ width: `${used}%` }} />
            </span>
            <span className="quota-value">{state === 'exhausted' ? tr('100% 已用完', '100% exhausted') : tr(`${percent}% 已用`, `${percent}% used`)}</span>
            {reset && Number.isFinite(reset.getTime()) && (
              <time dateTime={tier.resetsAt} title={tr('重置时间', 'Resets at') + ' ' + reset.toLocaleString()}>
                <RefreshCw size={11} aria-label={tr('重置时间', 'Resets at')} />
                {reset.toDateString() !== today && `${reset.getMonth() + 1}/${reset.getDate()} `}
                {reset.toTimeString().slice(0, 5)}
              </time>
            )}
          </div>
        );
      })}
      {!tiers?.length && summary && <span>{summary}</span>}
    </div>
  );
}

function ProviderEditor({
  vendor,
  initialCategory = 'official',
  presets,
  onClose,
  onNotify,
}: {
  vendor?: Vendor;
  initialCategory?: ProviderCategory;
  presets: Preset[];
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}) {
  const { api, tr, mutate, refresh, run, busy } = useApp();
  const [category, setCategory] = useState<ProviderCategory>(initialCategory);
  const usesPreset = !vendor && category !== 'custom';
  const custom = category === 'custom';
  const [savingCustom, setSavingCustom] = useState(false);
  const [drafts, setDrafts] = useState({
    official: { id: '', key: '', proxy: '', model: '' },
    aggregator: { id: '', key: '', proxy: '', model: '' },
    'coding-plan': { id: '', key: '', proxy: '', model: '' },
  });
  const draft = usesPreset ? drafts[category] : undefined;
  const updateDraft = (patch: Partial<typeof drafts.official>) => {
    if (!usesPreset) return;
    setDrafts(current => ({ ...current, [category]: { ...current[category], ...patch } }));
  };
  const [name, setName] = useState(vendor?.name || '');
  const [baseUrl, setBaseUrl] = useState(vendor?.baseUrl || '');
  const [apiKey, setApiKey] = useState(vendor?.apiKey || '');
  const [apiStyle, setApiStyle] = useState(vendor?.apiStyle || 'chat');
  const [outboundProxy, setOutboundProxy] = useState(vendor?.outboundProxy || '');
  const [autoFetch, setAutoFetch] = useState(!vendor);
  const [showKey, setShowKey] = useState(false);

  const visiblePresets = useMemo(
    () => presets.filter(item => item.category === category),
    [presets, category],
  );
  const selectedPreset = draft?.id;
  const selectedPresetDef = useMemo(
    () => visiblePresets.find(item => item.id === selectedPreset),
    [visiblePresets, selectedPreset],
  );

  const applyPreset = (preset: Preset) => {
    if (!draft) return;
    if (preset.id !== draft.id) {
      updateDraft({ id: preset.id, key: '', model: preset.defaultModel || '' });
    }
    setShowKey(false);
  };

  const shouldFetch = usesPreset || autoFetch;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const preset = usesPreset ? selectedPresetDef : undefined;
    const key = (draft?.key ?? apiKey).trim();
    if (usesPreset && (!preset || !key)) return;
    const endpoint = (preset?.baseUrl ?? baseUrl).trim();
    const style = preset?.apiStyle ?? apiStyle;
    const proxy = (draft?.proxy ?? outboundProxy).trim();
    const ok = await run('save-provider', async () => {
      const url = new URL(endpoint);
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error(tr('请输入 HTTP 或 HTTPS 地址', 'Use an HTTP or HTTPS URL'));
      }

      const trimmedName = (preset?.name ?? name).trim();
      const trimmedStarter = (draft?.model ?? '').trim();
      const initialModels = vendor?.models?.length
        ? vendor.models
        : trimmedStarter
          ? [{ id: trimmedStarter, label: trimmedStarter, model: trimmedStarter, apiStyle: style }]
          : [];

      const nextAccounts = vendor?.accounts?.length
        ? vendor.accounts.map((acc, i) => i === 0
            ? { ...acc, baseUrl: endpoint, apiKey: key, outboundProxy: acc.outboundProxy === vendor?.outboundProxy ? undefined : acc.outboundProxy }
            : acc)
        : [{
            id: 'acc-1',
            label: tr('默认账号', 'Default account'),
            baseUrl: endpoint,
            apiKey: key,
            outboundProxy: undefined,
          }];

      await mutate(current => upsertVendor(current, {
        name: trimmedName,
        kind: 'api',
        localProvider: '',
        subscriptionProviderId: '',
        modelAdapter: 'openai-compatible',
        apiStyle: style,
        baseUrl: endpoint,
        apiKey: key,
        outboundProxy: proxy,
        accounts: nextAccounts,
        models: initialModels,
      }, vendor?.name));

      if (shouldFetch && key) {
        const res = await api.profilesListModels(trimmedName);
        if (res.ok) {
          await refresh();
          onNotify(tr(`已保存并同步 ${res.models?.length || 0} 个模型`, `Saved & synced ${res.models?.length || 0} models`));
          return;
        }
        onNotify(tr(`供应商已保存，但自动拉取模型失败：${res.error || '请手动添加模型'}`, `Provider saved, but auto-fetch failed: ${res.error || 'add models manually'}`), true);
      } else {
        onNotify(tr('供应商已保存', 'Provider saved'));
      }
    });
    if (ok) onClose();
  };

  return <Dialog
    wide
    title={vendor
      ? tr('编辑 API 供应商', 'Edit API provider')
      : tr('添加 API 供应商', 'Add API provider')}
    onClose={() => { if (!savingCustom) onClose(); }}
  >
      {!vendor && (
        <div className="preset-section">
          <div className="preset-header">
            <div className="filter-tabs">
              {([
                ['official', tr('官方 API', 'Official API')],
                ['coding-plan', 'Coding Plan'],
                ['aggregator', tr('聚合平台', 'Aggregator')],
                ['custom', tr('自定义 API', 'Custom API')],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className={category === key ? 'selected' : ''} disabled={savingCustom || busy.has('save-provider')} onClick={() => { setShowKey(false); setCategory(key); }}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {!custom && <>
            <div className="preset-grid">
              {visiblePresets.map(preset => (
                <button
                  type="button"
                  key={preset.id}
                  className={`preset-chip ${selectedPreset === preset.id ? 'selected' : ''}`}
                  onClick={() => applyPreset(preset)}
                >
                  <ProviderIcon id={preset.id} small />
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
            {selectedPreset === 'gemini' && <p className="preset-note muted">{tr('个人账号请使用 Google AI Studio 的 API Key，API 单独计费。', 'For personal accounts, use a Google AI Studio API key. API billing is separate.')} <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio ↗</a></p>}
            {selectedPreset === 'xai' && <p className="preset-note muted">{tr('请使用 xAI API Key。', 'Use an xAI API key.')} <a href="https://console.x.ai/" target="_blank" rel="noreferrer">xAI Console ↗</a></p>}
            {selectedPresetDef?.note && <p className="preset-note muted">{selectedPresetDef.note}</p>}
          </>}
        </div>
      )}
    {!vendor && <CustomAPIForm active={custom} saving={savingCustom} setSaving={setSavingCustom} onClose={onClose} />}
    {!custom && <form onSubmit={submit}>
      {!usesPreset && <>
        <ProviderFields required name={name} setName={setName} apiStyle={apiStyle} setApiStyle={setApiStyle} />
        <label className="field">
          Base URL
          <Input required type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://api.deepseek.com/v1" />
        </label>
      </>}
      <label className="field">
        API Key
        <div className="password-input">
          <Input required={!vendor} type={showKey ? 'text' : 'password'} autoComplete="off" value={draft?.key ?? apiKey} onChange={event => draft ? updateDraft({ key: event.target.value }) : setApiKey(event.target.value)} placeholder="sk-…" />
          <IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
        </div>
      </label>
      <label className="field">
        {tr('出站代理（可选）', 'Outbound proxy (optional)')}
        <ProxyPicker endpoint={selectedPresetDef?.baseUrl || baseUrl} value={draft?.proxy ?? outboundProxy} onChange={proxy => draft ? updateDraft({proxy}) : setOutboundProxy(proxy)} />
      </label>
      {draft && (
        <label className="field">
          {tr('保底模型（可选）', 'Fallback model (optional)')}
          <Input value={draft.model} onChange={event => updateDraft({ model: event.target.value })} placeholder="deepseek-chat" />
          <small>{tr('开启自动拉取后会同步全部可用模型；若上游不支持 /models，将保留此保底模型。', 'Auto-fetch syncs the full model list; if upstream has no /models endpoint, this fallback model is kept.')}</small>
        </label>
      )}
      {!usesPreset && (
        <label className="checkbox-field">
          <input type="checkbox" checked={autoFetch} onChange={event => setAutoFetch(event.target.checked)} />
          <span>{tr('保存后自动从上游拉取可用模型列表', 'Automatically fetch models after saving')}</span>
        </label>
      )}
      <div className="dialog-actions">
        <Button onClick={onClose} disabled={busy.has('save-provider')}>{tr('取消', 'Cancel')}</Button>
        <Button type="submit" variant="primary" disabled={!!draft && (!selectedPresetDef || !draft.key.trim())} busy={busy.has('save-provider')}>
          {shouldFetch ? tr('保存并同步模型', 'Save & sync models') : tr('保存供应商', 'Save provider')}
        </Button>
      </div>
    </form>}
  </Dialog>;
}

function ModelEditor({ vendor, model, customAccount, onClose }: { vendor: Vendor; model?: VendorModel; customAccount?: CustomAccount; onClose: () => void }) {
  const { tr, mutate, run, busy } = useApp();
  const [label, setLabel] = useState(model?.label || '');
  const [upstream, setUpstream] = useState(model?.model || '');
  const [id, setId] = useState(model?.id || '');
  const [idEdited, setIdEdited] = useState(Boolean(model));
  const [style, setStyle] = useState(model?.apiStyle || vendor.apiStyle || 'chat');
  const [baseUrl, setBaseUrl] = useState(model?.baseUrl || customAccount?.baseUrl || vendor.baseUrl || '');
  const [apiKey, setApiKey] = useState(model?.apiKey || customAccount?.apiKey || vendor.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('save-model', async () => {
      if (baseUrl.trim()) {
        const url = new URL(baseUrl.trim());
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error(tr('请输入 HTTP 或 HTTPS 地址', 'Use an HTTP or HTTPS URL'));
      }
      await mutate(current => saveModel(current, vendor.name, {
        id: id.trim(),
        label: label.trim(),
        model: upstream.trim(),
        apiStyle: style,
        baseUrl: baseUrl.trim() === vendor.baseUrl ? '' : baseUrl.trim(),
        apiKey: apiKey.trim() === vendor.apiKey ? '' : apiKey.trim(),
      }, model?.id));
    }, tr('模型已保存', 'Model saved'));
    if (ok) onClose();
  };
  return <Dialog title={model ? tr('编辑模型', 'Edit model') : tr('添加模型', 'Add model')} description={tr('配置模型映射与协议格式，客户端通过统一网关调用。', 'Configure model mapping and API format for unified gateway routing.')} onClose={onClose}><form onSubmit={submit}>
    <div className="form-grid"><label className="field">{tr('显示名称', 'Display name')}<Input required autoFocus value={label} onChange={event => setLabel(event.target.value)} placeholder="DeepSeek Chat" /></label><label className="field">{tr('上游模型', 'Upstream model')}<Input required value={upstream} onChange={event => { setUpstream(event.target.value); if (!idEdited) setId(modelSlug(event.target.value)); }} placeholder="deepseek-chat" /></label></div>
    <label className="field">{tr('模型 ID', 'Model ID')}<Input required value={id} disabled={Boolean(model)} onChange={event => { setIdEdited(true); setId(event.target.value); }} /><small>{tr('统一调用时使用 供应商ID/模型ID 或裸模型名。', 'Invoke via provider/model or bare model ID.')}</small></label>
    <label className="field">{tr('API 格式', 'API format')}
      <Select value={style} onValueChange={setStyle}>
        <SelectTrigger className="field-select" aria-label={tr('API 格式', 'API format')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          <SelectItem value="chat">OpenAI Chat Completions</SelectItem>
          <SelectItem value="responses">OpenAI Responses</SelectItem>
          <SelectItem value="message">Anthropic Messages</SelectItem>
          <SelectItem value="gemini">Google Gemini</SelectItem>
          <SelectItem value="decision">OpenAI Decisions</SelectItem>
          <SelectItem value="gemini-decision">Gemini Decisions</SelectItem>
          <SelectItem value="systemone">TypeSafe Jev</SelectItem>
        </SelectContent>
      </Select>
    </label>
    {!customAccount && <>
    <label className="field">Base URL<span className="muted"> ({tr('留空则继承供应商', 'Optional, inherits provider')})</span><Input type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder={vendor.baseUrl || 'https://api.example.com/v1'} /></label>
    <label className="field">API Key<span className="muted"> ({tr('留空则继承供应商', 'Optional, inherits provider')})</span><div className="password-input"><Input type={showKey ? 'text' : 'password'} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="sk-…" /><IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton></div></label>
    </>}
    <div className="dialog-actions"><Button onClick={onClose} disabled={busy.has('save-model')}>{tr('取消', 'Cancel')}</Button><Button type="submit" variant="primary" busy={busy.has('save-model')}>{tr('保存模型', 'Save model')}</Button></div>
  </form></Dialog>;
}

type ProxyTarget =
  | { account: SubscriptionAccount }
  | { vendor: Vendor; account: APIAccount };

function AccountProxyMenu({ target }: { target: ProxyTarget }) {
  const { tr, mutate, run, busy } = useApp();
  const action = `proxy:${'vendor' in target ? target.vendor.name : target.account.providerId}:${target.account.id}`;
  const { items, selected, select, openAddProxy, dialog } = useProxyOptions(target.account.outboundProxy || '', proxy => {
    void run(action, async () => {
      await mutate(current => {
        if ('vendor' in target) {
          return {
            ...current,
            profiles: current.profiles.map(vendor => {
              if (vendor.name !== target.vendor.name) return vendor;
              // Single-key profiles store their proxy directly on the provider.
              if (!vendor.accounts?.length) return { ...vendor, outboundProxy: proxy };
              return {
                ...vendor,
                accounts: vendor.accounts.map(item =>
                  item.id === target.account.id ? { ...item, outboundProxy: proxy } : item,
                ),
              };
            }),
          };
        }
        return {
          ...current,
          subscriptionAccounts: current.subscriptionAccounts.map(item =>
            item.id === target.account.id ? { ...item, outboundProxy: proxy } : item,
          ),
        };
      });
    }, tr('账号出站代理已保存', 'Account outbound proxy saved'));
  });
  return <>
    {dialog}
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={tr('代理选择', 'Select proxy')} disabled={busy.has(action)}>
          {busy.has(action) ? <LoaderCircle size={14} className="spin" /> : <Globe size={14} />}
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={selected} onValueChange={select}>
          {items.map(({ key, label, disabled }) => (
            <DropdownMenuRadioItem key={key} value={key} disabled={disabled}>{label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={openAddProxy}>
          <Plus size={14} />{tr('添加代理', 'Add proxy')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </>;
}

function APIAccountEditor({ vendor, account, onClose }: { vendor: Vendor; account?: APIAccount; onClose: () => void }) {
  const { tr, mutate, run, busy } = useApp();
  const [label, setLabel] = useState(account?.label || '');
  const [baseUrl, setBaseUrl] = useState(account?.baseUrl || vendor.baseUrl || '');
  const [apiKey, setApiKey] = useState(account?.apiKey || '');
  const [outboundProxy, setOutboundProxy] = useState(account?.outboundProxy || '');
  const [showKey, setShowKey] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('save-api-account', async () => {
      const trimmedBase = baseUrl.trim();
      if (trimmedBase) {
        const url = new URL(trimmedBase);
        if (!['http:', 'https:'].includes(url.protocol)) {
          throw new Error(tr('请输入 HTTP 或 HTTPS 地址', 'Use an HTTP or HTTPS URL'));
        }
      }
      await mutate(current => upsertAPIAccount(current, vendor.name, {
        id: account?.id || `acc-${crypto.randomUUID().slice(0, 8)}`,
        label: label.trim(),
        baseUrl: trimmedBase,
        apiKey: apiKey.trim(),
        outboundProxy: outboundProxy.trim(),
      }, account?.id));
    }, tr('账号已保存', 'Account saved'));
    if (ok) onClose();
  };

  return (
    <Dialog
      title={account ? tr('编辑 API 账号', 'Edit API account') : tr('添加 API 账号', 'Add API account')}
      description={`${vendor.name} — ${tr('为同一供应商添加多个账号或端点，支持独立额度监控、代理隔离与优先级故障转移。', 'Add multiple keys or endpoints under this provider with independent quota, proxy isolation, and priority failover.')}`}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <label className="field">
          {tr('账号名称 / 备注', 'Account label')}
          <Input autoFocus value={label} onChange={event => setLabel(event.target.value)} placeholder={tr('例如：主力账号 / 备用账号', 'e.g. Primary / Backup')} />
        </label>
        <label className="field">
          Base URL
          <Input required type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder={vendor.baseUrl || 'https://api.deepseek.com/v1'} />
        </label>
        <label className="field">
          API Key
          <div className="password-input">
            <Input required type={showKey ? 'text' : 'password'} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="sk-…" />
            <IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
          </div>
        </label>
        <label className="field">
          {tr('出站代理（可选）', 'Outbound proxy (optional)')}
          <ProxyPicker endpoint={baseUrl || vendor.baseUrl} value={outboundProxy} onChange={setOutboundProxy} />

        </label>
        <div className="dialog-actions">
          <Button onClick={onClose} disabled={busy.has('save-api-account')}>{tr('取消', 'Cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy.has('save-api-account')}>{tr('保存账号', 'Save account')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
