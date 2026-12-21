import { useEffect, useState, type FormEvent } from 'react';
import './Outbound.css';
import { Check, Globe, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton, PageHeading } from '../components/common';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { checked, useApp } from '../context';
import { endpointKey, proxyUsage, type Configuration } from '../domain';

export function outboundActive(value: string, status: import('../types').ProxyStatusResult) {
  if (status.error) return undefined;
  if (status.running === false || /^(direct|none|off)$/i.test(value)) return false;
  if ((status.config?.outboundProxy || '') === value && status.outboundActive !== undefined) return status.outboundActive;
  return value ? true : undefined;
}

export function OutboundStatus({ active }: { active?: boolean }) {
  const { tr } = useApp();
  return <span className="outbound-status" data-active={active} title={active === undefined ? tr('网关未返回出站路径，无法确认是否经过代理。', 'The gateway did not report the outbound route.') : tr('默认 HTTPS 路径，单独配置的账号可能不同。', 'Default HTTPS route. Account overrides may differ.')}>
    {active === undefined ? tr('路径未知', 'Route unknown') : active ? tr('已激活', 'Active') : tr('未激活', 'Inactive')}
  </span>;
}

export function proxyLabel(config: Configuration, address: string) {
  return config.savedProxies?.[address] || (/^(direct|none|off)$/i.test(address) ? 'Direct' : 'Proxy');
}

function safeAddress(address: string) {
  try {
    const u = new URL(address.includes('://') ? address : 'http://' + address);
    return u.protocol + '//' + u.host;
  } catch { return '—'; }
}

export function ProxyPicker({ value, onChange, endpoint, disabled }: {
  value: string; onChange: (value: string) => void; endpoint?: string; disabled?: boolean;
}) {
  const { config, tr, refresh } = useApp();
  useEffect(() => {
    const reload = () => { void refresh().catch(() => {}); };
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [refresh]);
  const entries = Object.entries(config.savedProxies ?? {});
  const usage = proxyUsage(config);
  const selected = !value ? 'inherit' : /^(direct|none|off)$/i.test(value) ? 'direct' : String(entries.findIndex(([url]) => url === value));
  if (endpoint === undefined) {
    const options = [['', tr('自动', 'Auto')], ['direct', tr('直连', 'Direct')]];
    return <div className="outbound-modes" role="group" aria-label={tr('全局出站代理', 'Global outbound proxy')}>
      <div className="outbound-segments" data-mode={selected === 'direct' || selected === 'inherit' ? selected : 'saved'}>
        {options.map(([address, name]) => (
          <button type="button" key={address} disabled={disabled}
            aria-pressed={selected === (address || 'inherit')} onClick={() => onChange(address)}>
            {name}
          </button>
        ))}
      </div>
      {entries.map(([address, name]) => {
        const active = value === address;
        return <button type="button" key={address} disabled={disabled} aria-pressed={active}
          onClick={() => onChange(address)}>{active && <Check size={14} />}<span>{name}</span></button>;
      })}
    </div>;
  }
  return <div className="proxy-picker">
    <Select disabled={disabled} value={selected} onValueChange={key => {
      if (key === 'inherit' || key === 'direct') onChange(key === 'inherit' ? '' : 'direct');
      else if (entries[Number(key)]) onChange(entries[Number(key)][0]);
    }}>
      <SelectTrigger className="field-select" aria-label={tr('选择出站代理', 'Choose outbound proxy')}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="inherit">{endpoint === undefined ? tr('自动（系统 / 环境变量）', 'Auto (system / env)') : tr('继承默认设置', 'Inherit default')}</SelectItem>
        <SelectItem value="direct">{tr('直连', 'Direct')}</SelectItem>
        {entries.map(([addr, name], i) => {
          const count = usage.get(addr)?.get(endpointKey(endpoint || ''))?.length ?? 0;
          return <SelectItem key={addr} value={String(i)}>{name}{endpoint && ' · ' + tr('同端点 ' + count + ' 个账号', count + ' on this endpoint')}</SelectItem>;
        })}
      </SelectContent>
    </Select>
    {endpoint !== undefined && <a href="/proxy/new" target="_blank" rel="noreferrer">{tr('添加代理', 'Add proxy')} ↗</a>}
  </div>;
}

export function Outbound({ adding, navigate }: { adding: boolean; navigate: (page: 'proxy' | 'proxy/new') => void }) {
  const { tr, config, status, api, refresh, busy, run } = useApp();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [query, setQuery] = useState('');
  const entries = Object.entries(config.savedProxies ?? {});
  const usage = proxyUsage(config);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const global = config.proxy?.outboundProxy || '';
  const pending = busy.has('outbound');
  async function add(event: FormEvent) {
    event.preventDefault();
    const ok = await run('outbound', async () => {
      checked(await api.updateOutbound({ name: name.trim(), url: url.trim() }));
      await refresh();
    }, tr('已添加代理', 'Proxy added'));
    if (ok) { setName(''); setUrl(''); setQuery(''); navigate('proxy'); }
  }
  function modeName(value: string) {
    if (!value) return tr('自动', 'Auto');
    if (/^(direct|none|off)$/i.test(value)) return tr('直连', 'Direct');
    return proxyLabel(config, value);
  }
  function changeGlobal(outboundProxy: string) {
    if (pending || outboundProxy === global) return;
    setSwitchingTo(outboundProxy);
    void run('outbound', async () => {
      try {
        checked(await api.proxyConfigSave({ ...status.config, ...config.proxy, outboundProxy }));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(tr(`切换失败，已恢复「${modeName(global)}」显示。${reason}`, `Switch failed. Showing ${modeName(global)} again. ${reason}`));
      }
      try {
        await refresh();
      } catch {
        throw new Error(tr('代理设置已保存，刷新失败，请重新加载页面。', 'Proxy saved. Reload the page to refresh the status.'));
      }
    }, tr(`全局出站代理已切换为「${modeName(outboundProxy)}」`, `Global outbound proxy switched to ${modeName(outboundProxy)}`)).finally(() => setSwitchingTo(null));
  }
  if (adding) return <>
    <PageHeading title={tr('添加代理', 'Add proxy')} description={tr('保存后可在全局、供应商或账号中选择。当前连接保持不变。', 'Save for later use across providers and accounts. Current connections stay unchanged.')} />
    <form className="panel outbound-form" onSubmit={add}>
      <label className="field">{tr('名称', 'Name')}<Input required autoFocus maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder={tr('例如 东京 01', 'Tokyo 01')} /></label>
      <label className="field">{tr('代理地址', 'Proxy URL')}<Input required type="password" autoComplete="new-password" value={url} onChange={e => setUrl(e.target.value)} placeholder="socks5://127.0.0.1:7890" />
        <small>{tr('支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H。请包含端口，可使用 用户名:密码@主机:端口。', 'Use HTTP, HTTPS, SOCKS5 or SOCKS5H with a port. Credentials are optional.')}</small>
        {url && <small>{safeAddress(url)}</small>}
      </label>
      <div className="dialog-actions"><Button disabled={pending} onClick={() => navigate('proxy')}>{tr('取消', 'Cancel')}</Button><Button variant="primary" type="submit" busy={pending} disabled={!name.trim() || !url.trim()}>{tr('保存代理', 'Save proxy')}</Button></div>
    </form>
  </>;
  const filtered = entries.filter(([addr, label]) =>
    [label, safeAddress(addr), ...Array.from(usage.get(addr)?.keys() ?? [])].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageHeading title={tr('出站代理', 'Proxy')} description={tr('管理出站代理，按端点查看使用它的账号。', 'Manage outbound proxies and inspect account usage by endpoint.')}>
      <Button variant="primary" onClick={() => navigate('proxy/new')}><Plus size={15}/>{tr('添加代理', 'Add proxy')}</Button>
    </PageHeading>
    <div className="panel page-panel"><div className="outbound-list">
      <div className="outbound-global">
        <div><h2>{tr('全局出站代理', 'Global outbound proxy')} <OutboundStatus active={outboundActive(global, status)} /></h2><p aria-live="polite">
          {switchingTo !== null
            ? tr(`正在切换至「${modeName(switchingTo)}」…`, `Switching to ${modeName(switchingTo)}…`)
            : !global ? tr('自动模式跟随系统代理或环境变量。', 'Auto follows the system proxy or environment variables.')
            : /^(direct|none|off)$/i.test(global) ? tr('直连模式不使用系统代理或环境变量。', 'Direct bypasses system and environment proxies.')
            : tr(`当前使用「${modeName(global)}」。`, `Using ${modeName(global)}.`)}
          {' '}{tr('单独设置的供应商和账号不受影响。', 'Provider and account overrides still apply.')}
        </p></div>
        <ProxyPicker value={switchingTo ?? global} disabled={pending} onChange={changeGlobal}/>
      </div>
      <div className="outbound-toolbar"><strong>{tr('代理列表', 'Saved proxies')} <span>{entries.length}</span></strong>
        {entries.length > 0 && <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('搜索名称、地址或端点', 'Search name, address or endpoint')} />}
      </div>
      {!filtered.length && <div className="outbound-empty">
        <Globe size={24} strokeWidth={1.5}/>
        <strong>{entries.length ? tr('没有匹配的代理', 'No matching proxies') : tr('暂无代理', 'No saved proxies')}</strong>
        <p>{entries.length ? tr('试试其他名称、地址或端点。', 'Try another name, address or endpoint.') : tr('添加代理后，可在这里查看各端点使用的账号数量。', 'Add a proxy to see account counts by endpoint.')}</p>
      </div>}
      {filtered.map(([address, label]) => {
        const groups = Array.from(usage.get(address) ?? []);
        const total = groups.reduce((sum, [, users]) => sum + users.length, 0);
        const used = total > 0 || global === address || config.profiles.some(v => v.outboundProxy === address);
        return <div className="outbound-row" key={address}>
          <div className="outbound-title"><Globe size={16}/><strong>{label}</strong>{global === address && <span className="protocol-tag">{tr('全局', 'Global')}</span>}
            <span className="muted">{safeAddress(address)}</span>
            <span className="outbound-total">{tr(total + ' 个账号', total + ' accounts')}</span>
            <IconButton disabled={used || pending} label={used ? tr('请先解除关联', 'Unbind before deleting') : tr('删除代理', 'Delete proxy')} onClick={() => {
              if (!window.confirm(tr('删除代理 ', 'Delete proxy ') + label + '?')) return;
              void run('outbound', async () => { checked(await api.updateOutbound({url: address, remove:true})); await refresh(); });
            }}><Trash2 size={15}/></IconButton>
          </div>
          {groups.map(([endpoint, accounts]) => <details key={endpoint}>
            <summary>{endpoint} · {tr(accounts.length + ' 个账号', accounts.length + ' accounts')}</summary>
            {accounts.map((account, i) => <p key={i}>{account}</p>)}
          </details>)}
        </div>;
      })}
    </div></div>
  </>;
}
