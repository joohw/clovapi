import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoute } from '../src/navigation.ts';

test('bookmarked page paths resolve without a hash', () => {
  for (const page of ['get-started', 'providers', 'routing', 'agents', 'gateway', 'proxy', 'proxy/new', 'logs', 'settings']) {
    assert.deepEqual(resolveRoute(new URL(`http://localhost/${page}?locale=en`)), { page });
  }
});

test('old hash bookmarks and legacy /models path migrate while preserving the query string', () => {
  for (const page of ['get-started', 'providers', 'routing', 'agents', 'gateway', 'proxy', 'proxy/new', 'logs', 'settings']) {
    assert.deepEqual(resolveRoute(new URL(`http://localhost/?locale=en#${page}`)), { page, canonicalHref: `/${page}?locale=en` });
  }
  assert.deepEqual(resolveRoute(new URL('http://localhost/?locale=en#models')), { page: 'providers', canonicalHref: '/providers?locale=en' });
  assert.deepEqual(resolveRoute(new URL('http://localhost/models?locale=en')), { page: 'providers', canonicalHref: '/providers?locale=en' });
  assert.deepEqual(resolveRoute(new URL('http://localhost/models/?locale=en#section')), { page: 'providers', canonicalHref: '/providers?locale=en#section' });
  assert.deepEqual(resolveRoute(new URL('http://localhost/')), { page: 'providers', canonicalHref: '/providers' });
});

test('former call log and system log pages migrate to the merged logs page', () => {
  for (const page of ['call-logs', 'system-logs']) {
    assert.deepEqual(resolveRoute(new URL(`http://localhost/${page}?locale=en`)), { page: 'logs', canonicalHref: '/logs?locale=en' });
    assert.deepEqual(resolveRoute(new URL(`http://localhost/?locale=en#${page}`)), { page: 'logs', canonicalHref: '/logs?locale=en' });
  }
});

test('a real page path takes priority over an unrelated hash', () => {
  assert.deepEqual(resolveRoute(new URL('http://localhost/settings#models')), { page: 'settings' });
});

test('known pages with one trailing slash canonicalize without losing query or hash', () => {
  for (const page of ['get-started', 'providers', 'routing', 'agents', 'gateway', 'proxy', 'proxy/new', 'logs', 'settings']) {
    assert.deepEqual(resolveRoute(new URL(`http://localhost/${page}/?locale=en#section`)), { page, canonicalHref: `/${page}?locale=en#section` });
  }
});

test('unknown paths do not silently display the providers page or follow a hash', () => {
  for (const path of ['/missing', '/models/nested', '/providers/nested', '/api/admin/models', '/missing#providers', '/missing/', '/models//', '//models/']) {
    assert.deepEqual(resolveRoute(new URL(`http://localhost${path}`)), { page: null });
  }
});

test('quick-start bookmarks open Gateway', () => {
  for (const path of ['/quick-start', '/#quick-start']) {
    assert.deepEqual(resolveRoute(new URL(path, 'http://localhost')), { page: 'gateway', canonicalHref: '/gateway' });
  }
});