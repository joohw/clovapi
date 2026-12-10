export {};

export type ManagementAPI = {
  which(command: string): Promise<{ ok?: boolean; exists?: boolean; path?: string; error?: string }>;
  authStatus(): Promise<{ ok?: boolean; items?: SubscriptionItem[]; error?: string }>;
  authLogin(
    payload: string | { provider: string; credentialRef?: string },
  ): Promise<{ ok?: boolean; cancelled?: boolean; error?: string }>;
  cancelAuthLogin(provider: string): Promise<{ ok?: boolean; error?: string }>;
  authLogout(provider: string): Promise<ProfilesLoadResult>;
  proxyStatus(): Promise<ProxyStatusResult>;
  proxyHealth(): Promise<ProxyHealthResult>;
  proxyStart(port?: number, host?: string): Promise<ProxyStatusResult>;
  proxyConfigSave(payload: ProxyConfig): Promise<{ ok?: boolean; proxy?: ProxyConfig; error?: string }>;
  proxyStop(options?: { suppressAutostart?: boolean }): Promise<{ ok?: boolean; error?: string }>;
  proxyLogsList(payload?: {
    scope?: "calls" | "system" | "all";
    limit?: number;
    offset?: number;
    apiKey?: string;
    apiKeyUnidentified?: boolean;
  }): Promise<ProxyLogsResult>;
  proxyLogsClear(scope?: "calls" | "system" | "all"): Promise<ProxyLogsResult>;
  profilesLoad(): Promise<ProfilesLoadResult>;
  profilesSave(payload: {
    profiles: Vendor[];
    proxy?: ProxyConfig;
    subscriptionAccounts?: SubscriptionAccount[];
    routeBackends?: RouteBackend[];
    routingGroups?: RoutingGroup[];
  }): Promise<ProfilesSaveResult>;
  profilesTest(payload: string | ProfileTestPayload): Promise<ProfileTestResult>;
  profilesListModels(vendorName: string, credentialRef?: string): Promise<ListVendorModelsResult>;
  profilesModels(): Promise<ModelListResult>;
  profilesUsage(vendorName: string, credentialRef?: string): Promise<VendorUsageResult>;
  profilesCatalog(): Promise<ModelAdaptersResult>;
  routingHealth(): Promise<RoutingHealthResult>;
  agentsList(): Promise<AgentsListResult>;
  agentsBind(agentId: string, groupId: string): Promise<AgentActionResult>;
  agentsRestore(agentId: string): Promise<AgentActionResult>;
  discoveryScan(): Promise<DiscoveryScanResult>;
  discoveryImport(ids?: string[]): Promise<DiscoveryImportResult>;

};

export type ProxyHealthResult = {
  ok?: boolean;
  passed?: boolean;
  error?: string;
  url?: string;
  latencyMs?: number;
  body?: unknown;
};

export type ProxyBridge = {
  status(): Promise<ProxyStatusResult>;
  health(): Promise<ProxyHealthResult>;
  start(port?: number): Promise<ProxyStatusResult>;
  stop(options?: { suppressAutostart?: boolean }): Promise<{ ok?: boolean; error?: string }>;
};

export type ProxyLogsBridge = {
  list(payload?: { limit?: number; offset?: number }): Promise<ProxyLogsResult>;
  clear(scope?: "calls" | "system" | "all"): Promise<ProxyLogsResult>;
};

export type ProxyConfig = {
  enabled?: boolean;
  host?: string;
  port?: number;
  outboundProxy?: string;
  debugLocalOnly?: boolean;
};

export type ProxyStatusResult = {
  ok?: boolean;
  error?: string;
  running?: boolean;
  managed?: boolean;
  pid?: number | null;
  external?: boolean;
  port?: number;
  host?: string;
  baseUrl?: string;
  config?: ProxyConfig;
};

export type ProxyLogEntry = {
  id: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  status?: number;
  apiKey?: ProxyLogAPIKeySummary;
  route?: ProxyLogRoute;
  request: {
    method: string;
    url: string;
    proto?: string;
    headers: Record<string, string>;
    body: string;
  };
  upstream: {
    method: string;
    url: string;
    requestHeaders?: Record<string, string>;
    status: number;
    headers: Record<string, string>;
    body: string;
  };
  tokenUsage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    cacheReadTokens?: number;
    cacheCreationTokens?: number;
    reasoningTokens?: number;
  };
  toolCallCount?: number;
  errorKind?: string;
  error?: string;
};

export type ProxyLogRoute = {
  backendId?: string;
  sourceType?: string;
  sourceId?: string;
  sourceLabel?: string;
  providerId?: string;
  requestedModel?: string;
  upstreamModel?: string;
  attemptCount?: number;
  attemptBackends?: string[];
};

export type ProxyLogAPIKeySummary = {
  label?: string;
  fingerprint?: string;
};

export type ProxyLogAPIKeyAggregate = {
  apiKey?: ProxyLogAPIKeySummary;
  count: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  toolCallCount?: number;
  errorCount?: number;
  lastStartedAt?: string;
  unidentified?: boolean;
};

export type ProxySystemLogEntry = {
  id: string;
  at: string;
  stream: string;
  message: string;
};

export type ProxyLogsResult = {
  ok?: boolean;
  error?: string;
  requests?: ProxyLogEntry[];
  system?: ProxySystemLogEntry[];
  apiKeyAggregates?: ProxyLogAPIKeyAggregate[];
  callLogPage?: {
    limit?: number;
    offset?: number;
    hasMore?: boolean;
  };
};

export type ProfilesLoadResult = {
  ok?: boolean;
  error?: string;
  profiles?: Vendor[];
  proxy?: ProxyConfig;
  subscriptionAccounts?: SubscriptionAccount[];
  routeBackends?: RouteBackend[];
  routingGroups?: RoutingGroup[];
  usageCache?: VendorUsageCacheResult;
  path?: string;
};

export type ProfilesSaveResult = ProfilesLoadResult;

export type ProfileTestResult = {
  ok?: boolean;
  passed?: boolean;
  summary?: string;
  text?: string;
  detail?: unknown;
  error?: string;
};

export type ClovapiEnvBridge = {
  isDev?: boolean;
  getVersion?(): Promise<string>;
};


export type VendorKind = "api" | "subscription" | "local";

export type ModelTestStatus = "testing" | "pass" | "fail";

export type ModelTestEntry = {
  status: ModelTestStatus;
  summary: string;
  detail: string;
  /** Unix timestamp (ms) when the test finished; used for 3h validity */
  testedAt?: number;
};

export type ActiveSelection = {
  provider_id?: string;
  model_id?: string;
  providerId?: string;
  modelId?: string;
};

export type ModelAdapterId = "manual" | "openai-compatible" | "ollama" | "subscription";

export type ModelAdapterDef = {
  id: ModelAdapterId;
  label: string;
  description: string;
};

export type ProviderDef = {
  id: string;
  vendorName: string;
  kind: VendorKind;
  subscriptionProviderId?: string;
  localProvider?: string;
};

/** OAuth 登录态（运行时从 auth 文件读取，不写入 profiles.json） */
export type SubscriptionItem = {
  id: string;
  label: string;
  installed: boolean;
  loggedIn: boolean;
  active?: boolean;
  summary: string;
};

export type SubscriptionAccount = {
  id: string;
  providerId: string;
  label: string;
  accountName?: string;
  email?: string;
  credentialRef: string;
  nativeCredential?: boolean;
  status?: string;
  plan?: string;
  outboundProxy?: string;
  models?: VendorModel[];
};

export type DiscoveredSource = {
  id: string;
  kind: VendorKind;
  providerId: string;
  name: string;
  sourceTool: string;
  sourcePath?: string;
  accountName?: string;
  email?: string;
  plan?: string;
  credentialRef?: string;
  baseUrl?: string;
  apiStyle?: string;
  apiKeyPreview?: string;
  models?: VendorModel[];
  alreadyAdded: boolean;
  ignored?: boolean;
};

export type DiscoveryScanResult = {
  ok?: boolean;
  sources?: DiscoveredSource[];
  error?: string;
};

export type DiscoveryImportResult = {
  ok?: boolean;
  importedCount?: number;
  warnings?: string[];
  profiles?: Vendor[];
  subscriptionAccounts?: SubscriptionAccount[];
  routeBackends?: RouteBackend[];
  error?: string;
};

export type RouteBackend = {
  id: string;
  sourceType: string;
  sourceId?: string;
  sourceLabel?: string;
  providerId: string;
  modelId: string;
  upstreamModel: string;
  apiStyle: string;
  enabled: boolean;
  priority: number;
  weight: number;
};

export type RoutingStrategy = "priority" | "round_robin" | "manual";

export type RoutingGroupMember = {
  id: string;
  providerId: string;
  modelId: string;
  enabled: boolean;
  weight?: number;
};

export type RoutingGroup = {
  id: string;
  name: string;
  description?: string;
  strategy: RoutingStrategy;
  pick?: string;
  enabled: boolean;
  members: RoutingGroupMember[];
};

export type BackendHealth = {
  key: string;
  state: "healthy" | "cooling";
  lastStatus?: number;
  lastError?: string;
  latencyMs?: number;
  updatedAt?: string;
  cooldownUntil?: string;
};

export type RoutingHealthResult = {
  ok?: boolean;
  backends?: BackendHealth[];
  error?: string;
};

export type AgentStatus = {
  id: string;
  name: string;
  installed: boolean;
  configPath: string;
  connected: boolean;
  groupId?: string;
  currentModelRaw?: string;
  hasBackup: boolean;
};

export type AgentsListResult = {
  ok?: boolean;
  agents?: AgentStatus[];
  error?: string;
};

export type AgentActionResult = {
  ok?: boolean;
  agent?: AgentStatus;
  agents?: AgentStatus[];
  routingGroups?: RoutingGroup[];
  error?: string;
};

export type VendorModel = {
  id: string;
  label: string;
  model: string;
  apiStyle: string;
  /** 自定义 API 供应商下每条模型自带连接 */
  baseUrl?: string;
  apiKey?: string;
};

export type VendorUsageQuery = {
  enabled?: boolean;
  templateType?: string;
  autoIntervalMinutes?: number;
};

export type VendorUsageData = {
  planName?: string;
  extra?: string;
  isValid?: boolean;
  invalidMessage?: string;
  total?: number;
  used?: number;
  remaining?: number;
  unit?: string;
};

export type VendorUsageResult = {
  ok?: boolean;
  vendor?: string;
  templateType?: string;
  text?: string;
  usage?: {
    success?: boolean;
    kind?: string;
    data?: VendorUsageData[];
    tiers?: { name: string; utilization: number; resetsAt?: string }[];
    error?: string;
  };
  error?: string;
};

export type VendorUsageCacheItem = {
  ok?: boolean;
  vendor?: string;
  vendorKind?: VendorKind | string;
  providerId?: string;
  sourceType?: string;
  sourceId?: string;
  cacheKey?: string;
  templateType?: string;
  text?: string;
  usage?: VendorUsageResult["usage"];
  error?: string;
  updatedAt?: string;
};

export type VendorUsageCacheResult = {
  ok?: boolean;
  usages?: VendorUsageCacheItem[];
  updatedAt?: string;
  polling?: boolean;
  error?: string;
};

/** 供应商：远程 API（api）、本地 Ollama（local）、官方订阅（subscription） */
export type Vendor = {
  name: string;
  kind: VendorKind;
  localProvider: string;
  subscriptionProviderId: string;
  modelAdapter: ModelAdapterId;
  apiStyle?: string;
  baseUrl: string;
  apiKey: string;
  usageQuery?: VendorUsageQuery;
  usage?: VendorUsageCacheItem;
  usageSupported?: boolean;
  outboundProxy?: string;
  models: VendorModel[];
};

export type PresetCategory = "official" | "coding-plan" | "aggregator";

export type Preset = {
  id: string;
  name: string;
  category?: PresetCategory;
  baseUrl: string;
  apiStyle: string;
  defaultModel?: string;
  modelAdapter?: ModelAdapterId;
  note?: string;
};

export type SubscriptionVendorRow = SubscriptionItem & {
  vendor: Vendor;
  binding: string;
};

export type ProfileTestPayload = {
  binding?: string;
  provider?: string;
  provider_id?: string;
  model?: string;
  model_id?: string;
  vendors?: Vendor[];
  proxy?: ProxyConfig;
};

export type ListVendorModelsResult = {
  ok?: boolean;
  error?: string;
  adapterId?: ModelAdapterId;
  models?: VendorModel[];
  profiles?: Vendor[];
  subscriptionAccounts?: SubscriptionAccount[];
  source?: string;
  message?: string;
};

export type ModelListItem = {
  vendorName: string;
  vendorKind: VendorKind;
  providerId: string;
  modelId: string;
  unifiedModelId?: string;
  label: string;
  apiStyle: string;
  proxyBaseUrl?: string;
};

export type ModelListResult = {
  ok?: boolean;
  error?: string;
  gatewayUrl?: string;
  models?: ModelListItem[];
};

export type ModelAdaptersResult = {
  ok?: boolean;
  error?: string;
  adapters?: ModelAdapterDef[];
  providers?: ProviderDef[];
  presets?: Preset[];
  fixedProviderIds?: string[];
};
