import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import { useApp } from '../context';
import type { BackendHealth, ModelTestEntry } from '../types';

export function ModelStatus({ testState, health: h }: {
  testState?: ModelTestEntry;
  health?: BackendHealth;
}) {
  const { tr } = useApp();
  const coolingSec = h?.state === 'cooling' && h.cooldownUntil
    ? Math.max(0, Math.ceil((Date.parse(h.cooldownUntil) - Date.now()) / 1000))
    : 0;
  const isCooling = h?.state === 'cooling' && coolingSec > 0;
  const testing = testState?.status === 'testing';
  const latestFailure = testState?.status === 'fail' &&
    !(h?.state === 'healthy' && Date.parse(h.updatedAt || '') > (testState.testedAt ?? 0));

  if (testing) {
    return <span className="test-state testing"><LoaderCircle size={12} className="spin" />{tr('测试中', 'Testing')}</span>;
  }
  if (!testState && !isCooling && h?.state !== 'healthy') {
    return <span className="test-state"><span className="tiny-dash" />{tr('未测', 'Untested')}</span>;
  }

  const latencyMs = (h?.state === 'healthy' ? h.latencyMs : undefined)
    ?? (testState?.status === 'pass' ? testState.latencyMs : undefined);
  const details = [
    testState && [
      tr('手动测试', 'Manual test'),
      testState.testedAt && new Date(testState.testedAt).toLocaleString(),
      testState.latencyMs != null && `${testState.latencyMs} ms`,
      testState.detail || testState.summary,
    ].filter(Boolean).join(' · '),
    h && [
      tr('网关', 'Gateway'),
      h.updatedAt && new Date(h.updatedAt).toLocaleString(),
      h.lastStatus && `HTTP ${h.lastStatus}`,
      h.latencyMs && `${h.latencyMs}ms`,
      h.lastError || (h.state === 'healthy' && tr('健康', 'Healthy')),
    ].filter(Boolean).join(' · '),
  ].filter(Boolean).join('\n');

  return (
    <Tooltip.Provider delayDuration={100}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span tabIndex={0} className={isCooling ? 'protocol-tag failed' : `test-state ${latestFailure ? 'fail' : 'pass'}`}>
            {isCooling ? tr(`冷却中 ${coolingSec}s`, `Cooling ${coolingSec}s`) : latestFailure ? (
              <><CircleAlert size={12} />{tr('失败', 'Failed')}</>
            ) : (
              <><Check size={12} />{latencyMs != null ? `${latencyMs} ms` : tr('正常', 'Healthy')}</>
            )}
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="model-status-tooltip" sideOffset={6} collisionPadding={12}>
            <div>{details}</div>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
