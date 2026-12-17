import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, CircleAlert, Eye, EyeOff, FolderSearch, Globe, LoaderCircle, Pencil, PlugZap, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { checked, useApp } from '../context';
import { effectiveAPIAccounts, maskAPIKey, matchVendorPreset, modelSlug, providerId, removeAccount, removeAPIAccount, removeVendor, reorderAccounts, reorderAPIAccounts, saveModel, sliceProviderModels, upsertAPIAccount, upsertVendor } from '../domain';
import type { APIAccount, DiscoveredSource, Preset, PresetCategory, SubscriptionAccount, Vendor, VendorModel, VendorUsageResult } from '../types';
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

export function Providers() {
  const { config, api, presets, busy, run, refresh, mutate, subscriptions, notify, tr } = useApp();
  const [search, setSearch] = useState('');
  const [providerEditor, setProviderEditor] = useState<{ vendor?: Vendor; category?: PresetCategory | 'all' | 'custom' } | null>(null);
  const [modelEditor, setModelEditor] = useState<{ vendor: Vendor; model?: VendorModel } | null>(null);
  const [accountProxyEditor, setAccountProxyEditor] = useState<SubscriptionAccount | null>(null);
  const [apiAccountEditor, setApiAccountEditor] = useState<{ vendor: Vendor; account?: APIAccount } | null>(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredSource[]>([]);
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => Promise<void> } | null>(null);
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

  const customVendor = config.profiles.find(vendor => vendor.kind === 'api' && vendor.name === 'Custom API');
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
  const filteredEntries = useMemo(() => {
    return visibleVendors.flatMap(vendor => {
      const id = providerId(vendor);
      const accounts = vendor.kind === 'subscription'
        ? config.subscriptionAccounts.filter(account => account.providerId === id)
        : [];
      const vendorModels = collectVendorModels(vendor, accounts);
      if (!query) {
        return [{ vendor, id, accounts, vendorModels, shownAccounts: accounts, shownModels: vendorModels }];
      }
      const vendorMatches = `${vendor.name} ${id} ${vendor.baseUrl}`.toLowerCase().includes(query);
      const shownAccounts = vendorMatches
        ? accounts
        : accounts.filter(account => `${account.accountName || ''} ${account.email || ''} ${account.label} ${account.plan || ''}`.toLowerCase().includes(query));
      const shownModels = vendorMatches
        ? vendorModels
        : vendorModels.filter(model => `${model.label} ${model.model} ${model.id} ${id}/${model.id} ${model.apiStyle}`.toLowerCase().includes(query));
      if (!vendorMatches && shownAccounts.length === 0 && shownModels.length === 0) return [];
      return [{ vendor, id, accounts, vendorModels, shownAccounts, shownModels }];
    });
  }, [visibleVendors, config.subscriptionAccounts, query]);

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
          <span>{tr('官方 API（OpenAI / Anthropic / Gemini / DeepSeek / MiniMax…）', 'Official API (OpenAI / Anthropic / Gemini / DeepSeek…)')}</span>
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
            <span><ProviderName id={id} /> {tr('订阅', 'subscription')}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{tr('特殊类型 & 本地模型', 'Special & Local')}</DropdownMenuLabel>
        {customVendor && (
          <DropdownMenuItem onSelect={() => setProviderEditor({ category: 'custom' })}>
            <ProviderIcon id="custom" small />
            <span>{tr('自定义 API（每条模型独立端点与 Key）', 'Custom API (per-model endpoint & key)')}</span>
          </DropdownMenuItem>
        )}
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
      {filteredEntries.length ? filteredEntries.map(({ vendor, id, accounts, vendorModels, shownAccounts, shownModels }) => {
        const isNamedAPI = vendor.kind === 'api' && vendor.name !== 'Custom API';
        const isCustomAPI = vendor.kind === 'api' && vendor.name === 'Custom API';
        const matchedPreset = matchVendorPreset(vendor, presets);
        const categoryTag = isCustomAPI
          ? tr('特殊 · 自定义多端点', 'Special · Per-model API')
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
        return <section className="panel provider-panel" key={vendor.name}>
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
                  {isNamedAPI && <> · {apiAccounts.length} {tr('个账号', 'accounts')}</>}
                  {isNamedAPI && apiAccounts.length === 0 && vendor.baseUrl && <> · <code>{vendor.baseUrl}</code></>}
                  {isNamedAPI && apiAccounts.length === 0 && vendor.outboundProxy && <> · <span className="protocol-tag">{vendor.outboundProxy}</span></>}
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
                <Button variant="ghost" onClick={() => setModelEditor({ vendor })}><Plus size={14} />{tr('添加模型', 'Add model')}</Button>
                {vendor.modelAdapter !== 'manual' && vendor.baseUrl && (
                  <IconButton label={tr('拉取上游模型', 'Fetch models')} disabled={busy.has(`fetch:${vendor.name}`)} onClick={() => void fetchModels(vendor)}>
                    <RefreshCw size={14} className={busy.has(`fetch:${vendor.name}`) ? 'spin' : ''} />
                  </IconButton>
                )}
                {isNamedAPI && <>
                  <IconButton label={tr('编辑供应商', 'Edit provider')} onClick={() => setProviderEditor({ vendor })}><Pencil size={14} /></IconButton>
                  <IconButton label={tr('删除供应商', 'Delete provider')} onClick={() => setConfirm({
                    title: tr('删除供应商？', 'Delete provider?'),
                    description: `${vendor.name} (${vendor.models.length} ${tr('个模型', 'models')})`,
                    action: () => mutate(current => removeVendor(current, vendor.name)),
                  })}><Trash2 size={14} /></IconButton>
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
                {shownAccounts.length > 0 ? shownAccounts.map((account, index) => {
                  const accountTitle = account.accountName || account.email || account.label;
                  return (
                    <div className="account-row" key={account.id}>
                      <div className="account-info">
                        <div className="account-title-line">
                          <strong>{accountTitle}</strong>
                          {account.accountName && account.email && account.accountName !== account.email && (
                            <span className="muted account-email">{account.email}</span>
                          )}
                          {account.plan && <span className="protocol-tag">{account.plan}</span>}
                          {account.nativeCredential && <span className="protocol-tag">{tr('本机复用', 'Local reuse')}</span>}
                          {account.outboundProxy && <span className="protocol-tag">{account.outboundProxy}</span>}
                        </div>
                        <Usage value={usage[account.id] || config.usageCache?.usages?.find(item => item.sourceId === account.id)} />
                      </div>
                      <div className="row-actions">
                        {accounts.length > 1 && <>
                          <IconButton label={tr('上移账号', 'Move account up')} disabled={index === 0 || busy.has(`order:${id}`) || Boolean(query)} onClick={() => void run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, index, index - 1)))}><ArrowUp size={14} /></IconButton>
                          <IconButton label={tr('下移账号', 'Move account down')} disabled={index === accounts.length - 1 || busy.has(`order:${id}`) || Boolean(query)} onClick={() => void run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, index, index + 1)))}><ArrowDown size={14} /></IconButton>
                        </>}
                        <IconButton label={tr('设置账号出站代理', 'Set account proxy')} onClick={() => setAccountProxyEditor(account)}><Globe size={14} /></IconButton>
                        <IconButton label={tr('刷新账号模型', 'Refresh account models')} disabled={busy.has(`fetch:${account.id}`)} onClick={() => void fetchModels(vendor, account)}><RefreshCw size={14} className={busy.has(`fetch:${account.id}`) ? 'spin' : ''} /></IconButton>
                        <IconButton label={tr('移除账号', 'Remove account')} onClick={() => setConfirm({ title: tr('移除订阅账号？', 'Remove subscription account?'), description: `${accountTitle} — ${account.nativeCredential ? tr('仅从 clovapi 取消复用关联，不会删除你本机原生 CLI 凭据。', 'Only unlinks from clovapi; your native CLI credentials stay intact.') : tr('将移除此账号的本地凭据与路由配置。', 'Local credentials and routes for this account will be removed.')}`, action: () => mutate(current => removeAccount(current, account)) })}><Trash2 size={14} /></IconButton>
                      </div>
                    </div>
                  );
                }) : !query && (
                  <div className="subtle-empty">
                    {tr('添加账号后即可同步订阅中的模型。', 'Add an account to sync your subscription models.')}
                    {loggedIn && <Button variant="ghost" onClick={() => void fetchModels(vendor)}>{tr('同步已有登录', 'Sync existing sign-in')}</Button>}
                  </div>
                )}
              </div>
            )}

            {isNamedAPI && apiAccounts.length > 0 && (
              <div className="accounts-section">
                {apiAccounts.map((acc, index) => {
                  const accountTitle = acc.label || tr(`账号 ${index + 1}`, `Account ${index + 1}`);
                  const keyPreview = maskAPIKey(acc.apiKey);
                  const endpoint = acc.baseUrl || vendor.baseUrl;
                  const stateKey = hasPersistedAPIAccounts ? `${vendor.name}::${acc.id}` : vendor.name;
                  const cachedUsage = hasPersistedAPIAccounts
                    ? config.usageCache?.usages?.find(item => item.vendor === vendor.name && item.sourceId === acc.id)
                    : config.usageCache?.usages?.find(item => item.vendor === vendor.name);
                  return (
                    <div className="account-row" key={acc.id}>
                      <div className="account-info">
                        <div className="account-title-line">
                          <strong>{accountTitle}</strong>
                          {keyPreview && <code className="muted">{keyPreview}</code>}
                          {endpoint && <span className="muted account-email"><code>{endpoint}</code></span>}
                          {acc.outboundProxy && <span className="protocol-tag">{acc.outboundProxy}</span>}
                        </div>
                        {vendor.usageSupported && <Usage value={usage[stateKey] || cachedUsage} />}
                      </div>
                      <div className="row-actions">
                        {apiAccounts.length > 1 && <>
                          <IconButton label={tr('上移账号', 'Move account up')} disabled={index === 0 || busy.has(`order-api:${vendor.name}`) || Boolean(query)} onClick={() => void run(`order-api:${vendor.name}`, () => mutate(current => reorderAPIAccounts(current, vendor.name, index, index - 1)))}><ArrowUp size={14} /></IconButton>
                          <IconButton label={tr('下移账号', 'Move account down')} disabled={index === apiAccounts.length - 1 || busy.has(`order-api:${vendor.name}`) || Boolean(query)} onClick={() => void run(`order-api:${vendor.name}`, () => mutate(current => reorderAPIAccounts(current, vendor.name, index, index + 1)))}><ArrowDown size={14} /></IconButton>
                        </>}
                        <IconButton label={tr('编辑账号与出站代理', 'Edit account & proxy')} onClick={() => setApiAccountEditor({ vendor, account: acc })}><Globe size={14} /></IconButton>
                        {vendor.modelAdapter !== 'manual' && endpoint && (
                          <IconButton label={tr('刷新账号模型与额度', 'Refresh models & quota')} disabled={busy.has(`fetch:${vendor.name}::${acc.id}`)} onClick={() => void fetchModels(vendor, undefined, hasPersistedAPIAccounts ? acc : undefined)}><RefreshCw size={14} className={busy.has(`fetch:${vendor.name}::${acc.id}`) ? 'spin' : ''} /></IconButton>
                        )}
                        <IconButton label={tr('编辑账号', 'Edit account')} onClick={() => setApiAccountEditor({ vendor, account: acc })}><Pencil size={14} /></IconButton>
                        {apiAccounts.length > 1 && (
                          <IconButton label={tr('移除账号', 'Remove account')} onClick={() => setConfirm({ title: tr('移除 API 账号？', 'Remove API account?'), description: `${vendor.name} · ${accountTitle}`, action: () => mutate(current => removeAPIAccount(current, vendor.name, acc.id)) })}><Trash2 size={14} /></IconButton>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {shownModels.length > 0 ? (() => {
              const isExpanded = Boolean(expandedVendors[vendor.name]);
              const { visibleModels, hiddenCount, hasMore } = sliceProviderModels(shownModels, isExpanded);
              return (
                <div className={`provider-model-list ${(vendor.kind === 'subscription' || (isNamedAPI && apiAccounts.length > 0)) ? 'with-accounts' : ''}`}>
                  {visibleModels.map(model => {
                    const unifiedId = `${id}/${model.id}`;
                    const displayName = model.label || model.model || model.id;
                    const upstreamNote = model.model && model.model !== model.id ? ` → ${model.model}` : '';
                    const result = tests[unifiedId];
                    return <div className="provider-model-row" key={model.id}>
                      <span className="model-indicator" />
                      <div className="provider-model-name" title={`${displayName} (${unifiedId}${upstreamNote})`}>
                        <strong>{displayName}</strong>
                        <code>{unifiedId}{upstreamNote}</code>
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
                          <IconButton label={tr('编辑模型', 'Edit model')} onClick={() => setModelEditor({ vendor, model })}><Pencil size={13} /></IconButton>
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
                        onClick={() => setExpandedVendors(current => ({ ...current, [vendor.name]: !isExpanded }))}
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
    {providerEditor && <ProviderEditor key={`${providerEditor.vendor?.name || 'new-provider'}:${providerEditor.category || 'all'}`} vendor={providerEditor.vendor} initialCategory={providerEditor.category} presets={presets} onClose={() => setProviderEditor(null)} onNotify={notify} />}
    {modelEditor && <ModelEditor key={`${modelEditor.vendor.name}/${modelEditor.model?.id || 'new'}`} {...modelEditor} onClose={() => setModelEditor(null)} />}
    {accountProxyEditor && <AccountProxyEditor key={accountProxyEditor.id} account={accountProxyEditor} onClose={() => setAccountProxyEditor(null)} />}
    {apiAccountEditor && <APIAccountEditor key={`${apiAccountEditor.vendor.name}/${apiAccountEditor.account?.id || 'new'}`} {...apiAccountEditor} onClose={() => setApiAccountEditor(null)} />}
    {confirm && <Confirm {...confirm} busy={busy.has('delete')} onClose={() => setConfirm(null)} onConfirm={() => void run('delete', confirm.action, tr('已删除', 'Deleted')).then(ok => { if (ok) setConfirm(null); })} />}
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
  const unadded = sources.filter(item => !item.alreadyAdded && !item.ignored);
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
        <Button onClick={onClose} disabled={busy}>{tr('关闭', 'Close')}</Button>
        {unadded.length > 0 && (
          <Button variant="primary" busy={busy} onClick={() => onImport()}>
            {tr(`纳管新增 (${unadded.length})`, `Unify new (${unadded.length})`)}
          </Button>
        )}
      </div>
    </Dialog>
  );
}

function Usage({ value }: { value?: VendorUsageResult }) {
  const { tr } = useApp();
  if (!value) return null;
  const tiers = value.usage?.tiers;
  const summary = value.text || value.usage?.data?.map(row => `${row.planName || ''} ${row.remaining ?? row.total ?? '—'} ${row.unit || ''}`.trim()).filter(Boolean).join(' · ');
  if (!tiers?.length && !summary) return null;
  return (
    <div className="usage-content">
      {tiers?.map(tier => {
        const used = Math.max(0, Math.min(100, Math.round(tier.utilization)));
        const remaining = Math.max(0, 100 - used);
        const tone = remaining <= 10 ? '#ef4444' : remaining <= 30 ? '#f59e0b' : '#22c55e';
        return (
          <div className="usage-tier" key={tier.name}>
            <span>{tier.name}</span>
            <div
              role="progressbar"
              aria-label={tier.name}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={remaining}
              title={`${used}% ${tr('已用', 'used')}`}
              style={{
                width: 84,
                height: 7,
                borderRadius: 999,
                background: 'var(--border)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${remaining}%`,
                  height: '100%',
                  background: tone,
                  borderRadius: 999,
                }}
              />
            </div>
            <span style={{ color: remaining === 0 ? '#ef4444' : undefined }}>
              {remaining}% {tr('剩余', 'left')}
            </span>
          </div>
        );
      })}
      {!tiers?.length && summary && <span>{summary}</span>}
    </div>
  );
}

const CUSTOM_MODEL_PRESET_ID = '__custom_model__';

function ProviderEditor({
  vendor,
  initialCategory = 'all',
  presets,
  onClose,
  onNotify,
}: {
  vendor?: Vendor;
  initialCategory?: PresetCategory | 'all' | 'custom';
  presets: Preset[];
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}) {
  const { api, tr, mutate, refresh, run, busy } = useApp();
  const [category, setCategory] = useState<PresetCategory | 'all' | 'custom'>(initialCategory);
  const [selectedPreset, setSelectedPreset] = useState<string>(initialCategory === 'custom' ? CUSTOM_MODEL_PRESET_ID : '');
  const [name, setName] = useState(vendor?.name || '');
  const [baseUrl, setBaseUrl] = useState(vendor?.baseUrl || '');
  const [apiKey, setApiKey] = useState(vendor?.apiKey || '');
  const [apiStyle, setApiStyle] = useState(vendor?.apiStyle || 'chat');
  const [outboundProxy, setOutboundProxy] = useState(vendor?.outboundProxy || '');
  const [starterModel, setStarterModel] = useState('');
  const [autoFetch, setAutoFetch] = useState(!vendor);
  const [showKey, setShowKey] = useState(false);

  const [customLabel, setCustomLabel] = useState('');
  const [customUpstream, setCustomUpstream] = useState('');
  const [customId, setCustomId] = useState('');
  const [customIdEdited, setCustomIdEdited] = useState(false);

  const isCustomMode = !vendor && (category === 'custom' || selectedPreset === CUSTOM_MODEL_PRESET_ID);

  const visiblePresets = useMemo(
    () => category === 'all' ? presets : category === 'custom' ? [] : presets.filter(item => item.category === category),
    [presets, category],
  );
  const selectedPresetDef = useMemo(
    () => presets.find(item => item.id === selectedPreset),
    [presets, selectedPreset],
  );

  const applyPreset = (preset: Preset) => {
    setSelectedPreset(preset.id);
    if (!vendor) setName(preset.name);
    setBaseUrl(preset.baseUrl);
    setApiStyle(preset.apiStyle || 'chat');
    setStarterModel(preset.defaultModel || '');
  };

  const selectCategory = (next: PresetCategory | 'all' | 'custom') => {
    setCategory(next);
    if (next === 'custom') {
      setSelectedPreset(CUSTOM_MODEL_PRESET_ID);
    } else if (selectedPreset === CUSTOM_MODEL_PRESET_ID) {
      setSelectedPreset('');
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('save-provider', async () => {
      const url = new URL(baseUrl.trim());
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error(tr('请输入 HTTP 或 HTTPS 地址', 'Use an HTTP or HTTPS URL'));
      }

      if (isCustomMode) {
        await mutate(current => {
          const ensured = current.profiles.some(item => item.name === 'Custom API')
            ? current
            : upsertVendor(current, {
                name: 'Custom API',
                kind: 'api',
                localProvider: '',
                subscriptionProviderId: '',
                modelAdapter: 'manual',
                baseUrl: '',
                apiKey: '',
                models: [],
              });
          return saveModel(ensured, 'Custom API', {
            id: customId.trim(),
            label: customLabel.trim(),
            model: customUpstream.trim(),
            apiStyle,
            baseUrl: baseUrl.trim(),
            apiKey: apiKey.trim(),
          });
        });
        onNotify(tr('自定义模型已保存', 'Custom model saved'));
        return;
      }

      const trimmedName = name.trim();
      const trimmedStarter = starterModel.trim();
      const initialModels = vendor?.models?.length
        ? vendor.models
        : trimmedStarter
          ? [{ id: trimmedStarter, label: trimmedStarter, model: trimmedStarter, apiStyle }]
          : [];

      const nextAccounts = vendor?.accounts?.length
        ? vendor.accounts.map((acc, i) => i === 0
            ? { ...acc, baseUrl: baseUrl.trim(), apiKey: apiKey.trim(), outboundProxy: outboundProxy.trim() }
            : acc)
        : [{
            id: 'acc-1',
            label: tr('默认账号', 'Default account'),
            baseUrl: baseUrl.trim(),
            apiKey: apiKey.trim(),
            outboundProxy: outboundProxy.trim(),
          }];

      await mutate(current => upsertVendor(current, {
        name: trimmedName,
        kind: 'api',
        localProvider: '',
        subscriptionProviderId: '',
        modelAdapter: 'openai-compatible',
        apiStyle,
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
        outboundProxy: outboundProxy.trim(),
        accounts: nextAccounts,
        models: initialModels,
      }, vendor?.name));

      if (autoFetch && apiKey.trim()) {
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
      : isCustomMode
        ? tr('添加自定义模型', 'Add custom model')
        : tr('添加 API 供应商', 'Add API provider')}
    description={isCustomMode
      ? tr('配置单条自定义模型的独立端点与密钥，客户端通过统一网关调用。', 'Configure an independent endpoint and key for one custom model.')
      : tr('选择常见预设或填写任意 OpenAI / Anthropic / Gemini 兼容端点，粘贴 Key 后自动聚合模型。', 'Pick a preset or enter any OpenAI / Anthropic / Gemini compatible endpoint.')}
    onClose={onClose}
  >
    <form onSubmit={submit}>
      {!vendor && presets.length > 0 && (
        <div className="preset-section">
          <div className="preset-header">
            <span className="preset-caption">{tr('供应商类型预设', 'Provider presets')}</span>
            <div className="filter-tabs">
              {([
                ['all', tr('全部', 'All')],
                ['official', tr('官方 API', 'Official API')],
                ['coding-plan', 'Coding Plan'],
                ['aggregator', tr('聚合平台', 'Aggregator')],
                ['custom', tr('自定义模型', 'Custom model')],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className={category === key ? 'selected' : ''} onClick={() => selectCategory(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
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
            {(category === 'all' || category === 'custom') && (
              <button
                type="button"
                className={`preset-chip ${selectedPreset === CUSTOM_MODEL_PRESET_ID ? 'selected' : ''}`}
                onClick={() => setSelectedPreset(CUSTOM_MODEL_PRESET_ID)}
              >
                <ProviderIcon id="custom" small />
                <span>{tr('自定义模型', 'Custom model')}</span>
              </button>
            )}
          </div>
          {selectedPresetDef?.note && !isCustomMode && <p className="preset-note muted">{selectedPresetDef.note}</p>}
        </div>
      )}
      {isCustomMode ? (
        <>
          <div className="form-grid">
            <label className="field">
              {tr('显示名称', 'Display name')}
              <Input required autoFocus value={customLabel} onChange={event => setCustomLabel(event.target.value)} placeholder="DeepSeek Chat" />
            </label>
            <label className="field">
              {tr('上游模型', 'Upstream model')}
              <Input
                required
                value={customUpstream}
                onChange={event => {
                  setCustomUpstream(event.target.value);
                  if (!customIdEdited) setCustomId(modelSlug(event.target.value));
                }}
                placeholder="deepseek-chat"
              />
            </label>
          </div>
          <div className="form-grid" style={{ marginTop: 15 }}>
            <label className="field">
              {tr('模型 ID', 'Model ID')}
              <Input required value={customId} onChange={event => { setCustomIdEdited(true); setCustomId(event.target.value); }} placeholder="deepseek-chat" />
              <small>{tr('统一调用时使用 custom/模型ID 或裸模型名。', 'Invoke via custom/model or bare model ID.')}</small>
            </label>
            <label className="field">
              {tr('API 格式', 'API format')}
              <Select value={apiStyle} onValueChange={setApiStyle}>
                <SelectTrigger className="field-select" aria-label={tr('API 格式', 'API format')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  <SelectItem value="chat">OpenAI Chat Completions</SelectItem>
                  <SelectItem value="responses">OpenAI Responses</SelectItem>
                  <SelectItem value="message">Anthropic Messages</SelectItem>
                  <SelectItem value="gemini">Google Gemini</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>
          <label className="field">
            Base URL
            <Input required type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://api.example.com/v1" />
          </label>
          <label className="field">
            API Key
            <div className="password-input">
              <Input required type={showKey ? 'text' : 'password'} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="sk-…" />
              <IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
            </div>
          </label>
          <div className="dialog-actions">
            <Button onClick={onClose} disabled={busy.has('save-provider')}>{tr('取消', 'Cancel')}</Button>
            <Button type="submit" variant="primary" busy={busy.has('save-provider')}>
              {tr('保存模型', 'Save model')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="form-grid">
            <label className="field">
              {tr('供应商名称', 'Provider name')}
              <Input required autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="DeepSeek" />
            </label>
            <label className="field">
              {tr('默认 API 格式', 'Default API format')}
              <Select value={apiStyle} onValueChange={setApiStyle}>
                <SelectTrigger className="field-select" aria-label={tr('默认 API 格式', 'Default API format')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  <SelectItem value="chat">OpenAI Chat Completions</SelectItem>
                  <SelectItem value="responses">OpenAI Responses</SelectItem>
                  <SelectItem value="message">Anthropic Messages</SelectItem>
                  <SelectItem value="gemini">Google Gemini</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>
          <label className="field">
            Base URL
            <Input required type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://api.deepseek.com/v1" />
          </label>
          <label className="field">
            API Key
            <div className="password-input">
              <Input required={!vendor} type={showKey ? 'text' : 'password'} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="sk-…" />
              <IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
            </div>
          </label>
          <label className="field">
            {tr('出站代理（可选）', 'Outbound proxy (optional)')}
            <Input value={outboundProxy} onChange={event => setOutboundProxy(event.target.value)} placeholder={tr('留空继承全局；支持 http:// / socks5:// 或 direct', 'Empty inherits global; supports http://, socks5:// or direct')} />
          </label>
          {!vendor && (
            <label className="field">
              {tr('保底模型（可选）', 'Fallback model (optional)')}
              <Input value={starterModel} onChange={event => setStarterModel(event.target.value)} placeholder="deepseek-chat" />
              <small>{tr('开启自动拉取后会同步全部可用模型；若上游不支持 /models，将保留此保底模型。', 'Auto-fetch syncs the full model list; if upstream has no /models endpoint, this fallback model is kept.')}</small>
            </label>
          )}
          <label className="checkbox-field">
            <input type="checkbox" checked={autoFetch} onChange={event => setAutoFetch(event.target.checked)} />
            <span>{tr('保存后自动从上游拉取可用模型列表', 'Automatically fetch models after saving')}</span>
          </label>
          <div className="dialog-actions">
            <Button onClick={onClose} disabled={busy.has('save-provider')}>{tr('取消', 'Cancel')}</Button>
            <Button type="submit" variant="primary" busy={busy.has('save-provider')}>
              {autoFetch ? tr('保存并同步模型', 'Save & sync models') : tr('保存供应商', 'Save provider')}
            </Button>
          </div>
        </>
      )}
    </form>
  </Dialog>;
}

function ModelEditor({ vendor, model, onClose }: { vendor: Vendor; model?: VendorModel; onClose: () => void }) {
  const { tr, mutate, run, busy } = useApp();
  const [label, setLabel] = useState(model?.label || '');
  const [upstream, setUpstream] = useState(model?.model || '');
  const [id, setId] = useState(model?.id || '');
  const [idEdited, setIdEdited] = useState(Boolean(model));
  const [style, setStyle] = useState(model?.apiStyle || vendor.apiStyle || 'chat');
  const [baseUrl, setBaseUrl] = useState(model?.baseUrl || vendor.baseUrl || '');
  const [apiKey, setApiKey] = useState(model?.apiKey || vendor.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const needsModelEndpoint = vendor.name === 'Custom API';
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
        </SelectContent>
      </Select>
    </label>
    <label className="field">Base URL{!needsModelEndpoint && <span className="muted"> ({tr('留空则继承供应商', 'Optional, inherits provider')})</span>}<Input required={needsModelEndpoint} type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder={vendor.baseUrl || 'https://api.example.com/v1'} /></label>
    <label className="field">API Key{!needsModelEndpoint && <span className="muted"> ({tr('留空则继承供应商', 'Optional, inherits provider')})</span>}<div className="password-input"><Input required={needsModelEndpoint && !vendor.apiKey} type={showKey ? 'text' : 'password'} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="sk-…" /><IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton></div></label>
    <div className="dialog-actions"><Button onClick={onClose} disabled={busy.has('save-model')}>{tr('取消', 'Cancel')}</Button><Button type="submit" variant="primary" busy={busy.has('save-model')}>{tr('保存模型', 'Save model')}</Button></div>
  </form></Dialog>;
}

function AccountProxyEditor({ account, onClose }: { account: SubscriptionAccount; onClose: () => void }) {
  const { tr, mutate, run, busy } = useApp();
  const [proxy, setProxy] = useState(account.outboundProxy || '');
  const title = account.accountName || account.email || account.label;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run(`proxy:${account.id}`, async () => {
      await mutate(current => ({
        ...current,
        subscriptionAccounts: current.subscriptionAccounts.map(item =>
          item.id === account.id ? { ...item, outboundProxy: proxy.trim() } : item,
        ),
      }));
    }, tr('账号出站代理已保存', 'Account outbound proxy saved'));
    if (ok) onClose();
  };
  return (
    <Dialog
      title={tr('设置账号出站代理', 'Account outbound proxy')}
      description={`${title} — ${tr('为该订阅账号单独指定代理，实现多账号网络隔离。留空则继承全局设置。', 'Bind an isolated outbound proxy for this subscription account. Leave empty to inherit global settings.')}`}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <label className="field">
          {tr('代理地址', 'Proxy URL')}
          <Input autoFocus value={proxy} onChange={event => setProxy(event.target.value)} placeholder="socks5://127.0.0.1:7891 / http://127.0.0.1:7890 / direct" />
          <small>{tr('支持 http://、https://、socks5://、socks5h://，或填 direct 强制直连。', 'Supports http://, https://, socks5://, socks5h://, or "direct" to force direct connection.')}</small>
        </label>
        <div className="dialog-actions">
          {proxy.trim() && <Button disabled={busy.has(`proxy:${account.id}`)} onClick={() => setProxy('')}>{tr('恢复继承全局', 'Clear')}</Button>}
          <Button onClick={onClose} disabled={busy.has(`proxy:${account.id}`)}>{tr('取消', 'Cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy.has(`proxy:${account.id}`)}>{tr('保存', 'Save')}</Button>
        </div>
      </form>
    </Dialog>
  );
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
          <Input value={outboundProxy} onChange={event => setOutboundProxy(event.target.value)} placeholder="socks5://127.0.0.1:7891 / http://127.0.0.1:7890 / direct" />
          <small>{tr('支持 http://、https://、socks5://、socks5h://，或填 direct 强制直连；留空继承全局。', 'Supports http://, https://, socks5://, socks5h://, "direct", or empty to inherit global.')}</small>
        </label>
        <div className="dialog-actions">
          <Button onClick={onClose} disabled={busy.has('save-api-account')}>{tr('取消', 'Cancel')}</Button>
          <Button type="submit" variant="primary" busy={busy.has('save-api-account')}>{tr('保存账号', 'Save account')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
