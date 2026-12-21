import test from 'node:test';
import assert from 'node:assert/strict';
import { trafficCounts, gatewayTestTarget, quotaDisplay, defaultGroupMembers, agentStatusKind, normalizeConfiguration, saveModel, reorderAccounts, removeAccount, parseProxyAddress, proxyAddresses, providerSlug, providerId, upsertVendor, removeVendor, saveRoutingGroup, reorderGroupMember, pickGroupMember, removeRoutingGroup, partitionAgents, sliceProviderModels, effectiveAPIAccounts, upsertAPIAccount, reorderAPIAccounts, removeAPIAccount, matchVendorPreset, customModelOptions, groupCustomModels, editCustomGroup, removeCustomGroup, maskAPIKey } from '../src/domain.ts';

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

test('partitionAgents shows installed, configured or connected agents as rows', () => {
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

  list.unshift({ ...mk('config-only', false), hasConfig: true });
  list.push(mk('active', true, true));
  const partitioned = partitionAgents(list);
  assert.deepEqual(partitioned.rows.map(a => a.id), ['i3', 'active', 'i1', 'i2', 'config-only']);
  list[0].connected = true;
  assert.equal(partitionAgents(list).rows[0].id, 'config-only');
  assert.deepEqual(partitioned.iconsOnly.map(a => a.id), ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8']);
});

test('sliceProviderModels caps visible models at 5 until expanded', () => {
  const mkModels = count => Array.from({ length: count }, (_, idx) => ({
    id: `m-${idx + 1}`,
    label: `Model ${idx + 1}`,
    model: `upstream-${idx + 1}`,
    apiStyle: 'chat',
  }));

  const five = sliceProviderModels(mkModels(5), false);
  assert.equal(five.visibleModels.length, 5);
  assert.equal(five.hasMore, false);
  assert.equal(five.hiddenCount, 0);

  const collapsed = sliceProviderModels(mkModels(18), false);
  assert.equal(collapsed.visibleModels.length, 5);
  assert.equal(collapsed.visibleModels[4].id, 'm-5');
  assert.equal(collapsed.hasMore, true);
  assert.equal(collapsed.hiddenCount, 13);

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



test('custom models share a group only when both effective endpoint and full key match', () => {
  const groups = groupCustomModels({
    baseUrl: 'https://example.com/v1', apiKey: 'same-A-tail',
    models: [
      { id: 'one' },
      { id: 'two', baseUrl: 'https://example.com/v1/', apiKey: 'same-A-tail' },
      { id: 'three', apiKey: 'same-B-tail' },
      { id: 'four', baseUrl: 'https://example.com/v2' },
    ],
  });
  assert.deepEqual(groups.map(group => group.models.map(model => model.id)), [['one', 'two'], ['three'], ['four']]);
});

test('custom group removal preserves other keys and refuses stale selections', () => {
  const vendor = { name: 'Custom API', kind: 'api', baseUrl: 'https://example.com', apiKey: 'a',
    models: [{ id: 'one' }, { id: 'two' }, { id: 'three', apiKey: 'b' }] };
  const config = { profiles: [vendor], routeBackends: vendor.models.map(model => ({ providerId: providerId(vendor), modelId: model.id })) };
  const [group] = groupCustomModels(vendor);
  const next = { baseUrl: 'https://new.example.com', apiKey: 'new' };
  const edited = editCustomGroup(config, group.customAccount, group.models, next);
  assert.deepEqual(edited.profiles[0].models, [{ id: 'one', ...next }, { id: 'two', ...next }, vendor.models[2]]);
  assert.deepEqual(edited.routeBackends, config.routeBackends);
  const draft = [{ id: 'one', label: 'Renamed' }, { id: 'new-model' }];
  const changed = editCustomGroup(config, group.customAccount, group.models, next, draft);
  assert.deepEqual(changed.profiles[0].models, [{ ...draft[0], ...next }, vendor.models[2], { ...draft[1], ...next }]);
  assert.deepEqual(changed.routeBackends.map(route => route.modelId), ['one', 'three']);
  assert.throws(() => editCustomGroup(config, group.customAccount, group.models, next, [{ id: 'THREE' }]), /duplicate/);
  const result = removeCustomGroup(config, group.customAccount, group.models);
  assert.deepEqual(result.profiles[0].models.map(model => model.id), ['three']);
  assert.deepEqual(result.routeBackends.map(route => route.modelId), ['three']);
  assert.throws(() => removeCustomGroup(config, group.customAccount, group.models.slice(1)), /changed/);
});


test('custom account proxy follows key replacement without changing other accounts', () => {
  const vendor = { name: 'Custom API', kind: 'api', baseUrl: 'https://example.com', apiKey: 'a',
    models: [{ id: 'one' }, { id: 'two' }, { id: 'three', apiKey: 'b' }] };
  const [first] = groupCustomModels(vendor);
  const saved = editCustomGroup({ profiles: [vendor], routeBackends: [] }, first.customAccount, first.models,
    { ...first.customAccount, outboundProxy: 'direct' });
  const [group] = groupCustomModels(saved.profiles[0]);
  const replaced = editCustomGroup(saved, group.customAccount, group.models, { baseUrl: vendor.baseUrl, apiKey: 'new' });
  assert.deepEqual(replaced.profiles[0].models.map(m => [m.apiKey, m.outboundProxy]),
    [['new', 'direct'], ['new', 'direct'], ['b', undefined]]);
});

test('custom preview recognizes aliases and allocates IDs across endpoints before saving', () => {
  const draft = [{ id: 'kept', label: 'Manual', model: 'gpt-one', apiStyle: 'responses' }];
  const upstream = ['gpt-one', 'org/two', 'org-two'].map(model => ({ id: model, model, label: model, apiStyle: 'chat' }));
  const options = customModelOptions(upstream, draft, [{ id: 'org-two' }]);
  assert.deepEqual(options.map(item => item.added), [true, false, false]);
  assert.deepEqual(options.slice(1).map(item => item.model.id), ['org-two-2', 'org-two-3']);
  const account = { baseUrl: 'https://example.com/v1', apiKey: 'draft' };
  const config = normalizeConfiguration({});
  const saved = editCustomGroup(config, undefined, [], account, options.slice(1).map(item => item.model));
  assert.equal(config.profiles.length, 0);
  assert.deepEqual(saved.profiles[0].models.map(m => m.model), ['org/two', 'org-two']);
  assert.deepEqual(groupCustomModels(saved.profiles[0])[0].customAccount, account);
});

test('agent status keeps connection and installation independent', () => {
  assert.equal(agentStatusKind({ connected: true, installed: false, hasConfig: true }), 'connected-missing');
  assert.equal(agentStatusKind({ connected: true, installed: true }), 'connected');
  assert.equal(agentStatusKind({ hasConfig: true }), 'config-only');
  assert.equal(agentStatusKind({ installed: true }), 'available');
  assert.equal(agentStatusKind({}), 'missing');
});

test('routing defaults to three models, caps additions at six and clears removed picks', () => {
  const models = Array.from({ length: 7 }, (_, i) => ({ providerId: 'p', modelId: String(i) }));
  const members = defaultGroupMembers(models);
  assert.deepEqual(members.map(m => m.id), ['p/0', 'p/1', 'p/2']);
  assert.equal(defaultGroupMembers(models.slice(0, 1)).length, 1);
  members.push(...defaultGroupMembers(models.slice(3)));
  const group = { id: 'pool', name: 'Pool', strategy: 'manual', enabled: true, members, pick: members[0].id };
  const cfg = saveRoutingGroup(configuration(), group);
  const oversized = { ...group, members: [...members, ...defaultGroupMembers(models.slice(6))] };
  assert.throws(() => saveRoutingGroup(cfg, oversized, 'pool'), /at most 6/);
  const updated = saveRoutingGroup(cfg, { ...group, members: members.slice(1) }, 'pool');
  assert.equal(updated.routingGroups[0].pick, undefined);
});

test('quota colors reflect used percentage including exhausted Codex windows', () => {
  assert.equal(quotaDisplay(0).state, 'normal');
  assert.equal(quotaDisplay(80).state, 'warning');
  assert.equal(quotaDisplay(99.9).state, 'warning');
  assert.deepEqual(quotaDisplay(100), { used: 100, state: 'exhausted' });
  assert.deepEqual(quotaDisplay(110), { used: 100, state: 'exhausted' });
});

test('gateway test targets a real enabled member, honors manual picks and skips virtual groups', () => {
  const virtual = { providerId: 'group', modelId: 'pool' };
  const members = defaultGroupMembers(['a', 'b', 'c'].map(modelId => ({ providerId: 'p', modelId })));
  const models = [virtual, ...members];
  const group = { enabled: true, strategy: 'priority', members: members.slice(1) };
  assert.equal(gatewayTestTarget([group], models), members[1]);
  assert.equal(gatewayTestTarget([{ ...group, strategy: 'manual', pick: 'p/c' }], models), members[2]);
  assert.equal(gatewayTestTarget([{ ...group, enabled: false }], models), members[0]);
  assert.equal(gatewayTestTarget([], [virtual]), undefined);
});

test('traffic directions follow live transport counts without counting agents twice', () => {
  const traffic = trafficCounts({ direct: 1, directInbound: 0, proxied: 2, proxiedInbound: 2, agent: 1, agentInbound: 1 });
  assert.deepEqual(traffic.shared, { in: 2, out: 1 });
  assert.deepEqual(traffic.agent, { in: 1, out: 0 });
  assert.deepEqual(traffic.direct, { in: 0, out: 1 });
  assert.deepEqual(traffic.proxied, { in: 2, out: 0 });
  assert.deepEqual(trafficCounts(null).shared, { in: 0, out: 0 });
});
