import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfiguration, saveModel, reorderAccounts, removeAccount, parseProxyAddress, proxyAddresses, providerSlug, providerId, upsertVendor, removeVendor, saveRoutingGroup, reorderGroupMember, pickGroupMember, removeRoutingGroup, partitionAgents, sliceProviderModels, effectiveAPIAccounts, upsertAPIAccount, reorderAPIAccounts, removeAPIAccount, matchVendorPreset, maskAPIKey } from '../src/domain.ts';

const model = { id: 'stable', label: 'Model', model: 'upstream', apiStyle: 'chat', apiKey: 'preserved-key', baseUrl: 'https://example.com/v1' };
function configuration() {
  return normalizeConfiguration({ profiles: [{ name: 'Custom API', kind: 'api', models: [model] }, { name: 'Codex', kind: 'subscription', subscriptionProviderId: 'codex', models: [model] }], subscriptionAccounts: [{ id: 'a', providerId: 'codex', credentialRef: 'subscription/a.json' }, { id: 'b', providerId: 'codex', credentialRef: 'subscription/b.json' }], routeBackends: [{ id: 'a-route', sourceType: 'subscription', providerId: 'codex', sourceId: 'a', priority: 1 }, { id: 'b-route', sourceType: 'subscription', providerId: 'codex', sourceId: 'b', priority: 2 }, { id: 'other', providerId: 'custom', priority: 9 }] });
}
test('editing preserves stable model IDs and unrelated credentials and routes', () => {
  const before = configuration();
  const after = saveModel(before, 'Custom API', { ...model, id: 'changed', label: 'Renamed' }, 'stable');
  assert.equal(after.profiles[0].models[0].id, 'stable');
  assert.equal(after.profiles[0].models[0].label, 'Renamed');
  assert.equal(after.profiles[1], before.profiles[1]);
  assert.equal(after.subscriptionAccounts, before.subscriptionAccounts);
  assert.equal(after.routeBackends, before.routeBackends);
  assert.equal(before.profiles[0].models[0].label, 'Model');
});
test('duplicate IDs and stale edits are rejected', () => {
  assert.throws(() => saveModel(configuration(), 'Custom API', { ...model, id: 'STABLE' }), /exists/);
  assert.throws(() => saveModel(configuration(), 'Custom API', model, 'deleted'), /removed/);
});
test('account ordering changes matching routing priorities only', () => {
  const result = reorderAccounts(configuration(), 'codex', 1, 0);
  assert.deepEqual(result.subscriptionAccounts.map(item => item.id), ['b', 'a']);
  assert.deepEqual(result.routeBackends.map(item => item.priority), [2, 1, 9]);
});
test('last account removal clears its model routes without changing other providers', () => {
  let value = configuration();
  value = removeAccount(value, value.subscriptionAccounts[0]);
  assert.equal(value.profiles[1].models.length, 1);
  value = removeAccount(value, value.subscriptionAccounts[0]);
  assert.equal(value.profiles[1].models.length, 0);
  assert.equal(value.profiles[0].models[0].apiKey, 'preserved-key');
  assert.deepEqual(value.routeBackends.map(item => item.id), ['other']);
});
test('proxy address handles IPv6 and rejects paths and credentials', () => {
  assert.deepEqual(parseProxyAddress('[::1]:27483'), { host: '::1', port: 27483 });
  assert.deepEqual(parseProxyAddress('127.0.0.1:3000'), { host: '127.0.0.1', port: 3000 });
  assert.deepEqual(parseProxyAddress('http://127.0.0.1:80/'), { host: '127.0.0.1', port: 80 });
  for (const address of ['https://example.com:3000', '127.0.0.1:3000/v1', 'user:pass@example.com:3000', '127.0.0.1:99999']) assert.throws(() => parseProxyAddress(address));
});

test('running proxy display retains its live URL and edits its saved listen address', () => {
  assert.deepEqual(proxyAddresses({
    running: true, baseUrl: 'http://127.0.0.1:27483', host: '0.0.0.0', port: 27483,
    config: { host: '0.0.0.0', port: 3000 },
  }), { listenAddress: '0.0.0.0:3000', baseUrl: 'http://127.0.0.1:27483' });
});

test('stopped proxy display uses saved configuration instead of its stale runtime URL', () => {
  assert.deepEqual(proxyAddresses({
    running: false, baseUrl: 'http://127.0.0.1:27483', host: '0.0.0.0', port: 27483,
    config: { host: '0.0.0.0', port: 3000 },
  }), { listenAddress: '0.0.0.0:3000', baseUrl: 'http://127.0.0.1:3000' });
});

test('proxy display brackets IPv6 listen addresses and converts wildcard URLs to loopback', () => {
  for (const host of ['::', '::ffff:0.0.0.0']) {
    assert.deepEqual(proxyAddresses({ config: { host, port: 3000 } }), {
      listenAddress: `[${host}]:3000`, baseUrl: 'http://127.0.0.1:3000',
    });
  }
  assert.deepEqual(proxyAddresses({ config: { host: '2001:db8::5', port: 3000 } }), {
    listenAddress: '[2001:db8::5]:3000', baseUrl: 'http://[2001:db8::5]:3000',
  });
});

test('proxy display falls back to runtime host and port, then core defaults', () => {
  assert.deepEqual(proxyAddresses({ host: '::1', port: 3000 }), {
    listenAddress: '[::1]:3000', baseUrl: 'http://[::1]:3000',
  });
  assert.deepEqual(proxyAddresses({}), {
    listenAddress: '0.0.0.0:27483', baseUrl: 'http://127.0.0.1:27483',
  });
  assert.deepEqual(proxyAddresses({
    running: true, host: '127.0.0.1', port: 27483, config: { host: '0.0.0.0', port: 3000 },
  }), { listenAddress: '0.0.0.0:3000', baseUrl: 'http://127.0.0.1:27483' });
});

test('named API providers derive deterministic slugs and preserve routes on edit/delete', () => {
  assert.equal(providerSlug('Custom API'), 'custom');
  assert.equal(providerSlug('DeepSeek'), 'deepseek');
  assert.equal(providerSlug('OpenRouter'), 'openrouter');
  assert.equal(providerSlug('Volcengine Ark'), 'volcengine-ark');
  assert.equal(providerId({ name: 'DeepSeek', kind: 'api', localProvider: '', subscriptionProviderId: '', modelAdapter: 'openai-compatible', baseUrl: '', apiKey: '', models: [] }), 'deepseek');

  let cfg = configuration();
  cfg = upsertVendor(cfg, {
    name: 'DeepSeek', kind: 'api', localProvider: '', subscriptionProviderId: '',
    modelAdapter: 'openai-compatible', apiStyle: 'chat', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-ds', models: [],
  });
  assert.equal(cfg.profiles.some(p => p.name === 'DeepSeek'), true);
  cfg = upsertVendor(cfg, {
    name: 'DeepSeek Official', kind: 'api', localProvider: '', subscriptionProviderId: '',
    modelAdapter: 'openai-compatible', apiStyle: 'chat', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-ds-2', models: [],
  }, 'DeepSeek');
  assert.equal(cfg.profiles.some(p => p.name === 'DeepSeek'), false);
  assert.equal(cfg.profiles.some(p => p.name === 'DeepSeek Official'), true);
  cfg = removeVendor(cfg, 'DeepSeek Official');
  assert.equal(cfg.profiles.some(p => p.name === 'DeepSeek Official'), false);
});

test('routing group CRUD, member reordering, and manual pick work cleanly', () => {
  let cfg = configuration();
  cfg = saveRoutingGroup(cfg, {
    id: '',
    name: 'Coding Pool',
    strategy: 'priority',
    enabled: true,
    members: [
      { id: 'claude-code/claude-sonnet', providerId: 'claude-code', modelId: 'claude-sonnet', enabled: true },
      { id: 'deepseek/deepseek-chat', providerId: 'deepseek', modelId: 'deepseek-chat', enabled: true },
    ],
  });
  assert.equal(cfg.routingGroups.length, 1);
  assert.equal(cfg.routingGroups[0].id, 'coding-pool');
  cfg = reorderGroupMember(cfg, 'coding-pool', 1, 0);
  assert.equal(cfg.routingGroups[0].members[0].id, 'deepseek/deepseek-chat');
  cfg = pickGroupMember(cfg, 'coding-pool', 'claude-code/claude-sonnet');
  assert.equal(cfg.routingGroups[0].pick, 'claude-code/claude-sonnet');
  cfg = removeRoutingGroup(cfg, 'coding-pool');
  assert.equal(cfg.routingGroups.length, 0);
});

test('partitionAgents places installed agents first and keeps all uninstalled agents uncollapsed', () => {
  const mk = (id, installed, connected = false) => ({
    id,
    name: id,
    installed,
    configPath: '',
    connected,
    hasBackup: false,
  });

  const list = [
    mk('u1', false),
    mk('i1', true),
    mk('u2', false),
    mk('i2', true),
    mk('u3', false),
    mk('i3', false, true),
    mk('u4', false),
    mk('u5', false),
    mk('u6', false),
    mk('u7', false),
    mk('u8', false),
  ];

  const partitioned = partitionAgents(list);
  assert.deepEqual(partitioned.installed.map(a => a.id), ['i1', 'i2', 'i3']);
  assert.deepEqual(partitioned.uninstalled.map(a => a.id), ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8']);
});

test('sliceProviderModels caps visible models at 12 until expanded', () => {
  const mkModels = count => Array.from({ length: count }, (_, idx) => ({
    id: `m-${idx + 1}`,
    label: `Model ${idx + 1}`,
    model: `upstream-${idx + 1}`,
    apiStyle: 'chat',
  }));

  const twelve = sliceProviderModels(mkModels(12), false);
  assert.equal(twelve.visibleModels.length, 12);
  assert.equal(twelve.hasMore, false);
  assert.equal(twelve.hiddenCount, 0);

  const collapsed = sliceProviderModels(mkModels(18), false);
  assert.equal(collapsed.visibleModels.length, 12);
  assert.equal(collapsed.visibleModels[11].id, 'm-12');
  assert.equal(collapsed.hasMore, true);
  assert.equal(collapsed.hiddenCount, 6);

  const expanded = sliceProviderModels(mkModels(18), true);
  assert.equal(expanded.visibleModels.length, 18);
  assert.equal(expanded.hasMore, true);
  assert.equal(expanded.hiddenCount, 0);
});

test('API vendor supports multiple accounts, priority reordering, preset baseUrl matching, and key masking', () => {
  let cfg = normalizeConfiguration({
    profiles: [{
      name: 'deep-seek',
      kind: 'api',
      localProvider: '',
      subscriptionProviderId: '',
      modelAdapter: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-1111222233334444',
      outboundProxy: 'direct',
      models: [{ id: 'deepseek-chat', label: 'DeepSeek Chat', model: 'deepseek-chat', apiStyle: 'chat' }],
    }],
    routeBackends: [
      { id: 'api__acc-1__deep-seek__deepseek-chat', sourceType: 'api', sourceId: 'acc-1', providerId: 'deep-seek', modelId: 'deepseek-chat', upstreamModel: 'deepseek-chat', apiStyle: 'chat', enabled: true, priority: 1, weight: 1 },
      { id: 'api__acc-2__deep-seek__deepseek-chat', sourceType: 'api', sourceId: 'acc-2', providerId: 'deep-seek', modelId: 'deepseek-chat', upstreamModel: 'deepseek-chat', apiStyle: 'chat', enabled: true, priority: 2, weight: 1 },
    ],
  });

  const matched = matchVendorPreset(cfg.profiles[0], [
    { id: 'deepseek', name: 'DeepSeek', category: 'official', baseUrl: 'https://api.deepseek.com/v1', apiStyle: 'chat' },
  ]);
  assert.equal(matched?.category, 'official');
  assert.equal(matched?.id, 'deepseek');
  assert.equal(maskAPIKey('sk-1111222233334444'), 'sk-1…4444');

  assert.equal(effectiveAPIAccounts(cfg.profiles[0]).length, 1);
  cfg = upsertAPIAccount(cfg, 'deep-seek', {
    id: 'acc-2',
    label: 'Backup',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-99998888',
    outboundProxy: 'socks5://127.0.0.1:7891',
  });
  assert.equal(cfg.profiles[0].accounts?.length, 2);

  cfg = reorderAPIAccounts(cfg, 'deep-seek', 1, 0);
  assert.deepEqual(cfg.profiles[0].accounts?.map(a => a.id), ['acc-2', 'acc-1']);
  assert.equal(cfg.profiles[0].apiKey, 'sk-99998888');
  assert.deepEqual(cfg.routeBackends.map(b => b.priority), [2, 1]);

  cfg = removeAPIAccount(cfg, 'deep-seek', 'acc-2');
  assert.deepEqual(cfg.profiles[0].accounts?.map(a => a.id), ['acc-1']);
  assert.equal(cfg.routeBackends.length, 1);
});

