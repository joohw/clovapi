import { RefreshCw } from 'lucide-react';
import { useApp } from '../context';
import { quotaDisplay } from '../domain';
import type { VendorUsageResult } from '../types';

export function Usage({ value }: { value?: VendorUsageResult }) {
  const { tr } = useApp();
  if (!value) return null;
  const today = new Date().toDateString();
  const labels: Record<string, string> = {
    five_hour: tr('5 小时', '5 hours'),
    weekly_limit: tr('每周', 'Weekly'),
    seven_day: tr('每周', 'Weekly'),
    monthly_limit: tr('每月', 'Monthly'),
  };
  const tiers = value.usage?.tiers;
  const summary = value.text || value.usage?.data?.map(row => `${row.planName || ''} ${row.remaining ?? row.total ?? '—'} ${row.unit || ''}`.trim()).filter(Boolean).join(' · ');
  if (!tiers?.length && !summary) return null;
  return (
    <div className="usage-content">
      {tiers?.map(tier => {
        const { used, state } = quotaDisplay(tier.utilization);
        const name = labels[tier.name] || tier.name;
        const reset = tier.resetsAt ? new Date(tier.resetsAt) : null;
        const percent = Math.min(99.9, Math.round(used * 10) / 10);
        return (
          <div className="usage-tier" key={tier.name} data-state={state}>
            <span>{name}</span>
            <span className="quota-track" role="meter" title={tr(`${Number((100 - used).toFixed(2))}% 剩余`, `${Number((100 - used).toFixed(2))}% left`)} aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}>
              <span style={{ width: `${used}%` }} />
            </span>
            <span className="quota-value">{state === 'exhausted' ? tr('100% 已用完', '100% exhausted') : tr(`${percent}% 已用`, `${percent}% used`)}</span>
            {reset && Number.isFinite(reset.getTime()) && (
              <time dateTime={tier.resetsAt} title={tr('重置时间', 'Resets at') + ' ' + reset.toLocaleString()}>
                <RefreshCw size={11} aria-label={tr('重置时间', 'Resets at')} />
                {reset.toDateString() !== today && `${reset.getMonth() + 1}/${reset.getDate()} `}
                {reset.toTimeString().slice(0, 5)}
              </time>
            )}
          </div>
        );
      })}
      {!tiers?.length && summary && <span>{summary}</span>}
    </div>
  );
}
