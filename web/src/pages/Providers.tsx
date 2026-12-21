import { ModelStatus } from '../components/ModelStatus';
import { quotaDisplay, defaultProxyAddress, endpointKey, proxyUsage } from '../domain';
import { ProxyPicker, proxyLabel, useProxyOptions } from './Outbound';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Eye, EyeOff, FolderSearch, Globe, LoaderCircle, Pencil, PlugZap, Plus, RefreshCw, ArrowRightLeft, List, LogOut, Search, Trash2 } from 'lucide-react';
import { checked, useApp } from '../context';
import { type Configuration, type CustomAccount, type CustomGroup, editCustomGroup, effectiveAPIAccounts, groupCustomModels, maskAPIKey, matchVendorPreset, providerId, removeAccount, removeAPIAccount, removeCustomGroup, removeVendor, reorderAccounts, reorderAPIAccounts, sliceProviderModels, upsertAPIAccount, upsertVendor } from '../domain';
import type { APIAccount, DiscoveredSource, Preset, PresetCategory, SubscriptionAccount, Vendor, VendorModel, VendorUsageResult } from '../types';
import { CustomAPIForm } from './CustomAPIEditor';
import { SortableList, SortableRow } from '../components/SortableList';
import { useModelTests } from '../model-tests';
import { Button, Confirm, CopyButton, Dialog, Empty, IconButton, PageHeading, ProviderIcon, ProviderName } from '../components/common';

function collectVendorModels(vendor: Vendor, accounts: SubscriptionAccount[], includeDisabled = false): VendorModel[] {
  if (vendor.kind !== 'subscription' && !vendor.disabledModels?.length) return vendor.models;
  const merged: VendorModel[] = [];
  const seen = new Set(includeDisabled ? [] : vendor.disabledModels?.map(id => id.toLowerCase()));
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

type ModelListTarget = {
  vendor: Vendor;
  group?: CustomGroup;
  accounts: SubscriptionAccount[];
  custom: boolean;
  previewAccount?: APIAccount;
  readOnOpen?: boolean;
};

function presetForAccount(vendor: Vendor, presets: Preset[]) {
  // A named custom API can share an endpoint with a preset.
  return presets.find(preset => preset.name.toLowerCase() === vendor.name.trim().toLowerCase()
    || preset.id.toLowerCase() === providerId(vendor).toLowerCase());
}

export function Providers() {
  const { config, api, presets, busy, run, refresh, mutate, subscriptions, notify, tr } = useApp();
  const [search, setSearch] = useState('');
  const [providerEditor, setProviderEditor] = useState<{ vendor?: Vendor; category?: ProviderCategory; group?: CustomGroup; account?: APIAccount; subscription?: SubscriptionAccount } | null>(null);
  const [modelList, setModelList] = useState<ModelListTarget | null>(null);
  const proxyCounts = useMemo(() => proxyUsage(config), [config]);
  function proxyBadge(choice: string | undefined, endpoint: string) {
    const address = choice || defaultProxyAddress(config);
    if (!address) return null;
    const count = proxyCounts.get(address)?.get(endpointKey(endpoint))?.length;
    return <span className="protocol-tag" title={tr('同一端点使用该代理的账号数', 'Accounts on this endpoint using this proxy')}>
      {proxyLabel(config, address)}{count ? ' · ' + count : ''}
    </span>;
  }
  const [replacement, setReplacement] = useState<KeyTarget | null>(null);
  const [apiAccountEditor, setApiAccountEditor] = useState<{ vendor: Vendor } | null>(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredSource[]>([]);
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => Promise<void> } | null>(null);
  const [localDelete, setLocalDelete] = useState<{ title: string; description: string; removeLocal: boolean; sources: DiscoveredSource[]; change: (current: Configuration) => Configuration } | null>(null);
  const localPaths = [...new Set(localDelete?.sources.flatMap(s => s.sourcePath ? [s.sourcePath] : []))];
  const localEnv = [...new Set(localDelete?.sources.flatMap(s => s.envNames || []))];
  const unavailableEnv = localDelete?.sources.some(s => s.envNames?.length && !s.userEnv);
  const chooseRemoval = (
    title: string, description: string, change: (current: Configuration) => Configuration,
    vendor?: string, accounts?: string[],
  ) => run('prepare-delete', async () => {
    const scan = checked(await api.discoveryScan());
    const sources = (scan.sources || []).filter(s =>
      (s.sourcePath || s.envNames?.length) && s.managedAccount && s.managedVendor === vendor &&
      (!accounts || accounts.includes(s.managedAccount)));
    if (sources.length) setLocalDelete({ title, description, sources, change, removeLocal: false });
    else setConfirm({ title, description, action: () => mutate(change) });
  });

  const [usage, setUsage] = useState<Record<string, VendorUsageResult>>({});
  const [expandedVendors, setExpandedVendors] = useState<Record<string, boolean>>({});
  const usageFetchedAt = useRef<Record<string, number>>({});
  const { tests, test } = useModelTests();

  const setModelDisabled = (vendor: Vendor, modelId: string, disabled: boolean) =>
    run(`toggle-model:${vendor.name}/${modelId}`, () => mutate(current => ({
      ...current,
      profiles: current.profiles.map(item => {
        if (item.name !== vendor.name) return item;
        const ids = (item.disabledModels || []).filter(value => value.toLowerCase() !== modelId.toLowerCase());
        return { ...item, disabledModels: disabled ? [...ids, modelId] : ids };
      }),
    })));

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
    const withQuota = vendor.kind === 'subscription' || vendor.usageSupported;
    const [models, quota] = await Promise.all([
      api.profilesListModels(vendor.name, ref),
      withQuota ? api.profilesUsage(vendor.name, ref || undefined) : undefined,
    ]);
    if (quota?.ok) {
      const stateKey = account?.id || (apiAccount ? `${vendor.name}::${apiAccount.id}` : vendor.name);
      usageFetchedAt.current[ref ? `${vendor.name}::${ref}` : vendor.name] = Date.now();
      setUsage(current => ({ ...current, [stateKey]: quota }));
    }
    await refresh();
    checked(models);
    if (quota) checked(quota);
  }, tr('刷新完成', 'Refreshed'));

  const addAccount = (vendor: Vendor, replace?: SubscriptionAccount) => run(`login:${providerId(vendor)}`, async () => {
    const provider = providerId(vendor);
    const id = `${provider}-${crypto.randomUUID().slice(0, 8)}`;
    const credentialRef = `subscription/${id}.json`;
    const result = await api.authLogin({ provider, credentialRef });
    if (result.cancelled) return;
    checked(result);
    await mutate(current => {
      const accounts = current.subscriptionAccounts.filter(item => item.credentialRef !== credentialRef);
      const next: SubscriptionAccount = {
        id, providerId: provider, credentialRef, label: vendor.name, status: 'active', models: [],
      };
      if (!replace) return { ...current, subscriptionAccounts: [...accounts, next] };
      const index = accounts.findIndex(item => item.id === replace.id && item.credentialRef === replace.credentialRef);
      if (index < 0) throw new Error(tr('账号已变更，请刷新后重试', 'Account changed. Refresh and retry.'));
      next.id = replace.id;
      next.outboundProxy = accounts[index].outboundProxy;
      accounts[index] = next;
      return { ...current, subscriptionAccounts: accounts };
    });
    const models = await api.profilesListModels(vendor.name, credentialRef);
    await refresh();
    checked(models);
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
        const matchedPreset = isNamedAPI ? presetForAccount(vendor, presets) : matchVendorPreset(vendor, presets);
        const customModels = isCustomAPI || (isNamedAPI && !matchedPreset && (presets.length > 0 || vendor.modelAdapter === 'manual'));
        const categoryTag = customModels
          ? tr('自定义 API', 'Custom API')
          : matchedPreset?.category === 'official'
            ? tr('官方 API', 'Official API')
            : matchedPreset?.category === 'coding-plan'
              ? 'Coding Plan'
              : matchedPreset?.category === 'aggregator'
                ? tr('聚合平台', 'Aggregator')
                : '';
        const customGroup = customAccount && { customAccount, models: vendorModels };
        const removeCustom = () => customAccount && setConfirm({
          title: tr('删除整组自定义 API 配置？', 'Delete this custom API group?'),
          description: [
            customAccount.baseUrl, maskAPIKey(customAccount.apiKey),
            tr(`将删除该账号及组内全部 ${vendorModels.length} 个模型。`, `This removes the account and all ${vendorModels.length} models in this group.`),
          ].filter(Boolean).join(' · '),
          action: () => mutate(current => removeCustomGroup(current, customAccount, vendorModels)),
        });
        const openModels = (readOnOpen = false, previewAccount?: APIAccount) =>
          setModelList({ vendor, group: customGroup, accounts, custom: customModels, readOnOpen, previewAccount });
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
                  {!!vendor.disabledModels?.length && <> · {tr(`已禁用 ${vendor.disabledModels.length}`, `${vendor.disabledModels.length} disabled`)}</>}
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
              </>}
              {isNamedAPI && (
                <Button variant="ghost" onClick={() => setApiAccountEditor({ vendor })}><Plus size={14} />{tr('添加账号', 'Add account')}</Button>
              )}
              <IconButton label={tr('模型列表', 'Model list')} onClick={() => openModels()}>
                <List size={14} />
              </IconButton>
              {vendor.kind === 'subscription' && <>
                {accounts.length > 0 && <IconButton label={tr('移除订阅供应商', 'Remove subscription provider')}
                  onClick={() => void chooseRemoval(
                    tr('移除订阅供应商？', 'Remove subscription provider?'),
                    tr(`将移除 ${vendor.name} 的全部 ${accounts.length} 个账号、托管凭据和模型缓存。`,
                      `Remove all ${accounts.length} accounts, managed credentials and cached models for ${vendor.name}.`),
                    current => accounts.reduce(removeAccount, current), undefined, accounts.map(account => account.id),
                  )}><Trash2 size={14} /></IconButton>}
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
                {customAccount && <>
                  <IconButton
                    label={tr('删除整组配置', 'Delete entire group')}
                    onClick={removeCustom}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </>}
                {isNamedAPI && <>
                  <IconButton label={tr('删除供应商', 'Delete provider')} onClick={() => void chooseRemoval(tr('删除供应商？', 'Delete provider?'), vendor.name, current => removeVendor(current, vendor.name), vendor.name)}><Trash2 size={14} /></IconButton>
                </>}
              </>}
              {vendor.kind === 'local' && <>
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
                {shownAccounts.length > 0 ? <SortableList members={shownAccounts} onMove={(from, to) => run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, from, to)))}>{account => {
                  const accountTitle = account.accountName || account.email || account.label;
                  return (
                    <SortableRow dragWholeRow id={account.id} className="account-row">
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
                        <ReplaceButton label={tr('替换账号', 'Replace account')} disabled={busy.has(`login:${id}`)}
                          onClick={() => void addAccount(vendor, account)} />
                        <AccountProxyMenu target={{ account }} />
                        <IconButton label={tr('刷新订阅模型与额度', 'Refresh subscription models & quota')} disabled={busy.has(`fetch:${account.id}`)} onClick={() => void fetchModels(vendor, account)}><RefreshCw size={14} className={busy.has(`fetch:${account.id}`) ? 'spin' : ''} /></IconButton>
                        <IconButton label={tr('编辑账号', 'Edit account')} onClick={() => setProviderEditor({ vendor, subscription: account })}><Pencil size={14} /></IconButton>
                        <IconButton label={tr('移除账号', 'Remove account')} onClick={() => void chooseRemoval(
                          tr('移除订阅账号？', 'Remove subscription account?'), accountTitle,
                          current => removeAccount(current, account), undefined, [account.id],
                        )}><Trash2 size={14} /></IconButton>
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

            {vendor.kind === 'local' && (
              <div className="accounts-section">
                <div className="account-row">
                  <div className="account-info"><code className="muted">{vendor.baseUrl}</code></div>
                  <div className="row-actions">
                    <IconButton label={tr('扫描本地模型', 'Scan local models')} disabled={busy.has(`fetch:${vendor.name}`)} onClick={() => void fetchModels(vendor)}>
                      <RefreshCw size={14} className={busy.has(`fetch:${vendor.name}`) ? 'spin' : ''} />
                    </IconButton>
                    <IconButton label={tr('编辑本地连接', 'Edit local connection')} onClick={() => setProviderEditor({ vendor })}><Pencil size={14} /></IconButton>
                  </div>
                </div>
              </div>
            )}
            {customAccount && customGroup && (
              <div className="accounts-section">
                <div className="account-row">
                  <div className="account-info">
                    <div className="account-title-line">
                      <strong>{tr('账号 1', 'Account 1')}</strong>
                      <span className="muted">API Key <code>{maskAPIKey(customAccount.apiKey) || tr('未配置', 'Not set')}</code></span>
                      <span className="muted account-email">Base URL <code>{customAccount.baseUrl || tr('未配置', 'Not set')}</code></span>
                      {proxyBadge(customAccount.outboundProxy, customAccount.baseUrl)}
                    </div>
                  </div>
                  <div className="row-actions">
                    <ReplaceButton label={tr('替换 API Key', 'Replace API key')} onClick={() => setReplacement({ group: customGroup })} />
                    <AccountProxyMenu target={{ group: customGroup }} />
                    <IconButton label={tr('刷新可用模型', 'Refresh available models')} onClick={() => openModels(true)}>
                      <RefreshCw size={14} />
                    </IconButton>
                    <IconButton label={tr('编辑账号', 'Edit account')} onClick={() => setProviderEditor({ group: customGroup, category: 'custom' })}><Pencil size={14} /></IconButton>
                    <IconButton label={tr('移除账号', 'Remove account')} onClick={removeCustom}><LogOut size={14} /></IconButton>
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
                  const fetchKey = `fetch:${stateKey}`;
                  const cachedUsage = hasPersistedAPIAccounts
                    ? config.usageCache?.usages?.find(item => item.vendor === vendor.name && item.sourceId === acc.id)
                    : config.usageCache?.usages?.find(item => item.vendor === vendor.name);
                  return (
                    <SortableRow dragWholeRow key={acc.id} id={acc.id} className="account-row">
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
                        <ReplaceButton label={tr('替换 API Key', 'Replace API key')} onClick={() => setReplacement({ vendor, account: acc })} />
                        <AccountProxyMenu target={{ vendor, account: acc }} />
                        <IconButton label={vendor.usageSupported ? tr('刷新账号模型与额度', 'Refresh models & quota') : tr('刷新账号模型', 'Refresh account models')}
                          disabled={busy.has(fetchKey) || !endpoint}
                          onClick={() => customModels ? openModels(true, acc) : void fetchModels(vendor, undefined, hasPersistedAPIAccounts ? acc : undefined)}>
                          <RefreshCw size={14} className={busy.has(fetchKey) ? 'spin' : ''} />
                        </IconButton>
                        <IconButton label={tr('编辑账号', 'Edit account')} onClick={() => setProviderEditor({ vendor, account: acc })}><Pencil size={14} /></IconButton>
                        <IconButton label={tr('移除账号', 'Remove account')} onClick={() => apiAccounts.length === 1
                          ? void chooseRemoval(tr('移除最后一个账号及供应商？', 'Remove the last account and provider?'), vendor.name, current => removeVendor(current, vendor.name), vendor.name)
                          : void chooseRemoval(tr('移除 API 账号？', 'Remove API account?'), `${vendor.name} · ${accountTitle}`, current => removeAPIAccount(current, vendor.name, acc.id), vendor.name, [acc.id])
                        }><LogOut size={14} /></IconButton>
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
                <div className={`provider-model-list ${(vendor.kind === 'subscription' || vendor.kind === 'local' || customAccount || (isNamedAPI && apiAccounts.length > 0)) ? 'with-accounts' : ''}`}>
                  {visibleModels.map(model => {
                    const unifiedId = `${id}/${model.id}`;
                    const displayName = model.label || model.model || model.id;
                    const upstreamNote = model.model && model.model !== model.id ? ` → ${model.model}` : '';
                    const result = tests[unifiedId];
                    return <div className="provider-model-row" key={model.id}>
                      <div className="provider-model-name" title={`${displayName} (${unifiedId}${upstreamNote})`}>
                        <strong>{unifiedId}</strong>
                      </div>
                      <ModelStatus testState={result} />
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
                        {customModels ? <IconButton label={tr('编辑模型列表', 'Edit model list')} onClick={() => openModels()}>
                          <Pencil size={13} />
                        </IconButton> : <IconButton label={`${tr('禁用模型', 'Disable model')}: ${unifiedId}`}
                          disabled={busy.has(`toggle-model:${vendor.name}/${model.id}`)}
                          onClick={() => void setModelDisabled(vendor, model.id, true)}>
                          <EyeOff size={13} />
                        </IconButton>}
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
            })() : !query && !vendor.disabledModels?.length && (vendor.kind !== 'subscription' || accounts.length > 0) && (
              <div className="subtle-empty">
                {isCustomAPI
                  ? tr('暂无模型，请自动读取或手动添加模型。', 'No models yet. Fetch models or add one manually.')
                  : tr('暂无模型，请在账号行刷新模型。', 'No models yet. Refresh models from the account row.')}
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
    {providerEditor && <ProviderEditor vendor={providerEditor.vendor} account={providerEditor.account}
      group={providerEditor.group} subscription={providerEditor.subscription} initialCategory={providerEditor.category}
      presets={presets} onClose={() => setProviderEditor(null)} onNotify={notify} />}
    {modelList && <ModelListDialog {...modelList} onClose={() => setModelList(null)} />}
    {replacement && <ReplaceKeyDialog target={replacement} onClose={() => setReplacement(null)} />}
    {apiAccountEditor && <AddAPIAccount {...apiAccountEditor} onClose={() => setApiAccountEditor(null)} />}
    {localDelete && <Confirm
      title={localDelete.title}
      description={localDelete.description}
      confirmLabel={localDelete.removeLocal ? tr('从本机删除', 'Delete from this device') : tr('仅从列表移除', 'Remove from list only')}
      busy={busy.has('delete')}
      onClose={() => setLocalDelete(null)}
      onConfirm={() => void run('delete', async () => {
        const ids = localDelete.sources.map(source => source.id);
        await mutate(localDelete.change, localDelete.removeLocal ? { deleteLocalSources: ids } : { ignoreLocalSources: ids });
        setLocalDelete(null);
      }, localDelete.removeLocal ? tr('已从本机删除', 'Deleted from this device') : tr('已从列表移除', 'Removed from list'))}
    >
      <fieldset className="grid gap-3" disabled={busy.has('delete')}>
        <legend className="mb-3">{tr('选择移除方式', 'Choose how to remove this configuration')}</legend>
        <div className="muted max-h-28 overflow-auto break-all">
          {localPaths.map(path => <div key={path}>{path}</div>)}
          {localEnv.length > 0 && <div>{tr('环境变量', 'Environment variables')} · {localEnv.join('、')}</div>}
        </div>
        {[false, true].map(removeLocal => <label key={String(removeLocal)} className="flex cursor-pointer items-center gap-2">
          <input type="radio" name="removal-scope" checked={localDelete.removeLocal === removeLocal}
            disabled={removeLocal && unavailableEnv}
            onChange={() => setLocalDelete({ ...localDelete, removeLocal })} />
          {removeLocal ? tr('从本机删除', 'Delete from this device') : tr('仅从列表移除', 'Remove from list only')}
        </label>)}
        {!localDelete.removeLocal && <p className="muted">
          {tr('保留本机配置，后续扫描会跳过，除非手动重新接入。', 'Keep the local configuration. Scans will skip it until you manually re-enable it.')}
        </p>}
        {unavailableEnv && <p className="muted">
          {tr('无法确认环境变量来自当前用户的持久配置，请在设置它们的位置手动清除。', 'These variables could not be verified in your user settings. Remove them at their source.')}
        </p>}
        {localDelete.removeLocal && localEnv.length > 0 && <p className="text-destructive">
          {tr('将清除上方列出的用户环境变量，其他应用也会受影响。已运行的终端和应用可能需要重启。', 'Clears the user variables listed above for all apps. Restart running terminals and apps to pick up the change.')}
        </p>}
        {localDelete.removeLocal && localPaths.length > 0 && <p className="muted">
          {tr('共享文件仅移除对应配置，文件为空时才删除。', 'Shared files keep unrelated entries. Empty files are deleted.')}
        </p>}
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
            <span className="quota-track" role="meter" title={tr(`${Number((100 - used).toFixed(2))}% 剩余`, `${Number((100 - used).toFixed(2))}% left`)} aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}>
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

function ManagedAccountForm({ vendor, subscription, onClose }: {
  vendor: Vendor; subscription?: SubscriptionAccount; onClose: () => void;
}) {
  const { tr, mutate, run, busy } = useApp();
  const local = vendor.kind === 'local';
  const [proxy, setProxy] = useState(subscription?.outboundProxy || '');
  const [address, setAddress] = useState(vendor.baseUrl);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('save-provider', async () => {
      if (local && !['http:', 'https:'].includes(new URL(address).protocol)) {
        throw new Error(tr('请输入 HTTP 或 HTTPS 地址', 'Use an HTTP or HTTPS URL'));
      }
      await mutate(current => local ? {
        ...current,
        profiles: current.profiles.map(item => item.name === vendor.name ? { ...item, baseUrl: address.trim() } : item),
      } : {
        ...current,
        subscriptionAccounts: current.subscriptionAccounts.map(account =>
          account.providerId === providerId(vendor) && account.id === subscription?.id
            ? { ...account, outboundProxy: proxy } : account),
      });
    }, tr('账号已保存', 'Account saved'));
    if (ok) onClose();
  };
  return <form onSubmit={submit}>
    {local ? <label className="field">Base URL
      <Input required type="url" value={address} onChange={event => setAddress(event.target.value)} />
    </label> : subscription && <>
      <label className="field">{tr('订阅账号', 'Subscription account')}
        <Input disabled value={subscription.accountName || subscription.email || subscription.label} />
      </label>
      <label className="field">{tr('出站代理', 'Outbound proxy')}
        <ProxyPicker endpoint={vendor.baseUrl} value={proxy} onChange={setProxy} />
      </label>
    </>}
    <div className="dialog-actions">
      <Button onClick={onClose}>{tr('取消', 'Cancel')}</Button>
      <Button type="submit" variant="primary" busy={busy.has('save-provider')}>
        {tr('保存', 'Save')}
      </Button>
    </div>
  </form>;
}

export function ProviderEditor({
  vendor, account, subscription, group,
  initialCategory = 'official',
  presets,
  onClose,
  onNotify,
}: {
  vendor?: Vendor;
  account?: APIAccount;
  subscription?: SubscriptionAccount;
  group?: CustomGroup;
  initialCategory?: ProviderCategory;
  presets: Preset[];
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}) {
  const { api, tr, mutate, refresh, run, busy } = useApp();
  const editing = Boolean(vendor || group);
  const special = vendor && vendor.kind !== 'api';
  const existingPreset = vendor && !special ? presetForAccount(vendor, presets) : undefined;
  const [category, setCategory] = useState<ProviderCategory>(
    existingPreset ? existingPreset.category ?? 'official' : vendor ? 'custom' : initialCategory,
  );
  const usesPreset = !editing && category !== 'custom';
  const custom = !special && category === 'custom';
  const [savingCustom, setSavingCustom] = useState(false);
  const [drafts, setDrafts] = useState({
    official: { id: '', key: '', proxy: '' },
    aggregator: { id: '', key: '', proxy: '' },
    'coding-plan': { id: '', key: '', proxy: '' },
  });
  const draft = usesPreset ? drafts[category] : undefined;
  const updateDraft = (patch: Partial<typeof drafts.official>) => {
    if (!usesPreset) return;
    setDrafts(current => ({ ...current, [category]: { ...current[category], ...patch } }));
  };
  const [apiKey, setApiKey] = useState(account?.apiKey || '');
  const [label, setLabel] = useState(account?.label || '');
  const [baseUrl, setBaseUrl] = useState(account?.baseUrl || vendor?.baseUrl || '');
  const [outboundProxy, setOutboundProxy] = useState(account?.outboundProxy || '');
  const [autoFetch, setAutoFetch] = useState(!vendor);
  const [showKey, setShowKey] = useState(false);

  const visiblePresets = useMemo(
    () => presets.filter(item => (item.category ?? 'official') === category),
    [presets, category],
  );
  const selectedPreset = existingPreset?.id ?? draft?.id;
  const selectedPresetDef = useMemo(
    () => visiblePresets.find(item => item.id === selectedPreset),
    [visiblePresets, selectedPreset],
  );

  const applyPreset = (preset: Preset) => {
    if (!draft) return;
    if (preset.id !== draft.id) {
      updateDraft({ id: preset.id, key: '' });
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
    const proxy = (draft?.proxy ?? outboundProxy).trim();
    const ok = await run('save-provider', async () => {
      const trimmedName = vendor?.name ?? preset?.name ?? '';
      if (vendor && account) {
        if (!['http:', 'https:'].includes(new URL(endpoint).protocol)) throw new Error(tr('请输入 HTTP 或 HTTPS 地址', 'Use an HTTP or HTTPS URL'));
        await mutate(current => upsertAPIAccount(current, vendor.name, {
          ...account, label, baseUrl: endpoint, apiKey: key, outboundProxy: proxy,
        }, account.id));
      } else if (preset) {
        const starter = preset.defaultModel?.trim();
        await mutate(current => upsertVendor(current, {
          name: trimmedName, kind: 'api', localProvider: '', subscriptionProviderId: '',
          modelAdapter: 'openai-compatible', apiStyle: preset.apiStyle,
          baseUrl: endpoint, apiKey: key, outboundProxy: proxy,
          accounts: [{ id: 'acc-1', label: tr('默认账号', 'Default account'), baseUrl: endpoint, apiKey: key }],
          models: starter ? [{ id: starter, label: starter, model: starter, apiStyle: preset.apiStyle }] : [],
        }));
      }

      if (shouldFetch && key) {
        const res = await api.profilesListModels(trimmedName, vendor?.accounts?.length ? account?.id : undefined);
        if (res.ok) {
          await refresh();
          onNotify(tr(`已保存并同步 ${res.models?.length || 0} 个模型`, `Saved & synced ${res.models?.length || 0} models`));
          return;
        }
        onNotify(tr(`供应商已保存，但自动拉取模型失败：${res.error || '请稍后刷新重试'}`, `Provider saved, but auto-fetch failed: ${res.error || 'refresh to retry'}`), true);
      } else {
        onNotify(tr('账号已保存', 'Account saved'));
      }
    });
    if (ok) onClose();
  };

  return <Dialog
    wide
    title={editing
      ? vendor?.kind === 'local' ? tr('编辑本地连接', 'Edit local connection') : tr('编辑账号', 'Edit account')
      : tr('添加 API 供应商', 'Add API provider')}
    onClose={() => { if (!savingCustom && !busy.has('save-provider')) onClose(); }}
  >
      <div className="preset-section">
          <div className="preset-header">
            <div className="filter-tabs">
              {([
                ['official', tr('官方 API', 'Official API')],
                ['coding-plan', 'Coding Plan'],
                ['aggregator', tr('聚合平台', 'Aggregator')],
                ['custom', tr('自定义 API', 'Custom API')],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className={!special && category === key ? 'selected' : ''} disabled={editing || savingCustom || busy.has('save-provider')} onClick={() => { setShowKey(false); setCategory(key); }}>
                  {label}
                </button>
              ))}
              {special && <button type="button" disabled className="selected">{vendor.kind === 'local' ? tr('本地模型', 'Local') : tr('官方订阅', 'Subscription')}</button>}
            </div>
          </div>
          {special && <div className="preset-grid">
            <button type="button" disabled className="preset-chip selected"><ProviderIcon id={providerId(vendor)} small />{vendor.name}</button>
          </div>}
          {!custom && !special && <>
            <div className="preset-grid">
              {visiblePresets.map(preset => (
                <button
                  type="button"
                  disabled={editing}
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
    {special ? <ManagedAccountForm vendor={vendor} subscription={subscription} onClose={onClose} /> : <>
    {(!editing || custom) && <CustomAPIForm
      vendor={vendor} apiAccount={account} group={group} active={custom}
      saving={savingCustom} setSaving={setSavingCustom} onClose={onClose}
    />}
    {!custom && <form onSubmit={submit}>
      {account && <div className="form-grid mb-4">
        <label className="field">{tr('账号名称 / 备注', 'Account label')}
          <Input value={label} onChange={event => setLabel(event.target.value)} />
        </label>
        <label className="field">Base URL
          <Input required type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} />
        </label>
      </div>}
      <label className="field">
        API Key
        <div className="password-input">
          <Input required={!vendor} type={showKey ? 'text' : 'password'} autoComplete="off" value={draft?.key ?? apiKey} onChange={event => draft ? updateDraft({ key: event.target.value }) : setApiKey(event.target.value)} placeholder="sk-…" />
          <IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
        </div>
      </label>
      <label className="field">
        {tr('出站代理（可选）', 'Outbound proxy (optional)')}
        <ProxyPicker endpoint={baseUrl || selectedPresetDef?.baseUrl || ''} value={draft?.proxy ?? outboundProxy} onChange={proxy => draft ? updateDraft({proxy}) : setOutboundProxy(proxy)} />
      </label>
      {!usesPreset && (
        <label className="checkbox-field">
          <input type="checkbox" checked={autoFetch} onChange={event => setAutoFetch(event.target.checked)} />
          <span>{tr('保存后自动从上游拉取可用模型列表', 'Automatically fetch models after saving')}</span>
        </label>
      )}
      <div className="dialog-actions">
        <Button onClick={onClose} disabled={busy.has('save-provider')}>{tr('取消', 'Cancel')}</Button>
        <Button type="submit" variant="primary" disabled={!!draft && (!selectedPresetDef || !draft.key.trim())} busy={busy.has('save-provider')}>
          {shouldFetch ? tr('保存并同步模型', 'Save & sync models') : tr('保存账号', 'Save account')}
        </Button>
      </div>
    </form>}
    </>}
  </Dialog>;
}

function ModelListDialog({ vendor, accounts, group, custom, previewAccount, readOnOpen, onClose }: ModelListTarget & { onClose: () => void }) {
  const { tr, run, mutate, busy } = useApp();
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [disabled, setDisabled] = useState(() => new Set(vendor.disabledModels?.map(id => id.toLowerCase())));
  const models = useMemo(() => {
    const all = collectVendorModels(vendor, accounts, true);
    const ids = new Set(all.map(model => model.id.toLowerCase()));
    const missing = (vendor.disabledModels || []).filter(id => !ids.has(id.toLowerCase()));
    return [...all, ...missing.map(id => ({ id, label: id, apiStyle: '' }))];
  }, [vendor, accounts]);
  const title = tr('模型列表', 'Model list');
  if (custom) return <Dialog wide title={title} description={group?.customAccount.baseUrl || vendor.name}
    onClose={() => { if (!saving) onClose(); }}>
    <CustomAPIForm modelsOnly vendor={group ? undefined : vendor} apiAccount={previewAccount ?? vendor.accounts?.[0]} group={group} readOnOpen={readOnOpen}
      saving={saving} setSaving={setSaving} onClose={onClose} />
  </Dialog>;

  const query = search.trim().toLowerCase();
  const visible = models.filter(model => `${model.id} ${model.label}`.toLowerCase().includes(query));
  const pending = busy.has('save-model-list');
  const save = async () => {
    const disabledModels = models.filter(model => disabled.has(model.id.toLowerCase())).map(model => model.id);
    const ok = await run('save-model-list', () => mutate(current => ({
      ...current,
      profiles: current.profiles.map(item => item.name === vendor.name ? { ...item, disabledModels } : item),
    })), tr('模型列表已保存', 'Model list saved'));
    if (ok) onClose();
  };
  return <Dialog title={title} description={vendor.name} onClose={() => { if (!pending) onClose(); }}>
    <div className="flex items-center justify-between gap-3">
      <label className="search"><Search size={14} />
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder={tr('搜索模型', 'Search models')} />
      </label>
      <span className="muted">{tr(`已启用 ${models.length - disabled.size} / ${models.length}`, `${models.length - disabled.size} / ${models.length} enabled`)}</span>
    </div>
    <div className="group-model-list">
      {visible.map(model => {
        const key = model.id.toLowerCase();
        const enabled = !disabled.has(key);
        return <div className="model-picker-row" key={key}>
          <span className="min-w-0 flex-1 break-all">{model.id}</span>
          {model.apiStyle && <span className="protocol-tag">{model.apiStyle}</span>}
          <button type="button" role="switch" aria-label={model.id} aria-checked={enabled} disabled={pending}
            className={`switch-toggle ${enabled ? 'on' : ''}`} onClick={() => setDisabled(current => {
              const next = new Set(current);
              if (enabled) next.add(key);
              else next.delete(key);
              return next;
            })}><span className="switch-thumb" /></button>
        </div>;
      })}
      {!visible.length && <p className="muted text-center py-4">{tr('暂无匹配模型', 'No matching models')}</p>}
    </div>
    <div className="dialog-actions">
      <Button onClick={onClose} disabled={pending}>{tr('取消', 'Cancel')}</Button>
      <Button variant="primary" busy={pending} onClick={() => void save()}>{tr('保存', 'Save')}</Button>
    </div>
  </Dialog>;
}

type KeyTarget = { vendor: Vendor; account: APIAccount } | { group: CustomGroup };
type ProxyTarget = { account: SubscriptionAccount } | KeyTarget;

function ReplaceButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return <IconButton label={label} disabled={disabled} onClick={onClick}>
    <ArrowRightLeft size={14} />
  </IconButton>;
}

function ReplaceKeyDialog({ target, onClose }: { target: KeyTarget; onClose: () => void }) {
  const { tr, mutate, run, busy } = useApp();
  const [key, setKey] = useState('');
  const account = 'group' in target ? target.group.customAccount : target.account;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const apiKey = key.trim();
    if (!apiKey || apiKey === account.apiKey) return;
    const ok = await run('replace-key', () => mutate(current => {
      if ('group' in target) {
        const { customAccount, models } = target.group;
        return editCustomGroup(current, customAccount, models, { ...customAccount, apiKey });
      }
      const vendor = current.profiles.find(item => item.name === target.vendor.name);
      const latest = vendor && effectiveAPIAccounts(vendor).find(item => item.id === target.account.id);
      if (!latest || latest.apiKey !== account.apiKey) throw new Error(tr('账号已变更，请刷新后重试', 'Account changed. Refresh and retry.'));
      return upsertAPIAccount(current, target.vendor.name, { ...latest, apiKey }, latest.id);
    }), tr('API Key 已替换', 'API key replaced'));
    if (ok) onClose();
  };
  return <Dialog title={tr('替换 API Key', 'Replace API key')} onClose={onClose}
    description={['vendor' in target ? target.vendor.name : account.baseUrl, maskAPIKey(account.apiKey)].join(' · ')}>
    <form onSubmit={submit}>
      <label className="field">{tr('新的 API Key', 'New API key')}
        <Input required autoFocus type="password" autoComplete="new-password" value={key} onChange={event => setKey(event.target.value)} />
      </label>
      <div className="dialog-actions">
        <Button onClick={onClose}>{tr('取消', 'Cancel')}</Button>
        <Button type="submit" variant="primary" busy={busy.has('replace-key')} disabled={!key.trim() || key.trim() === account.apiKey}>{tr('确认替换', 'Replace')}</Button>
      </div>
    </form>
  </Dialog>;
}

function AccountProxyMenu({ target }: { target: ProxyTarget }) {
  const { tr, mutate, run, busy } = useApp();
  const action = 'group' in target ? `proxy:custom:${target.group.models[0].id}`
    : `proxy:${'vendor' in target ? target.vendor.name : target.account.providerId}:${target.account.id}`;
  const account = 'group' in target ? target.group.customAccount : target.account;
  const { items, selected, select, openAddProxy, dialog } = useProxyOptions(account.outboundProxy || '', proxy => {
    void run(action, async () => {
      await mutate(current => {
        if ('group' in target) {
          const { customAccount, models } = target.group;
          return editCustomGroup(current, customAccount, models, { ...customAccount, outboundProxy: proxy });
        }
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

function AddAPIAccount({ vendor, onClose }: { vendor: Vendor; onClose: () => void }) {
  const { tr, mutate, run, busy } = useApp();
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState(vendor.baseUrl || '');
  const [apiKey, setApiKey] = useState('');
  const [outboundProxy, setOutboundProxy] = useState('');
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
        id: `acc-${crypto.randomUUID().slice(0, 8)}`,
        label: label.trim(),
        baseUrl: trimmedBase,
        apiKey: apiKey.trim(),
        outboundProxy: outboundProxy.trim(),
      }));
    }, tr('账号已保存', 'Account saved'));
    if (ok) onClose();
  };

  return (
    <Dialog
      title={tr('添加 API 账号', 'Add API account')}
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
