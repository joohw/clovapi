import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, CircleAlert, Eye, EyeOff, FolderSearch, LoaderCircle, Pencil, Plug, PlugZap, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { checked, useApp } from '../context';
import { modelSlug, providerId, proxyAddresses, removeAccount, removeVendor, reorderAccounts, saveModel, upsertVendor } from '../domain';
import type { DiscoveredSource, Preset, PresetCategory, SubscriptionAccount, Vendor, VendorModel, VendorUsageResult } from '../types';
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
  const { config, api, presets, gatewayUrl, status, busy, run, refresh, mutate, subscriptions, notify, tr } = useApp();
  const [search, setSearch] = useState('');
  const [providerEditor, setProviderEditor] = useState<{ vendor?: Vendor; category?: PresetCategory | 'all' } | null>(null);
  const [modelEditor, setModelEditor] = useState<{ vendor: Vendor; model?: VendorModel } | null>(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredSource[]>([]);
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => Promise<void> } | null>(null);
  const [usage, setUsage] = useState<Record<string, VendorUsageResult>>({});
  const { tests, test } = useModelTests();

  const scanLocal = (openDialog = true) => run('scan-local', async () => {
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
      notify(tr(`已导入 ${count} 项，部分同步提示：${res.warnings[0]}`, `Imported ${count} item(s), warning: ${res.warnings[0]}`));
    } else {
      notify(tr(`已导入 ${count} 项本机配置`, `Imported ${count} local source(s)`));
    }
    if (!ids) setDiscoveryOpen(false);
  });

  useEffect(() => {
    let active = true;
    void api.discoveryScan().then(res => {
      if (active && res.ok && res.sources) setDiscovered(res.sources);
    }).catch(() => {});
    return () => { active = false; };
  }, [api]);

  const unaddedDiscoveredCount = useMemo(
    () => discovered.filter(item => !item.alreadyAdded).length,
    [discovered],
  );

  const rootUrl = proxyAddresses(status).baseUrl;
  const unifiedBaseUrl = gatewayUrl || `${rootUrl}/v1`;

  const customVendor = config.profiles.find(vendor => vendor.kind === 'api' && vendor.name === 'Custom API');
  const ollamaVendor = config.profiles.find(vendor => vendor.kind === 'local' || providerId(vendor) === 'ollama');
  const subscriptionVendors = ['codex', 'claude-code'].map(id => ({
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

  const fetchModels = (vendor: Vendor, account?: SubscriptionAccount) => run(`fetch:${account?.id || vendor.name}`, async () => {
    checked(await api.profilesListModels(vendor.name, account?.credentialRef));
    await refresh();
  }, tr('模型列表已更新', 'Model list updated'));

  const queryUsage = (vendor: Vendor, account?: SubscriptionAccount) => run(`usage:${account?.id || vendor.name}`, async () => {
    const result = checked(await api.profilesUsage(vendor.name, account?.credentialRef));
    setUsage(current => ({ ...current, [account?.id || vendor.name]: result }));
  });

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
          <DropdownMenuItem onSelect={() => setModelEditor({ vendor: customVendor })}>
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
      description={tr('管理已添加的供应商、账号与模型资源，通过统一网关入口调用。', 'Manage added providers, accounts, and models through one unified gateway.')}
    >
      <Button variant="default" busy={busy.has('scan-local')} onClick={() => void scanLocal(true)}>
        <FolderSearch size={15} />
        {tr('扫描本机', 'Scan local')}
        {unaddedDiscoveredCount > 0 && <span className="scan-badge">{unaddedDiscoveredCount}</span>}
      </Button>
      {renderAddMenu('end')}
    </PageHeading>

    {unaddedDiscoveredCount > 0 && (
      <section className="panel discovery-banner" aria-label={tr('本机已发现配置', 'Discovered local sources')}>
        <div className="discovery-banner-text">
          <FolderSearch size={16} aria-hidden="true" />
          <span>
            {tr(
              `检测到 ${unaddedDiscoveredCount} 个本机可用凭据或 CLI 配置（可直接复用，无需重复登录或复制密钥）。`,
              `Found ${unaddedDiscoveredCount} local credential(s) or CLI configs ready to reuse without re-signing in.`,
            )}
          </span>
        </div>
        <div className="actions">
          <Button variant="ghost" onClick={() => void scanLocal(true)}>{tr('查看详情', 'Review')}</Button>
          <Button variant="primary" busy={busy.has('import-local')} onClick={() => void importLocal()}>
            {tr('一键全部导入', 'Import all')}
          </Button>
        </div>
      </section>
    )}

    <section className="panel gateway-banner" aria-label={tr('统一网关入口', 'Unified gateway endpoint')}>
      <div className="gateway-banner-item">
        <span className="gateway-label">
          <span className={`status-dot ${status.running ? 'running' : ''}`} />
          {tr('统一 Base URL (OpenAI 兼容)', 'Unified Base URL (OpenAI)')}
        </span>
        <div className="gateway-value">
          <code>{unifiedBaseUrl}</code>
          <CopyButton value={unifiedBaseUrl} label={tr('复制统一 Base URL', 'Copy unified base URL')} />
        </div>
      </div>
      <div className="gateway-banner-item">
        <span className="gateway-label">{tr('Anthropic / Gemini 入口', 'Anthropic / Gemini Root')}</span>
        <div className="gateway-value">
          <code>{rootUrl}</code>
          <CopyButton value={rootUrl} label={tr('复制网关根地址', 'Copy gateway root URL')} />
        </div>
      </div>
      <div className="gateway-banner-hint muted">
        {tr('请求传入 provider/model（如 deepseek/deepseek-chat）精确路由，或传裸模型名自动多源故障转移。', 'Pass provider/model (e.g. deepseek/deepseek-chat) or a bare model name for automatic multi-provider failover.')}
      </div>
    </section>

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
        const matchedPreset = presets.find(p => p.id === id || p.name.toLowerCase() === vendor.name.toLowerCase());
        const categoryTag = isCustomAPI
          ? tr('特殊 · 自定义多端点', 'Special · Per-model API')
          : matchedPreset?.category === 'official'
            ? tr('官方 API', 'Official API')
            : matchedPreset?.category === 'coding-plan'
              ? 'Coding Plan'
              : matchedPreset?.category === 'aggregator'
                ? tr('聚合平台', 'Aggregator')
                : '';
        const loggedIn = accounts.length > 0 || subscriptions.some(item => item.id === id && item.loggedIn);
        return <section className="panel provider-panel" key={vendor.name}>
          <div className="provider-heading">
            <div className="provider-identity">
              <ProviderIcon id={id} />
              <div>
                <h2>
                  <ProviderName id={id} fallback={vendor.name} />
                  <span className="type-tag">
                    {vendor.kind === 'subscription' ? tr('官方订阅', 'Subscription') : vendor.kind === 'local' ? tr('本地模型', 'Local') : categoryTag || id}
                  </span>
                  {vendor.kind === 'api' && !isCustomAPI && categoryTag && <span className="type-tag">{id}</span>}
                </h2>
                <p>
                  {vendorModels.length} {tr('个模型', 'models')}
                  {vendor.kind === 'subscription' && <> · {accounts.length} {tr('个账号', 'accounts')} · {loggedIn ? tr('已连接', 'Connected') : tr('未登录', 'Not connected')}</>}
                  {isNamedAPI && vendor.baseUrl && <> · <code>{vendor.baseUrl}</code></>}
                </p>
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
                        </div>
                        <Usage value={usage[account.id] || config.usageCache?.usages?.find(item => item.sourceId === account.id)} />
                      </div>
                      <div className="row-actions">
                        {accounts.length > 1 && <>
                          <IconButton label={tr('上移账号', 'Move account up')} disabled={index === 0 || busy.has(`order:${id}`) || Boolean(query)} onClick={() => void run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, index, index - 1)))}><ArrowUp size={14} /></IconButton>
                          <IconButton label={tr('下移账号', 'Move account down')} disabled={index === accounts.length - 1 || busy.has(`order:${id}`) || Boolean(query)} onClick={() => void run(`order:${id}`, () => mutate(current => reorderAccounts(current, id, index, index + 1)))}><ArrowDown size={14} /></IconButton>
                        </>}
                        <Button variant="ghost" busy={busy.has(`usage:${account.id}`)} onClick={() => void queryUsage(vendor, account)}>{tr('额度', 'Usage')}</Button>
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

            {shownModels.length > 0 ? (
              <div className={`provider-model-list ${vendor.kind === 'subscription' ? 'with-accounts' : ''}`}>
                {shownModels.map(model => {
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
              </div>
            ) : !query && (vendor.kind !== 'subscription' || accounts.length > 0) && (
              <div className="subtle-empty">
                {tr('暂无模型资源，点击右上角刷新自动拉取，或手动添加模型。', 'No models yet. Refresh to fetch models automatically, or add one manually.')}
              </div>
            )}

            {vendor.kind === 'api' && !!vendor.models.length && (
              <div className="provider-usage">
                <Button variant="ghost" busy={busy.has(`usage:${vendor.name}`)} onClick={() => void queryUsage(vendor)}>
                  {tr('查询供应商额度', 'Check provider usage')}
                </Button>
                <Usage value={usage[vendor.name]} />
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
        onRescan={() => void scanLocal(true)}
        onImport={(ids) => void importLocal(ids)}
        onClose={() => setDiscoveryOpen(false)}
      />
    )}
    {providerEditor && <ProviderEditor key={`${providerEditor.vendor?.name || 'new-provider'}:${providerEditor.category || 'all'}`} vendor={providerEditor.vendor} initialCategory={providerEditor.category} presets={presets} onClose={() => setProviderEditor(null)} onNotify={notify} />}
    {modelEditor && <ModelEditor key={`${modelEditor.vendor.name}/${modelEditor.model?.id || 'new'}`} {...modelEditor} onClose={() => setModelEditor(null)} />}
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
  const unadded = sources.filter(item => !item.alreadyAdded);
  return (
    <Dialog
      wide
      title={tr('扫描本机可用配置', 'Discovered local configurations')}
      description={tr('只读扫描 ~/.claude、~/.codex、OpenCode、Ollama / LM Studio 与环境变量。原生 OAuth 凭据将直接复用，不会复制或覆盖原文件。', 'Read-only scan of ~/.claude, ~/.codex, OpenCode, Ollama/LM Studio, and env vars. Native OAuth files are reused directly without copying or overwriting.')}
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
                    <span className="protocol-tag">{tr('已接入', 'Added')}</span>
                  ) : (
                    <Button variant="primary" disabled={busy} onClick={() => onImport([src.id])}>
                      {src.kind === 'subscription' ? tr('直接复用', 'Reuse') : tr('导入', 'Import')}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty
          title={tr('未发现可复用的本机配置', 'No local configurations found')}
          description={tr('未检测到可用的 ~/.claude、~/.codex、OpenCode、本地 Ollama/LM Studio 或环境变量密钥。', 'No ~/.claude, ~/.codex, OpenCode, local Ollama/LM Studio, or API key env vars were detected.')}
        />
      )}
      <div className="dialog-actions">
        <Button onClick={onRescan} disabled={busy}><RefreshCw size={14} />{tr('重新扫描', 'Rescan')}</Button>
        <Button onClick={onClose} disabled={busy}>{tr('关闭', 'Close')}</Button>
        {unadded.length > 0 && (
          <Button variant="primary" busy={busy} onClick={() => onImport()}>
            {tr(`一键导入全部 (${unadded.length})`, `Import all (${unadded.length})`)}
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
  return <div className="usage-content">{tiers?.map(tier => <div className="usage-tier" key={tier.name}><span>{tier.name}</span><meter min={0} max={100} value={tier.utilization} aria-label={tier.name} /><span>{Math.round(tier.utilization)}% {tr('已用', 'used')}</span></div>)}{!tiers?.length && <span>{value.text || value.usage?.data?.map(row => `${row.planName || ''} ${row.remaining ?? row.total ?? '—'} ${row.unit || ''}`).join(' · ') || value.error || tr('暂无额度数据', 'No usage data available')}</span>}</div>;
}

function ProviderEditor({
  vendor,
  initialCategory = 'all',
  presets,
  onClose,
  onNotify,
}: {
  vendor?: Vendor;
  initialCategory?: PresetCategory | 'all';
  presets: Preset[];
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}) {
  const { api, tr, mutate, refresh, run, busy } = useApp();
  const [category, setCategory] = useState<PresetCategory | 'all'>(initialCategory);
  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [name, setName] = useState(vendor?.name || '');
  const [baseUrl, setBaseUrl] = useState(vendor?.baseUrl || '');
  const [apiKey, setApiKey] = useState(vendor?.apiKey || '');
  const [apiStyle, setApiStyle] = useState(vendor?.apiStyle || 'chat');
  const [starterModel, setStarterModel] = useState('');
  const [autoFetch, setAutoFetch] = useState(!vendor);
  const [showKey, setShowKey] = useState(false);

  const visiblePresets = useMemo(
    () => category === 'all' ? presets : presets.filter(item => item.category === category),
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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('save-provider', async () => {
      const url = new URL(baseUrl.trim());
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error(tr('请输入 HTTP 或 HTTPS 地址', 'Use an HTTP or HTTPS URL'));
      }
      const trimmedName = name.trim();
      const trimmedStarter = starterModel.trim();
      const initialModels = vendor?.models?.length
        ? vendor.models
        : trimmedStarter
          ? [{ id: trimmedStarter, label: trimmedStarter, model: trimmedStarter, apiStyle }]
          : [];

      await mutate(current => upsertVendor(current, {
        name: trimmedName,
        kind: 'api',
        localProvider: '',
        subscriptionProviderId: '',
        modelAdapter: 'openai-compatible',
        apiStyle,
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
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
    title={vendor ? tr('编辑 API 供应商', 'Edit API provider') : tr('添加 API 供应商', 'Add API provider')}
    description={tr('选择常见预设或填写任意 OpenAI / Anthropic / Gemini 兼容端点，粘贴 Key 后自动聚合模型。', 'Pick a preset or enter any OpenAI / Anthropic / Gemini compatible endpoint.')}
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
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className={category === key ? 'selected' : ''} onClick={() => setCategory(key)}>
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
          </div>
          {selectedPresetDef?.note && <p className="preset-note muted">{selectedPresetDef.note}</p>}
        </div>
      )}
      <div className="form-grid">
        <label className="field">
          {tr('供应商名称', 'Provider name')}
          <Input required autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="DeepSeek" />
        </label>
        <label className="field">
          {tr('默认 API 格式', 'Default API format')}
          <select value={apiStyle} onChange={event => setApiStyle(event.target.value)}>
            <option value="chat">OpenAI Chat Completions</option>
            <option value="responses">OpenAI Responses</option>
            <option value="message">Anthropic Messages</option>
            <option value="gemini">Google Gemini</option>
          </select>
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
    <label className="field">{tr('API 格式', 'API format')}<select value={style} onChange={event => setStyle(event.target.value)}><option value="chat">OpenAI Chat Completions</option><option value="responses">OpenAI Responses</option><option value="message">Anthropic Messages</option><option value="gemini">Google Gemini</option></select></label>
    <label className="field">Base URL{!needsModelEndpoint && <span className="muted"> ({tr('留空则继承供应商', 'Optional, inherits provider')})</span>}<Input required={needsModelEndpoint} type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder={vendor.baseUrl || 'https://api.example.com/v1'} /></label>
    <label className="field">API Key{!needsModelEndpoint && <span className="muted"> ({tr('留空则继承供应商', 'Optional, inherits provider')})</span>}<div className="password-input"><Input required={needsModelEndpoint && !vendor.apiKey} type={showKey ? 'text' : 'password'} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="sk-…" /><IconButton label={showKey ? tr('隐藏密钥', 'Hide API key') : tr('显示密钥', 'Show API key')} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton></div></label>
    <div className="dialog-actions"><Button onClick={onClose} disabled={busy.has('save-model')}>{tr('取消', 'Cancel')}</Button><Button type="submit" variant="primary" busy={busy.has('save-model')}>{tr('保存模型', 'Save model')}</Button></div>
  </form></Dialog>;
}
