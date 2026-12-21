import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { checked, useApp } from '../context';
import type { ProxyLogsResult } from '../types';
import { Button, Confirm, Empty, PageHeading } from '../components/common';

export function Logs() {
  const { api, tr, run, busy } = useApp();
  const [category, setCategory] = useState('all');
  const filters = [
    ['all', tr('全部', 'All')], ['forward', tr('请求转发', 'Requests')],
    ['config', tr('代理变更', 'Proxy changes')], ['system', tr('系统与诊断', 'System & diagnostics')],
  ];
  const [data, setData] = useState<ProxyLogsResult>({});
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    try {
      const result = checked(await api.proxyLogsList({ limit: 100, category }));
      if (request === generation.current) { setData(result); setError(''); }
    } catch (error) { if (request === generation.current) setError(String(error)); }
  }, [api, category]);
  useEffect(() => { void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 5000); return () => { ++generation.current; clearInterval(timer); }; }, [load]);
  const entries = data.entries || [];
  return <>
    <PageHeading title={tr('日志', 'Logs')} description={tr('查看转发摘要、代理变更和系统诊断。', 'Runtime events and diagnostics from your local proxy.')}><Button onClick={() => void load()}><RefreshCw size={15} />{tr('刷新', 'Refresh')}</Button><Button onClick={() => setConfirm(true)}><Trash2 size={15} />{tr('清空日志', 'Clear logs')}</Button></PageHeading>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <section className="panel page-panel">
      <div className="log-filters" role="group" aria-label={tr('日志分类', 'Log category')}>
        {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={category === key}
          onClick={() => { if (key !== category) { ++generation.current; setData({}); setCategory(key); } }}>{label}</button>)}
      </div>
      {entries.length ? <div className="system-log" tabIndex={0} role="region" aria-label={tr('日志列表', 'Log list')}>{entries.map(entry => <div key={entry.id}><time>{new Date(entry.at).toLocaleString()}</time><span className={entry.stream === 'stderr' ? 'failed' : 'muted'}>{entry.stream === 'forward' ? tr('转发', 'Request') : entry.stream === 'config' ? tr('变更', 'Config') : entry.stream}</span><pre>{entry.message}</pre></div>)}</div> : <Empty title={tr('暂无日志', 'No logs')} />}
      <div className="panel-footer"><span>{tr(`最近 ${entries.length} 条日志`, `${entries.length} recent events`)}</span></div>
    </section>
    {confirm && <Confirm title={tr('清空日志？', 'Clear logs?')} description={tr('所有分类的历史日志都将永久删除。', 'This permanently removes logs from all categories.')} busy={busy.has('clear-logs')} onClose={() => setConfirm(false)} onConfirm={() => void run('clear-logs', async () => { checked(await api.proxyLogsClear()); await load(); setConfirm(false); })} />}
  </>;
}
