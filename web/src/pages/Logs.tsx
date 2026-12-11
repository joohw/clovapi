import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { checked, useApp } from '../context';
import type { ProxyLogsResult } from '../types';
import { Button, Confirm, Empty, PageHeading } from '../components/common';

export function Logs() {
  const { api, tr, run, busy } = useApp();
  const [data, setData] = useState<ProxyLogsResult>({});
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    try {
      const result = checked(await api.proxyLogsList({ limit: 50 }));
      if (request === generation.current) { setData(result); setError(''); }
    } catch (error) { if (request === generation.current) setError(String(error)); }
  }, [api]);
  useEffect(() => { void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 10000); return () => { ++generation.current; clearInterval(timer); }; }, [load]);
  const entries = data.entries || [];
  return <>
    <PageHeading title={tr('日志', 'Logs')} description={tr('查看本地代理的运行记录与诊断信息。', 'Runtime events and diagnostics from your local proxy.')}><Button onClick={() => void load()}><RefreshCw size={15} />{tr('刷新', 'Refresh')}</Button><Button onClick={() => setConfirm(true)}><Trash2 size={15} />{tr('清空日志', 'Clear logs')}</Button></PageHeading>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <section className="panel page-panel">
      {entries.length ? <div className="system-log" tabIndex={0} role="region" aria-label={tr('日志列表', 'Log list')}>{entries.map(entry => <div key={entry.id}><time>{new Date(entry.at).toLocaleString()}</time><span className={entry.stream === 'stderr' ? 'failed' : 'muted'}>{entry.stream}</span><pre>{entry.message}</pre></div>)}</div> : <Empty title={tr('暂无日志', 'No logs')} />}
      <div className="panel-footer"><span>{tr(`最近 ${entries.length} 条日志`, `${entries.length} recent events`)}</span></div>
    </section>
    {confirm && <Confirm title={tr('清空日志？', 'Clear logs?')} description={tr('所有历史日志将被永久删除。', 'All stored logs will be permanently deleted.')} busy={busy.has('clear-logs')} onClose={() => setConfirm(false)} onConfirm={() => void run('clear-logs', async () => { checked(await api.proxyLogsClear()); await load(); setConfirm(false); })} />}
  </>;
}
