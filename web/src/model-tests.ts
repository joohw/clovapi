import { useState } from 'react';
import { checked, useApp } from './context';
import type { ModelTestEntry, ProfileTestResult } from './types';

export function useModelTests() {
  const { api, status } = useApp();
  const { tests, probe } = useConnectionTests('clovapi-browser-model-tests');
  const test = (provider: string, model: string) => probe(`${provider}/${model}`,
    () => api.profilesTest({ provider, model, proxy: { port: status.port } }));
  return { tests, test };
}

export function useConnectionTests(storageKey: string) {
  const { run, tr } = useApp();
  const [tests, setTests] = useState<Record<string, ModelTestEntry>>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) || '{}') as Record<string, ModelTestEntry>;
      return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry.status !== 'testing' && Date.now() - (entry.testedAt || 0) < 3 * 60 * 60 * 1000));
    } catch { return {}; }
  });
  const probe = (key: string, request: () => Promise<ProfileTestResult>) => run(`test:${key}`, async () => {
    setTests(current => ({ ...current, [key]: { status: 'testing', summary: '', detail: '' } }));
    let entry: ModelTestEntry;
    try {
      const started = performance.now();
      const result = checked(await request());
      entry = {
        status: result.passed ? 'pass' : 'fail',
        latencyMs: Math.round(performance.now() - started),
        summary: result.summary || result.error || tr('测试完成', 'Test complete'),
        detail: result.error || result.text || '',
        testedAt: Date.now(),
      };
    } catch (error) {
      entry = { status: 'fail', summary: error instanceof Error ? error.message : String(error), detail: '', testedAt: Date.now() };
    }
    setTests(current => {
      const next = { ...current, [key]: entry };
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
      return next;
    });
  });
  return { tests, probe };
}
