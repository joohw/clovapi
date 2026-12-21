import { useState, type FormEvent } from 'react';
import { countries } from 'country-flag-icons';
import { createPortal } from 'react-dom';
import './Outbound.css';
import { Globe, PlugZap, Plus, Trash2 } from 'lucide-react';
import { Button, Dialog, IconButton, PageHeading } from '../components/common';
import { ProxyIcon } from '../components/ProxyIcon';
import { ModelStatus } from '../components/ModelStatus';
import type { ModelTestEntry } from '../types';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { checked, useApp } from '../context';
import { defaultProxyAddress, endpointKey, proxyUsage, type Configuration } from '../domain';

export function outboundEnabled(config: Configuration) {
  const value = config.proxy?.outboundProxy || '';
  return !config.proxy?.outboundDisabled && !/^(direct|none|off)$/i.test(value);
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

function useOutboundChange() {
  const { tr, config, api, busy, run, notify, saveOutbound } = useApp();
  const enabled = outboundEnabled(config);
  const pending = busy.has('outbound');
  function save(outboundDisabled: boolean, selection?: string) {
    if (pending) return;
    void run('outbound', async () => {
      const activity = await api.proxyActivity(null, AbortSignal.timeout(1200));
      const count = activity.ok ? activity.direct + activity.proxied : 0;
      if (count && !window.confirm(tr(
        `当前有 ${count} 个请求正在处理（直连 ${activity.direct}，代理 ${activity.proxied}）。切换可能影响正在进行的连接。现在切换吗？`,
        `${count} requests in progress (${activity.direct} direct, ${activity.proxied} proxied). Switching may affect active connections. Switch now?`,
      ))) return;
      await saveOutbound(outboundDisabled, selection);
      if (selection !== undefined) {
        const name = selection ? proxyLabel(config, selection) : tr('系统代理', 'System proxy');
        notify(tr(`默认代理已设为「${name}」`, `Default proxy set to ${name}`));
        return;
      }
      const message = outboundDisabled
        ? tr('出站代理已关闭，新请求将直连', 'Outbound proxy off. New requests go directly.')
        : tr('出站代理已开启', 'Outbound proxy on');
      notify(count ? tr(`${message}。切换时有 ${count} 个请求正在处理。`, `${message} · ${count} requests were in progress.`) : message);
    });
  }
  return { enabled, pending, save };
}

export function OutboundSwitch() {
  const { tr } = useApp();
  const { enabled, pending, save } = useOutboundChange();
  return <button type="button" role="switch" aria-checked={enabled}
    aria-label={tr('出站代理', 'Outbound proxy')}
    className={`switch-toggle ${enabled ? 'on' : ''}`} disabled={pending}
    onClick={() => save(enabled)}>
    <span className="switch-thumb" />
  </button>;
}

export function useProxyOptions(value: string, onChange: (address: string) => void, endpoint?: string) {
  const { config, tr } = useApp();
  const [adding, setAdding] = useState(false);
  const usage = endpoint ? proxyUsage(config) : null;
  const options = [
    { address: '', label: tr('默认（跟随供应商或默认代理）', 'Default (provider or default proxy)') },
    { address: 'direct', label: tr('直连', 'Direct') },
    ...Object.entries(config.savedProxies ?? {}).map(([address, name]) => {
      if (!usage || !endpoint) return { address, label: name };
      const count = usage.get(address)?.get(endpointKey(endpoint))?.length ?? 0;
      return { address, label: name + ' · ' + tr('同端点 ' + count + ' 个账号', count + ' on this endpoint') };
    }),
  ];
  // Keep proxy credentials out of the rendered option values.
  const current = /^(direct|none|off)$/i.test(value) ? 'direct' : value;
  const index = options.findIndex(option => option.address === current);
  const items = options.map(({ label }, i) => ({ label, key: String(i), disabled: false }));
  if (index < 0) items.push({ key: '-1', label: tr('当前代理（未保存）', 'Current proxy (unsaved)'), disabled: true });
  const selected = String(index);
  const select = (key: string) => {
    if (key !== selected) onChange(options[Number(key)].address);
  };
  return {
    items, selected, select,
    openAddProxy: () => setAdding(true),
    dialog: adding && <AddProxyDialog onClose={() => setAdding(false)} />,
  };
}

export function ProxyPicker({ value, onChange, endpoint }: {
  value: string; onChange: (value: string) => void; endpoint: string;
}) {
  const { tr } = useApp();
  const { items, selected, select, openAddProxy, dialog } = useProxyOptions(value, onChange, endpoint);
  return <div className="proxy-picker">
    <Select value={selected} onValueChange={select}>
      <SelectTrigger className="field-select" aria-label={tr('选择出站代理', 'Choose outbound proxy')}><SelectValue /></SelectTrigger>
      <SelectContent>
        {items.map(({ key, label, disabled }) => <SelectItem key={key} value={key} disabled={disabled}>{label}</SelectItem>)}
      </SelectContent>
    </Select>
    <button type="button" onClick={openAddProxy}>{tr('添加代理', 'Add proxy')}</button>
    {dialog}
  </div>;
}

export function AddProxyDialog({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  const { tr, api, busy, run, refresh, notify } = useApp();
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const regionNames = new Intl.DisplayNames([tr('zh', 'en')], { type: 'region' });
  // Intl.DisplayNames accepts region codes, but the flag set includes subdivisions.
  const subdivisions: Record<string, string> = {
    'BQ-BO': tr('博奈尔', 'Bonaire'), 'BQ-SA': tr('萨巴', 'Saba'),
    'BQ-SE': tr('圣尤斯特歇斯', 'Sint Eustatius'), 'ES-CT': tr('加泰罗尼亚', 'Catalonia'),
    'GB-ENG': tr('英格兰', 'England'), 'GB-NIR': tr('北爱尔兰', 'Northern Ireland'),
    'GB-SCT': tr('苏格兰', 'Scotland'), 'GB-WLS': tr('威尔士', 'Wales'),
  };
  const [url, setUrl] = useState('');
  const pending = busy.has('outbound');
  const close = () => { if (!pending) onClose(); };
  async function add(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const ok = await run('outbound', async () => {
      const result = checked(await api.updateOutbound({ name: region ? `[${region}] ${name.trim()}` : name.trim(), url: url.trim() }));
      await refresh();
      notify(result.passed ? tr('已保存代理并更新出口信息', 'Proxy saved and exit details updated')
        : result.tested ? tr('代理已保存，出口检测失败，可稍后重试', 'Proxy saved. Exit check failed. Try again later.')
        : tr('代理已保存，未检测出口', 'Proxy saved without an exit check.'));
    });
    if (ok) {
      onSaved?.();
      onClose();
    }
  }
  // Keep the proxy form outside the account editor form.
  return createPortal(
    <Dialog onClose={close} title={tr('添加代理', 'Add proxy')} description={tr('保存后将通过该代理访问 Cloudflare，检测出口 IP、地区和延迟。出站代理关闭时跳过检测。', 'Saving checks the exit IP, region and latency via Cloudflare unless outbound proxying is off.')}>
      <form className="outbound-form" onSubmit={add}>
        <label className="field">{tr('名称', 'Name')}<Input required autoFocus maxLength={region ? 77 - region.length : 80} value={name} onChange={e => setName(e.target.value)} placeholder={tr('例如 东京 01', 'Tokyo 01')} /></label>
        <label className="field">{tr('名称地区标签（可选）', 'Region (optional)')}
          <select value={region} onChange={event => setRegion(event.target.value)}>
            <option value="">{tr('不添加标签', 'No label')}</option>
            {countries.map(code => <option key={code} value={code}>{code} · {/^[A-Z]{2}$/.test(code) ? regionNames.of(code) : subdivisions[code] ?? code}</option>)}
          </select>
          {region && <small>{tr('保存名称', 'Saved name')} [{region}] {name.trim()}</small>}
        </label>
        <label className="field">{tr('代理地址', 'Proxy URL')}<Input required type="password" autoComplete="new-password" value={url} onChange={e => setUrl(e.target.value)} placeholder="socks5://127.0.0.1:7890" />
          <small>{tr('支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H。请包含端口，可使用 用户名:密码@主机:端口。', 'Use HTTP, HTTPS, SOCKS5 or SOCKS5H with a port. Credentials are optional.')}</small>
          {url && <small>{safeAddress(url)}</small>}
        </label>
        <div className="dialog-actions"><Button disabled={pending} onClick={close}>{tr('取消', 'Cancel')}</Button><Button variant="primary" type="submit" busy={pending} disabled={!name.trim() || !url.trim()}>{tr('保存代理', 'Save proxy')}</Button></div>
      </form>
    </Dialog>, document.body
  );
}

function OutboundSettings() {
  const { config, tr } = useApp();
  return <div className="outbound-global">
    <div>
      <h2>{tr('出站代理', 'Outbound proxy')}</h2>
      <p aria-live="polite">{outboundEnabled(config)
        ? tr('未单独设置的供应商和账号使用默认代理。', 'Providers and accounts without an override use the default proxy.')
        : tr('所有请求直连。供应商和账号的代理配置已保留，开启后生效。', 'All requests go directly. Provider and account proxy settings are saved for when you turn this back on.')}</p>
    </div>
    <OutboundSwitch />
  </div>;
}

function ProxyAccounts({ accounts }: { accounts: string[] }) {
  const { tr } = useApp();
  const [expanded, setExpanded] = useState(false);
  if (!accounts.length) return null;
  const visible = expanded ? accounts : accounts.slice(0, 3);
  return <>
    <ul className="outbound-accounts" aria-label={tr('关联账号', 'Linked accounts')}>
      {visible.map((account, index) => <li key={index}>{account}</li>)}
    </ul>
    {accounts.length > 3 && <button type="button" className="outbound-expand"
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? tr('收起', 'Show less') : tr(`展开其余 ${accounts.length - 3} 个账号`, `Show ${accounts.length - 3} more accounts`)}
    </button>}
  </>;
}

export function Outbound() {
  const { tr, config, api, refresh, status, run, busy } = useApp();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const { enabled, pending, save } = useOutboundChange();
  const selected = defaultProxyAddress(config);
  const system = tr('系统代理', 'System proxy');
  const systemAddress = status.systemProxy || (status.systemProxy === undefined
    ? tr('状态未知', 'Unknown')
    : tr('未检测到，使用环境变量或直连', 'Not detected. Using environment settings or direct.'));
  const entries = Object.entries(config.savedProxies ?? {}).filter(([addr]) => addr !== selected);
  if (selected) entries.unshift(['', system]);
  const usage = proxyUsage(config, status.systemProxy);
  const accountsFor = (address: string) => Array.from(usage.get(address)?.values() ?? []).flat();
  const selectedAccounts = accountsFor(selected);
  const selectedTotal = selectedAccounts.length;
  const describe = (address: string) => address ? safeAddress(address) : systemAddress;
  const regions = new Intl.DisplayNames([tr('zh', 'en')], { type: 'region' });
  function currentCheck(address: string) {
    const check = config.proxyChecks?.[address];
    return address || check?.systemAddress === status.systemProxy ? check : undefined;
  }
  function exitDetails(address: string) {
    const check = currentCheck(address);
    if (!check?.ip || !check.country || !check.lastSuccess) return null;
    const previous = check.lastSuccess !== check.testedAt;
    const country = /^[A-Z]{2}$/.test(check.country) ? regions.of(check.country) : check.country;
    return <div className="outbound-exit" title={new Date(check.lastSuccess).toLocaleString()}>
      {previous && <span>{tr('上次成功', 'Last success')}</span>}
      <span>{tr('出口 IP', 'Exit IP')} <bdi>{check.ip}</bdi></span>
      <span>{country}</span>
      <span>{check.latencyMs} ms</span>
    </div>;
  }
  function testControl(address: string) {
    const key = 'proxy-test:' + address;
    const check = currentCheck(address);
    const result: ModelTestEntry | undefined = busy.has(key)
      ? { status: 'testing', summary: '', detail: '' }
      : check && Date.now() - check.testedAt < 3 * 60 * 60 * 1000
        ? { status: check.lastSuccess === check.testedAt ? 'pass' : 'fail', testedAt: check.testedAt, detail: check.detail, summary: '' }
        : undefined;
    const unavailable = !address && !status.systemProxy;
    const label = !enabled ? tr('请先开启出站代理', 'Enable outbound proxy first')
      : unavailable ? tr('未检测到系统代理', 'No system proxy detected')
      : tr('测试连接', 'Test connection') + ' · ' + (address ? proxyLabel(config, address) : system);
    return <div className="outbound-test">
      <ModelStatus testState={result} />
      <IconButton label={label} disabled={pending || !enabled || unavailable || result?.status === 'testing'}
        onClick={() => void run(key, async () => {
          checked(await api.testOutbound(address));
          await refresh();
        })}>
        <PlugZap size={15} />
      </IconButton>
    </div>;
  }
  const choose = (address: string) => {
    if (!pending && address !== selected) {
      save(!enabled, address);
      setQuery('');
    }
  };
  const filtered = entries.filter(([addr, label]) =>
    [label, describe(addr), ...accountsFor(addr), ...Array.from(usage.get(addr)?.keys() ?? [])].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageHeading title={tr('出站代理', 'Proxy')} description={tr('管理默认代理，查看每个代理关联的账号。', 'Manage the default proxy and view linked accounts.')}>
      <Button variant="primary" disabled={pending} onClick={() => setAdding(true)}><Plus size={15}/>{tr('添加代理', 'Add proxy')}</Button>
    </PageHeading>
    {adding && <AddProxyDialog onClose={() => setAdding(false)} onSaved={() => setQuery('')} />}
    <div className="panel page-panel"><div className="outbound-list">
      <OutboundSettings />
      <section className="outbound-slot" aria-label={tr('默认代理', 'Default proxy')}>
        <h2 className="outbound-slot-heading">{tr('默认代理', 'Default proxy')}</h2>
        <div className="outbound-title">
          <ProxyIcon address={selected} className="outbound-flag" />
          <strong>{selected ? proxyLabel(config, selected) : system}</strong>
          <span className="muted">{describe(selected)}</span>
          <span className="outbound-total">{tr(selectedTotal + ' 个账号', selectedTotal + ' accounts')}</span>
          {!enabled && <span className="muted">{tr('出站代理已关闭', 'Outbound proxy off')}</span>}
          {testControl(selected)}
        </div>
        {exitDetails(selected)}
        <ProxyAccounts key={selected} accounts={selectedAccounts} />
      </section>
      <div className="outbound-toolbar"><strong>{tr('代理列表', 'Saved proxies')} <span>{entries.length}</span></strong>
        {entries.length > 0 && <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('搜索名称、地址或账号', 'Search name, address or account')} />}
      </div>
      {!filtered.length && <div className="outbound-empty">
        <Globe size={24} strokeWidth={1.5}/>
        <strong>{entries.length ? tr('没有匹配的代理', 'No matching proxies') : tr('暂无其他代理', 'No other proxies')}</strong>
        <p>{entries.length ? tr('试试其他名称、地址或账号。', 'Try another name, address or account.') : tr('添加代理后，可在这里查看关联账号。', 'Add a proxy to see linked accounts.')}</p>
      </div>}
      {filtered.map(([address, label]) => {
        const accounts = accountsFor(address);
        const total = accounts.length;
        const used = total > 0 || config.profiles.some(v => v.outboundProxy === address);
        return <div className="outbound-row" key={address}>
          <div className="outbound-title"><ProxyIcon address={address} className="outbound-flag" /><strong>{label}</strong>
            <span className="muted">{describe(address)}</span>
            <span className="outbound-total">{tr(total + ' 个账号', total + ' accounts')}</span>
            {testControl(address)}
            <Button disabled={pending} onClick={() => choose(address)}>{tr('设为默认', 'Set as default')}</Button>
            {address && <IconButton disabled={used || pending} label={used ? tr('请先解除关联', 'Unbind before deleting') : tr('删除代理', 'Delete proxy')} onClick={() => {
              if (!window.confirm(tr('删除代理 ', 'Delete proxy ') + label + '?')) return;
              void run('outbound', async () => { checked(await api.updateOutbound({url: address, remove:true})); await refresh(); });
            }}><Trash2 size={15}/></IconButton>}
          </div>
          {exitDetails(address)}
          <ProxyAccounts accounts={accounts} />
        </div>;
      })}
    </div></div>
  </>;
}
