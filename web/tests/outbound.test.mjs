import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfiguration, proxyUsage, upsertAPIAccount } from '../src/domain.ts';

test('proxy counts reflect endpoints, overrides and inheritance without counting models', () => {
  const config = normalizeConfiguration({
    proxy: {outboundProxy:'global'},
    profiles: [{kind:'api', name:'A', baseUrl:'https://EXAMPLE.org/v1/', outboundProxy:'one', models:[{},{}], accounts:[
      {id:'a',apiKey:'1'}, {id:'b',baseUrl:'https://example.org/v1',outboundProxy:'one'},
      {id:'c',baseUrl:'https://example.org/v2'}, {id:'d',outboundProxy:'direct'},
    ]}],
    subscriptionAccounts:[{id:'s',providerId:'codex'}],
  });
  const groups = proxyUsage(config);
  assert.equal(groups.get('one').get('https://example.org/v1').length, 2);
  assert.equal(groups.get('one').get('https://example.org/v2').length, 1);
  assert.equal(groups.get('global').get('codex').length,1);
  assert.equal(groups.has('direct'),false);
  const next = upsertAPIAccount(config, 'A', {id:'a',apiKey:'1',outboundProxy:'two'}, 'a');
  assert.equal(next.profiles[0].outboundProxy,'one');
  assert.equal(proxyUsage(next).get('one').get('https://example.org/v1').length,1);
});

test('system slot counts inherited accounts only while available and selected', () => {
  const config = normalizeConfiguration({
    profiles: [{kind:'api', name:'A', baseUrl:'https://example.org/v1', accounts:[
      {id:'a',apiKey:'1'}, {id:'b',outboundProxy:'direct'}, {id:'c',outboundProxy:'other'},
    ]}],
    subscriptionAccounts:[{id:'s',providerId:'codex'}],
  });
  const system = '127.0.0.1:7897';
  const groups = proxyUsage(config, system);
  assert.equal(groups.get('').get('https://example.org/v1').length, 1);
  assert.equal(groups.get('').get('codex').length, 1);
  assert.equal(groups.get('other').size, 1);
  assert.equal(groups.has('direct'), false);
  assert.equal(proxyUsage(config, '').has(''), false);
  config.proxy = {outboundProxy:'saved'};
  assert.equal(proxyUsage(config, system).has(''), false);
  assert.equal(proxyUsage(config, system).get('saved').size, 2);
});
