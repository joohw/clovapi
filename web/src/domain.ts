import type { AgentStatus, APIAccount, Preset, ProfilesLoadResult, ProxyStatusResult, RoutingGroup, SubscriptionAccount, Vendor, VendorModel } from './types';

export type Configuration = ProfilesLoadResult & {
  profiles: Vendor[];
  subscriptionAccounts: SubscriptionAccount[];
  routeBackends: NonNullable<ProfilesLoadResult['routeBackends']>;
  routingGroups: RoutingGroup[];
};

export function normalizeConfiguration(value: ProfilesLoadResult): Configuration {
  return {
    ...value,
    profiles: (value.profiles || []).map(vendor => ({ ...vendor, models: vendor.models || [] })),
    subscriptionAccounts: value.subscriptionAccounts || [],
    routeBackends: value.routeBackends || [],
    routingGroups: (value.routingGroups || []).map(group => ({ ...group, members: group.members || [] })),
  };
}

export function providerSlug(name: string): string {
  const lower = name.trim().toLowerCase();
  if (lower === 'custom api') return 'custom';
  if (lower === 'ollama') return 'ollama';
  if (lower === 'codex subscription') return 'codex';
  if (lower === 'claude subscription') return 'claude-code';
  return lower.replace(/[^a-z0-9_.]+/g, '-').replace(/^[.-]+|[.-]+$/g, '') || 'custom';
}

export function providerId(vendor: Vendor): string {
  if (vendor.subscriptionProviderId) return vendor.subscriptionProviderId;
  if (vendor.kind === 'local') return vendor.localProvider || 'ollama';
  return providerSlug(vendor.name);
}

export function upsertVendor(config: Configuration, vendor: Vendor, originalName?: string): Configuration {
  const name = vendor.name.trim();
  if (!name) throw new Error('Provider name is required');
  const duplicate = config.profiles.some(
    item => item.name.toLowerCase() === name.toLowerCase() && item.name !== originalName,
  );
  if (duplicate) throw new Error('Provider name already exists');
  const normalized: Vendor = { ...vendor, name, models: vendor.models || [] };
  const exists = originalName
    ? config.profiles.some(item => item.name === originalName)
    : config.profiles.some(item => item.name.toLowerCase() === name.toLowerCase());
  const profiles = exists
    ? config.profiles.map(item =>
        (originalName ? item.name === originalName : item.name.toLowerCase() === name.toLowerCase()) ? normalized : item,
      )
    : [...config.profiles, normalized];
  return { ...config, profiles };
}

export function removeVendor(config: Configuration, vendorName: string): Configuration {
  const target = config.profiles.find(item => item.name === vendorName);
  const pid = target ? providerId(target) : '';
  return {
    ...config,
    profiles: config.profiles.filter(item => item.name !== vendorName),
    routeBackends: pid ? config.routeBackends.filter(item => item.providerId !== pid) : config.routeBackends,
  };
}

export function modelSlug(model: string): string {
  return model.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'model';
}

export function saveModel(config: Configuration, vendorName: string, model: VendorModel, originalId?: string): Configuration {
  const vendor = config.profiles.find(item => item.name === vendorName);
  if (!vendor) throw new Error('Provider not found');
  if (!model.id.trim() || !model.model.trim() || !model.label.trim()) throw new Error('Model ID, name and upstream model are required');
  if (originalId && !vendor.models.some(item => item.id === originalId)) throw new Error('This model was removed. Refresh and try again.');
  if (vendor.models.some(item => item.id.toLowerCase() === model.id.toLowerCase() && item.id !== originalId)) throw new Error('Model ID already exists');
  const updated = originalId ? { ...model, id: originalId } : model;
  return { ...config, profiles: config.profiles.map(item => item.name !== vendorName ? item : {
    ...item, models: originalId ? item.models.map(entry => entry.id === originalId ? updated : entry) : [...item.models, updated],
  }) };
}

export function reorderAccounts(config: Configuration, provider: string, from: number, to: number): Configuration {
  const accounts = config.subscriptionAccounts.filter(item => item.providerId === provider);
  if (from < 0 || to < 0 || from >= accounts.length || to >= accounts.length || from === to) return config;
  const [moved] = accounts.splice(from, 1);
  accounts.splice(to, 0, moved);
  const order = new Map(accounts.map((item, index) => [item.id, index + 1]));
  return {
    ...config,
    subscriptionAccounts: [...config.subscriptionAccounts.filter(item => item.providerId !== provider), ...accounts],
    routeBackends: config.routeBackends.map(item => item.providerId === provider && item.sourceType === 'subscription' && order.has(item.sourceId || '')
      ? { ...item, priority: order.get(item.sourceId || '')! } : item),
  };
}

export function removeAccount(config: Configuration, account: SubscriptionAccount): Configuration {
  const remaining = config.subscriptionAccounts.filter(item => item.id !== account.id);
  const hasAccounts = remaining.some(item => item.providerId === account.providerId);
  return {
    ...config, subscriptionAccounts: remaining,
    routeBackends: config.routeBackends.filter(item => item.sourceId !== account.id),
    profiles: config.profiles.map(vendor => providerId(vendor) === account.providerId && !hasAccounts ? { ...vendor, models: [] } : vendor),
  };
}

export function effectiveAPIAccounts(vendor: Vendor): APIAccount[] {
  if (vendor.kind !== 'api' || vendor.name === 'Custom API') return [];
  if (vendor.accounts && vendor.accounts.length > 0) return vendor.accounts;
  if (vendor.apiKey.trim() || vendor.baseUrl.trim()) {
    return [{
      id: 'acc-1',
      label: '默认账号',
      baseUrl: vendor.baseUrl,
      apiKey: vendor.apiKey,
      outboundProxy: vendor.outboundProxy,
    }];
  }
  return [];
}

function syncVendorFromAPIAccounts(vendor: Vendor, accounts: APIAccount[]): Vendor {
  const first = accounts[0];
  return {
    ...vendor,
    accounts,
    baseUrl: first?.baseUrl?.trim() || vendor.baseUrl,
    apiKey: first ? first.apiKey : '',
    outboundProxy: vendor.outboundProxy,
  };
}

export function upsertAPIAccount(config: Configuration, vendorName: string, account: APIAccount, originalId?: string): Configuration {
  const vendor = config.profiles.find(item => item.name === vendorName);
  if (!vendor) throw new Error('Provider not found');
  const current = effectiveAPIAccounts(vendor);
  const nextAcc: APIAccount = {
    id: account.id.trim() || `acc-${Date.now().toString(36)}`,
    label: account.label?.trim() || `Account ${current.length + 1}`,
    baseUrl: account.baseUrl?.trim() || vendor.baseUrl,
    apiKey: account.apiKey.trim(),
    outboundProxy: account.outboundProxy?.trim() || '',
  };
  const exists = Boolean(originalId && current.some(item => item.id === originalId));
  const accounts = exists
    ? current.map(item => (item.id === originalId ? { ...nextAcc, id: originalId! } : item))
    : [...current, nextAcc];
  return {
    ...config,
    profiles: config.profiles.map(item => (item.name === vendorName ? syncVendorFromAPIAccounts(item, accounts) : item)),
  };
}

export function removeAPIAccount(config: Configuration, vendorName: string, accountId: string): Configuration {
  const vendor = config.profiles.find(item => item.name === vendorName);
  if (!vendor) return config;
  const remaining = effectiveAPIAccounts(vendor).filter(item => item.id !== accountId);
  return {
    ...config,
    routeBackends: config.routeBackends.filter(item => !(item.sourceType === 'api' && item.sourceId === accountId)),
    profiles: config.profiles.map(item => (item.name === vendorName ? syncVendorFromAPIAccounts(item, remaining) : item)),
  };
}

export function reorderAPIAccounts(config: Configuration, vendorName: string, from: number, to: number): Configuration {
  const vendor = config.profiles.find(item => item.name === vendorName);
  if (!vendor) return config;
  const accounts = [...effectiveAPIAccounts(vendor)];
  if (from < 0 || to < 0 || from >= accounts.length || to >= accounts.length || from === to) return config;
  const [moved] = accounts.splice(from, 1);
  accounts.splice(to, 0, moved);
  const pid = providerId(vendor);
  const order = new Map(accounts.map((item, index) => [item.id, index + 1]));
  return {
    ...config,
    profiles: config.profiles.map(item => (item.name === vendorName ? syncVendorFromAPIAccounts(item, accounts) : item)),
    routeBackends: config.routeBackends.map(item =>
      item.providerId === pid && item.sourceType === 'api' && order.has(item.sourceId || '')
        ? { ...item, priority: order.get(item.sourceId || '')! }
        : item,
    ),
  };
}

function normalizeURLForPresetMatch(raw: string): string {
  return raw.trim().toLowerCase().replace(/\/+$/, '');
}

export type CustomAccount = { baseUrl: string; apiKey: string; outboundProxy?: string };
export type CustomGroup = { customAccount: CustomAccount; models: VendorModel[] };

export function groupCustomModels(vendor: Vendor) {
  const groups = new Map<string, CustomGroup>();
  for (const model of vendor.models) {
    const baseUrl = (model.baseUrl || vendor.baseUrl).trim();
    const apiKey = (model.apiKey || vendor.apiKey).trim();
    const identity = JSON.stringify([baseUrl.replace(/\/+$/, ''), apiKey]);
    const group = groups.get(identity);
    if (group) group.models.push(model);
    else groups.set(identity, { customAccount: { baseUrl, apiKey, ...(model.outboundProxy && { outboundProxy: model.outboundProxy }) }, models: [model] });
  }
  return [...groups.values()];
}

// Local IDs share the custom/ namespace across all endpoints. Only the upstream
// model name within the current account determines whether it was imported.
export function customModelOptions(fetched: VendorModel[], draft: VendorModel[], otherModels: VendorModel[]) {
  const used = new Set([...draft, ...otherModels].map(model => model.id.trim().toLowerCase()));
  const added = new Set(draft.map(item => (item.model || item.id).trim().toLowerCase()));
  return fetched.map(item => {
    const upstream = item.model || item.id;
    if (added.has(upstream.toLowerCase())) return { model: item, added: true };
    const base = modelSlug(upstream);
    let id = base;
    for (let suffix = 2; used.has(id); suffix++) id = `${base}-${suffix}`;
    used.add(id);
    return { model: { ...item, id }, added: false };
  });
}

function resolveCustomGroup(config: Configuration, account: CustomAccount, models: VendorModel[]) {
  const vendor = config.profiles.find(item => item.kind === 'api' && item.name === 'Custom API');
  if (!vendor) throw new Error('Custom API group no longer exists');
  const group = groupCustomModels(vendor).find(({ customAccount }) =>
    customAccount.baseUrl === account.baseUrl && customAccount.apiKey === account.apiKey
  );
  const ids = new Set(models.map(model => model.id));
  if (!group || group.models.length !== ids.size || group.models.some(model => !ids.has(model.id))) {
    throw new Error('Custom API group changed. Refresh and try again.');
  }
  return { vendor, ids };
}

export function editCustomGroup(
  config: Configuration,
  account: CustomAccount | undefined,
  models: VendorModel[],
  next: CustomAccount,
  draft: VendorModel[] = models,
): Configuration {
  if (!draft.length) throw new Error('Add at least one model');
  if (!account && !config.profiles.some(item => item.name === 'Custom API')) {
    config = upsertVendor(config, {
      name: 'Custom API', kind: 'api', localProvider: '', subscriptionProviderId: '',
      modelAdapter: 'manual', baseUrl: '', apiKey: '', models: [],
    });
  }
  const { vendor, ids } = account
    ? resolveCustomGroup(config, account, models)
    : { vendor: config.profiles.find(item => item.name === 'Custom API')!, ids: new Set<string>() };
  const original = new Map(models.map(model => [model.id, model]));
  const remaining = vendor.models.filter(model => !ids.has(model.id));
  const used = new Set(remaining.map(model => model.id.toLowerCase()));
  const updated = new Map<string, VendorModel>();
  const outboundProxy = next.outboundProxy ?? account?.outboundProxy;
  for (const model of draft) {
    const id = model.id.trim();
    if (!id || used.has(id.toLowerCase())) throw new Error('Missing or duplicate model ID: ' + id);
    used.add(id.toLowerCase());
    updated.set(id, { ...model, id, baseUrl: next.baseUrl, apiKey: next.apiKey,
      ...(outboundProxy !== undefined && { outboundProxy }) });
  }

  const merged = vendor.models.flatMap(model => {
    const previous = original.get(model.id);
    if (!previous) return [model];
    if (previous.label !== model.label || previous.model !== model.model || previous.apiStyle !== model.apiStyle) {
      throw new Error('Model changed. Refresh and try again.');
    }
    const replacement = updated.get(model.id);
    return replacement ? [{ ...model, ...replacement }] : [];
  });
  for (const model of updated.values()) {
    if (!ids.has(model.id)) merged.push(model);
  }
  const pid = providerId(vendor);
  return {
    ...config,
    profiles: config.profiles.map(item => item === vendor ? { ...item, models: merged } : item),
    routeBackends: config.routeBackends.filter(route => route.providerId !== pid || !ids.has(route.modelId) || updated.has(route.modelId)),
  };
}

export function removeCustomGroup(config: Configuration, account: { baseUrl: string; apiKey: string }, models: VendorModel[]): Configuration {
  const { vendor, ids } = resolveCustomGroup(config, account, models);
  const pid = providerId(vendor);
  return {
    ...config,
    profiles: config.profiles.map(item => item === vendor
      ? { ...item, models: item.models.filter(model => !ids.has(model.id)) }
      : item),
    routeBackends: config.routeBackends.filter(route => route.providerId !== pid || !ids.has(route.modelId)),
  };
}

export function matchVendorPreset(vendor: Vendor, presets: Preset[]): Preset | undefined {
  const id = providerId(vendor).toLowerCase();
  const nameLower = vendor.name.trim().toLowerCase();
  const byIdOrName = presets.find(p => p.id.toLowerCase() === id || p.name.toLowerCase() === nameLower);
  if (byIdOrName) return byIdOrName;
  const vendorBase = normalizeURLForPresetMatch(vendor.baseUrl || vendor.accounts?.[0]?.baseUrl || '');
  if (!vendorBase) return undefined;
  const byExactBase = presets.find(p => normalizeURLForPresetMatch(p.baseUrl) === vendorBase);
  if (byExactBase) return byExactBase;
  try {
    const vendorHost = new URL(vendorBase).host.toLowerCase();
    return presets.find(p => {
      try {
        return new URL(p.baseUrl).host.toLowerCase() === vendorHost;
      } catch {
        return false;
      }
    });
  } catch {
    return undefined;
  }
}

export function maskAPIKey(key?: string): string {
  const trimmed = (key || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}…`;
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export function parseProxyAddress(value: string): { host: string; port: number } {
  const url = new URL(value.includes('://') ? value : `http://${value}`);
  if (url.protocol !== 'http:' || url.username || url.password || (url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) throw new Error('Use an HTTP host and port, without a path');
  // URL normalizes an explicit :80 to an empty port; preserve it.
  const authority = value.replace(/^http:\/\//, '').split('/')[0];
  const explicitPort = authority.match(/:(\d+)$/)?.[1];
  const port = Number(explicitPort || url.port || 27483);
  if (!url.hostname || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid proxy address');
  return { host: url.hostname.replace(/^\[|\]$/g, ''), port };
}

export function proxyAddresses(status: ProxyStatusResult): { listenAddress: string; baseUrl: string } {
  const configuredHost = status.config?.host?.trim() || status.host?.trim() || '0.0.0.0';
  const configuredPort = status.config?.port || status.port || 27483;
  const formatAddress = (host: string, port: number) => `${host.includes(':') ? `[${host}]` : host}:${port}`;
  const listenAddress = formatAddress(configuredHost, configuredPort);
  if (status.running && status.baseUrl) return { listenAddress, baseUrl: status.baseUrl };

  // A stopped proxy still reports its last active endpoint. The next start
  // uses the saved configuration, which may already have a different address.
  const host = status.running ? status.host?.trim() || configuredHost : configuredHost;
  const port = status.running ? status.port || configuredPort : configuredPort;
  const clientHost = ['0.0.0.0', '::', '::ffff:0.0.0.0'].includes(host.toLowerCase()) ? '127.0.0.1' : host;
  return { listenAddress, baseUrl: `http://${formatAddress(clientHost, port)}` };
}

export function groupSlug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9_.]+/g, '-').replace(/^[.-]+|[.-]+$/g, '') || 'group';
}

export const MAX_GROUP_MODELS = 6;

export function defaultGroupMembers(models: Array<{ providerId: string; modelId: string }>) {
  return models.slice(0, 3).map(({ providerId, modelId }) => ({
    id: `${providerId}/${modelId}`, providerId, modelId, enabled: true, weight: 1,
  }));
}

export function saveRoutingGroup(config: Configuration, group: RoutingGroup, originalId?: string): Configuration {
  const name = group.name.trim();
  const id = groupSlug(group.id || name);
  if (!name) throw new Error('Group name is required');
  if (!id) throw new Error('Group ID is required');
  const duplicate = config.routingGroups.some(
    item => item.id.toLowerCase() === id.toLowerCase() && item.id !== originalId,
  );
  if (duplicate) throw new Error('Routing group ID already exists');
  const existing = config.routingGroups.find(item => item.id === originalId);
  if (group.members.length > Math.max(MAX_GROUP_MODELS, existing?.members.length ?? 0)) {
    throw new Error(`A routing group can contain at most ${MAX_GROUP_MODELS} models`);
  }
  const normalized: RoutingGroup = {
    ...group,
    id: originalId || id,
    name,
    pick: group.members.some(m => m.id === group.pick) ? group.pick : undefined,
    description: group.description?.trim() || '',
    members: group.members.map(m => ({ ...m, id: m.id || `${m.providerId}/${m.modelId}`, weight: m.weight || 1 })),
  };
  const exists = Boolean(originalId && config.routingGroups.some(item => item.id === originalId));
  return {
    ...config,
    routingGroups: exists
      ? config.routingGroups.map(item => item.id === originalId ? normalized : item)
      : [...config.routingGroups, normalized],
  };
}

export function removeRoutingGroup(config: Configuration, groupId: string): Configuration {
  return {
    ...config,
    routingGroups: config.routingGroups.filter(item => item.id !== groupId),
  };
}

export function reorderGroupMember(config: Configuration, groupId: string, from: number, to: number): Configuration {
  return {
    ...config,
    routingGroups: config.routingGroups.map(group => {
      if (group.id !== groupId) return group;
      if (from < 0 || to < 0 || from >= group.members.length || to >= group.members.length || from === to) return group;
      const members = [...group.members];
      const [moved] = members.splice(from, 1);
      members.splice(to, 0, moved);
      return { ...group, members };
    }),
  };
}

export const PROVIDER_MODELS_COLLAPSE_LIMIT = 5;

export function sliceProviderModels(
  models: VendorModel[],
  expanded: boolean,
  limit = PROVIDER_MODELS_COLLAPSE_LIMIT,
): {
  visibleModels: VendorModel[];
  hiddenCount: number;
  hasMore: boolean;
} {
  const hasMore = models.length > limit;
  const visibleModels = expanded || !hasMore ? models : models.slice(0, limit);
  return {
    visibleModels,
    hiddenCount: models.length - visibleModels.length,
    hasMore,
  };
}

export function agentStatusKind(agent: AgentStatus) {
  if (agent.connected) return agent.installed ? 'connected' : 'connected-missing';
  if (agent.installed) return 'available';
  return agent.hasConfig ? 'config-only' : 'missing';
}

export function partitionAgents(agents: AgentStatus[]): {
  rows: AgentStatus[];
  iconsOnly: AgentStatus[];
} {
  const rows: AgentStatus[] = [];
  const iconsOnly: AgentStatus[] = [];
  for (const agent of agents) {
    if (agent.installed || agent.hasConfig || agent.connected) {
      rows.push(agent);
    } else {
      iconsOnly.push(agent);
    }
  }
  const priority = (agent: AgentStatus) => agent.connected ? 0 : agent.installed ? 1 : 2;
  rows.sort((a, b) => priority(a) - priority(b));
  return { rows, iconsOnly };
}

export function pickGroupMember(config: Configuration, groupId: string, memberId: string): Configuration {
  return {
    ...config,
    routingGroups: config.routingGroups.map(group =>
      group.id === groupId ? { ...group, pick: memberId } : group,
    ),
  };
}

export function endpointKey(raw: string) {
  try {
    const u = new URL(raw.trim());
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch { return raw.trim().replace(/\/+$/, ''); }
}

export function defaultProxyAddress(config: Configuration) {
  const value = config.proxy?.outboundProxy?.trim() || '';
  return /^(direct|none|off)$/i.test(value) ? '' : value;
}

// Count account → provider → default bindings, ignoring the provider's account mirror.
export function proxyUsage(config: Configuration, systemProxy?: string) {
  const usage = new Map<string, Map<string, string[]>>();
  const record = (choice: string | undefined, endpoint: string, label: string) => {
    const address = choice?.trim() || defaultProxyAddress(config);
    // The empty slot key tracks the live system proxy, not a saved URL.
    if ((!address && !systemProxy) || /^(direct|none|off)$/i.test(address)) return;
    const groups = usage.get(address) ?? new Map<string, string[]>();
    const key = endpointKey(endpoint);
    groups.set(key, [...(groups.get(key) ?? []), label]);
    usage.set(address, groups);
  };
  for (const vendor of config.profiles) {
    if (vendor.kind !== 'api') continue;
    if (vendor.name === 'Custom API') {
      for (const { customAccount } of groupCustomModels(vendor)) {
        record(customAccount.outboundProxy || vendor.outboundProxy, customAccount.baseUrl, vendor.name);
      }
      continue;
    }
    const accounts = effectiveAPIAccounts(vendor);
    if (!accounts.length && vendor.baseUrl) record(vendor.outboundProxy, vendor.baseUrl, vendor.name);
    for (const account of accounts) {
      record(account.outboundProxy || vendor.outboundProxy, account.baseUrl || vendor.baseUrl || vendor.name,
        vendor.name + ' · ' + (account.label || account.id));
    }
  }
  for (const a of config.subscriptionAccounts) {
    record(a.outboundProxy, a.providerId, a.providerId + ' · ' + (a.accountName || a.label || a.email || a.id));
  }
  return usage;
}

export function quotaDisplay(utilization: number) {
  const used = Math.max(0, Math.min(100, utilization));
  const state = used >= 100 ? 'exhausted' : used >= 80 ? 'warning' : 'normal';
  return { used, state };
}

export function gatewayTestTarget(groups: RoutingGroup[], models: Array<{ providerId: string; modelId: string }>) {
  const available = models.filter(model => model.providerId !== 'group');
  for (const group of groups) {
    if (!group.enabled) continue;
    const members = group.members.filter(member => member.enabled);
    const picked = group.strategy === 'manual' && members.find(member => member.id === group.pick);
    for (const member of picked ? [picked] : members) {
      const match = available.find(model => model.providerId === member.providerId && model.modelId === member.modelId);
      if (match) return match;
    }
  }
  return available[0];
}


// Agent requests are a subset of the two transport paths, not a third route.
export function trafficCounts(activity: import('./types').RouteActivity | null) {
  const split = (total = 0, inbound = 0) => ({ in: inbound, out: total - inbound });
  const direct = split(activity?.direct, activity?.directInbound);
  const proxied = split(activity?.proxied, activity?.proxiedInbound);
  return {
    direct, proxied,
    agent: split(activity?.agent, activity?.agentInbound),
    shared: { in: direct.in + proxied.in, out: direct.out + proxied.out },
  };
}
