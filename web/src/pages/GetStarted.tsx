import { useEffect, useState, type MouseEvent } from 'react';
import { trafficCounts } from '../domain';
import type { RouteActivity } from '../types';
import { Check, CircleAlert, ChevronRight, GitFork, Globe, Layers3, LoaderCircle, Network, PlugZap, Plus } from 'lucide-react';
import { Agents } from './Agents';
import { ProviderEditor } from './Providers';
import { IconButton, Dialog, PageHeading, ProviderIcon } from '../components/common';
import { gatewayTestTarget, matchVendorPreset, providerId, proxyUsage } from '../domain';
import { useApp } from '../context';
import type { Page } from '../navigation';
import { AddProxyDialog, OutboundSwitch, outboundEnabled } from './Outbound';
import { ProxyIcon } from '../components/ProxyIcon';
import './GetStarted.css';

const branches = ['shared', 'agent', 'direct', 'proxied'] as const;

function useRouteActivity() {
  const { api } = useApp();
  const [counts, setCounts] = useState<RouteActivity | null>(null);
  useEffect(() => {
    let controller: AbortController | undefined;
    let timer: number;
    function watch() {
      controller?.abort();
      window.clearTimeout(timer);
      if (document.hidden) { setCounts(null); return; }
      controller = new AbortController();
      const { signal } = controller;
      async function read(previous: RouteActivity | null) {
        const result = await api.proxyActivity(previous, signal);
        if (signal.aborted) return;
        const next = result.ok ? { direct: result.direct, directInbound: result.directInbound, proxied: result.proxied, proxiedInbound: result.proxiedInbound, agent: result.agent ?? 0, agentInbound: result.agentInbound } : null;
        setCounts(next);
        // The gateway waits for a change. Back off if the listener is stopped.
        timer = window.setTimeout(() => read(next), next ? 16 : 2000);
      }
      void read(null);
    }
    watch();
    document.addEventListener('visibilitychange', watch);
    return () => {
      controller?.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', watch);
    };
  }, [api]);
  return counts;
}

function TrafficLine({ id, active }: { id: string; active: boolean }) {
  const href = `#flow-${id}`;
  return <g data-active={active}>
    <use href={href} />
    <use href={href} className="flow-pulse" />
  </g>;
}

function GatewayControls() {
  const { api, busy, config, models, run, status, tr } = useApp();
  const testing = busy.has('gateway-test');
  const pending = busy.has('proxy') || testing;
  const target = gatewayTestTarget(config.routingGroups, models);
  const modelId = target && `${target.providerId}/${target.modelId}`;
  const label = !target ? tr('请先添加模型', 'Add a model first')
    : tr(`发送真实测试请求至 ${modelId}`, `Send a live test request to ${modelId}`);
  const [outcome, setOutcome] = useState<{ passed: boolean; detail: string } | null>(null);
  useEffect(() => setOutcome(null), [modelId, status.running, status.port]);
  useEffect(() => {
    if (testing || !outcome?.passed) return;
    const timer = window.setTimeout(() => setOutcome(null), 1500);
    return () => window.clearTimeout(timer);
  }, [testing, outcome]);
  const test = () => run('gateway-test', async () => {
    if (!target) return;
    setOutcome(null);
    const started = performance.now();
    try {
      const result = await api.profilesTest({
        provider: target.providerId, model: target.modelId, single: true, proxy: { port: status.port },
      });
      const passed = Boolean(result.ok && result.passed);
      const detail = passed
        ? `${tr('测试通过', 'Test passed')} · ${Math.round(performance.now() - started)} ms`
        : result.error || result.text || result.summary || tr('测试失败', 'Test failed');
      setOutcome({ passed, detail });
    } catch (error) {
      setOutcome({ passed: false, detail: error instanceof Error ? error.message : String(error) });
    }
  });
  return (
    <div className="start-controls" role="group" aria-label={tr('出站代理与网关测试', 'Outbound proxy and gateway test')}>
      <label>
        {tr('出站代理', 'Outbound proxy')}
        <OutboundSwitch />
      </label>
      <IconButton label={outcome ? `${label}\n${outcome.detail}` : label} disabled={pending || !status.running || !target} onClick={() => void test()}>
        {testing ? <LoaderCircle size={15} className="spin" />
          : !outcome ? <PlugZap size={15} />
          : outcome.passed ? <Check size={15} className="test-state pass" />
          : <CircleAlert size={15} className="test-state fail" />}
      </IconButton>
    </div>
  );
}

function LogoStack({ ids, placeholders, label, onAdd }: { ids: string[]; placeholders: string[]; label: string; onAdd: () => void }) {
  const icons = ids.length ? [...new Set(ids)] : placeholders;
  return <span className="flow-logos">
    {icons.slice(0, 3).map(id => <ProviderIcon key={id} id={id} grayscale={!ids.length} />)}
    <button type="button" className="flow-add" title={label} aria-label={label} onClick={onAdd}>
      <Plus size={16} />
    </button>
  </span>;
}

export function GetStarted({ followLink }: { followLink: (event: MouseEvent<HTMLAnchorElement>, page: Page) => void }) {
  const { config, status, gatewayUrl, tr, presets, notify, api } = useApp();
  const [dialog, setDialog] = useState<'provider' | 'agent' | 'proxy' | null>(null);
  const closeDialog = () => setDialog(null);
  const [agentIcons, setAgentIcons] = useState<string[]>([]);
  const configuringAgents = dialog === 'agent';
  useEffect(() => {
    if (configuringAgents) return;
    let current = true;
    void api.agentsList().then(result => {
      if (current && result.ok) {
        setAgentIcons((result.agents ?? []).filter(agent => agent.connected).map(agent => agent.id));
      }
    });
    return () => { current = false; };
  }, [api, configuringAgents]);

  const providerIcons = config.profiles.map(vendor => matchVendorPreset(vendor, presets)?.id || providerId(vendor));
  const providers = config.profiles.filter(vendor => vendor.models.length);
  const models = providers.reduce((sum, vendor) => sum + vendor.models.length, 0);
  const proxyEnabled = outboundEnabled(config);
  const bindings = proxyUsage(config, status.systemProxy);
  const boundCount = [...bindings.values()].reduce((sum, endpoints) =>
    sum + [...endpoints.values()].reduce((n, accounts) => n + accounts.length, 0), 0);
  const proxy = bindings.size === 1 ? [...bindings.keys()][0] : undefined;
  const activity = useRouteActivity();
  const [hover, setHover] = useState<{
    branch: typeof branches[number]; x: number; y: number; inbound: boolean;
  } | null>(null);
  const counts = trafficCounts(activity);
  const directionCount = hover && activity ? counts[hover.branch][hover.inbound ? 'in' : 'out'] : undefined;
  const proxyVisible = proxyEnabled || (activity?.proxied ?? 0) > 0;
  const saved = Object.keys(config.savedProxies ?? {}).length;
  const groups = config.routingGroups;
  const enabled = groups.filter(group => group.enabled);
  const strategies = {
    priority: tr('优先级', 'Priority'),
    round_robin: tr('轮询', 'Round-robin'),
    manual: tr('手动锁定', 'Manual lock'),
  };
  const nodes = [
    {
      page: 'providers', Icon: Layers3, label: tr('供应商', 'Providers'),
      value: tr(`${providers.length} 家已配置模型`, `${providers.length} with models`),
      detail: models ? tr(`共 ${models} 个模型`, `${models} models`) : tr('添加供应商并配置模型', 'Add a provider and configure models'),
    },
    {
      page: 'proxy', Icon: Globe, label: tr('出站代理', 'Outbound proxy'),
      value: proxyEnabled ? tr('已开启', 'On') : tr('已关闭 · 直连', 'Off · Direct'),
      detail: tr(`已保存 ${saved} 个代理`, `${saved} saved proxies`),
    },
    {
      page: 'gateway', Icon: Network, label: tr('本地网关', 'Local gateway'),
      value: status.error ? tr('状态未知', 'Unknown') : status.running ? tr('运行中', 'Running') : tr('已停止', 'Stopped'),
      detail: gatewayUrl,
    },
    {
      page: 'routing', Icon: GitFork, label: tr('路由策略', 'Routing policy'),
      value: groups.length ? tr(`已启用 ${enabled.length} / ${groups.length} 组`, `${enabled.length} / ${groups.length} groups enabled`) : tr('未配置路由组', 'No groups'),
      detail: enabled.length ? [...new Set(enabled.map(group => strategies[group.strategy]))].join(' · ') : tr('可选，使用路由组分配模型请求', 'Optionally distribute requests across models'),
    },
  ] as const;

  const [upstream, outbound, gateway, routing] = nodes;

  return <>
    <PageHeading title={tr('快速入门', 'Get Started')} description={tr('上方是请求，下方是响应。直连和代理是两种可选路径。', 'Requests travel above and responses below. Direct and proxied paths are alternatives.')} />
    <section className="panel start-map" aria-label={tr('请求与响应拓扑', 'Request and response topology')}>
      <GatewayControls />
      <div className="start-scroll">
      <div className="start-network" data-outbound={proxyVisible}>
        <svg viewBox="0 0 960 360" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="2">
            <g id="flow-shared">
              <path id="flow-shared-in" d="M147 220 H172 M464 264 H489" />
              <path id="flow-shared-out" d="M489 96 H464 M172 140 H147" />
            </g>
            <g id="flow-agent">
              <path id="flow-agent-in" d="M723 264 C772 264 764 220 813 220" />
              <path id="flow-agent-out" d="M813 140 C764 140 772 96 723 96" />
            </g>
            <g id="flow-proxied" className="proxy-branch">
              <path id="flow-proxied-in" d="M172 220 H241 M395 220 C433 220 426 264 464 264" />
              <path id="flow-proxied-out" d="M464 96 C426 96 433 140 395 140 M241 140 H172" />
            </g>
            <g id="flow-direct">
              <path id="flow-direct-in" d="M172 220 C224 220 208 278 260 278 H376 C428 278 412 264 464 264" />
              <path id="flow-direct-out" d="M464 96 C412 96 428 82 376 82 H260 C208 82 224 140 172 140" />
            </g>
          </g>
          <g className="flow-traffic" fill="none">
            {branches.map(branch => (
              <g key={branch}>
                <TrafficLine id={`${branch}-in`} active={counts[branch].in > 0} />
                <TrafficLine id={`${branch}-out`} active={counts[branch].out > 0} />
              </g>
            ))}
          </g>
          {hover && (proxyVisible || hover.branch !== 'proxied') && (
            <use className="flow-highlight" href={`#flow-${hover.branch}-${hover.inbound ? 'in' : 'out'}`} fill="none" />
          )}
          {[ [172,140], [464,96], [172,220], [464,264] ].map(([x,y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="currentColor" />)}
          <g fill="var(--card)" stroke="currentColor" strokeWidth="2" pointerEvents="none">
            {[[140, 140, 1], [140, 220, 1], [496, 96, -1], [496, 264, -1],
              [248, 140, -1], [248, 220, -1], [388, 140, 1], [388, 220, 1],
              [716, 96, 1], [716, 264, 1], [820, 140, -1], [820, 220, -1]].map(([x, y, side]) =>
              <path className={x === 248 || x === 388 ? "proxy-branch" : undefined} key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${side} 1)`}
                d="M0 -7 A7 7 0 0 1 0 7" />
            )}
          </g>
          <g fill="none" stroke="transparent" strokeWidth="16" pointerEvents="stroke">
            {branches.map(branch =>
              <use key={branch} href={`#flow-${branch}`} onPointerLeave={() => setHover(null)}
                onPointerMove={event => {
                  const box = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
                  const y = event.clientY - box.top;
                  setHover({ branch, x: event.clientX - box.left, y, inbound: y >= box.height / 2 });
                }} />
            )}
          </g>
        </svg>
        {hover && <div role="tooltip" className="flow-request-tip" data-branch={hover.branch} data-inbound={hover.inbound}
          style={{ left: hover.x, top: hover.y }}>
          {hover.branch === 'direct' ? <>
            <span>{tr('直连', 'Direct')}</span>
            <span>{status.directProviders == null ? tr('供应商数暂不可用', 'Provider count unavailable')
              : tr(`直连供应商 ${status.directProviders} 家`, `Direct providers: ${status.directProviders}`)}</span>
          </> : hover.branch === 'proxied' ? <>
            <span>{proxyVisible ? tr('出站代理', 'Outbound proxy') : tr('出站代理已关闭', 'Outbound proxy off')}</span>
            <span>{tr(`已保存代理 ${saved} 个`, `Saved proxies: ${saved}`)}</span>
            <span>{tr(`已绑定账号 ${boundCount} 个`, `Bound accounts: ${boundCount}`)}</span>
          </> : <span>{hover.branch === 'agent' ? 'Agent' : tr('全部链路', 'All routes')}</span>}
          <strong>{directionCount == null ? tr('请求数暂不可用', 'Count unavailable')
            : hover.inbound ? tr(`${directionCount} 个响应`, `${directionCount} responses`)
            : tr(`${directionCount} 个请求`, `${directionCount} requests`)}</strong>
        </div>}
        <strong className="flow-request">{tr('请求', 'Request')}</strong>
        <strong className="flow-response">{tr('响应', 'Response')}</strong>
        <div className="flow-node flow-agent">
          <LogoStack ids={agentIcons} placeholders={['claude-code', 'codex', 'opencode']} label={tr('配置 Agent', 'Configure agents')} onAdd={() => setDialog('agent')} />
          <div className="flow-node-label">
            <strong>Agent</strong><span className="muted">{tr('本机', 'Local')}</span>
          </div>
        </div>
        <div className="flow-node flow-gateway">
          <div>
            <GitFork size={16} />{routing.label}
          </div>
          <div className="flow-gateway-status">
            <strong className="flow-brand">clovapi</strong><span className="muted">{gateway.value}</span>
          </div>
          <span>{tr('响应协议适配', 'Response translation')}</span>
        </div>
        <div className="flow-node flow-proxy">
          <div className="flow-logos">
            <span className="provider-icon flow-region">
              <ProxyIcon address={proxyEnabled ? proxy : undefined} className="flow-flag" size={20} />
            </span>
            <button className="flow-add" type="button" aria-label={tr('添加代理', 'Add proxy')}
              title={tr('添加代理', 'Add proxy')} onClick={() => setDialog('proxy')}>
              <Plus size={16} />
            </button>
          </div>
          <strong>{outbound.label}</strong>
          <span className="muted" title={outbound.value}>{outbound.value}</span>
        </div>
        <div className="flow-node flow-provider">
          <LogoStack ids={providerIcons} placeholders={['openai', 'claude', 'gemini']} label={tr('添加供应商', 'Add provider')} onAdd={() => setDialog('provider')} />
          <div className="flow-node-label">
            <strong>{upstream.label}</strong><span className="muted">{upstream.detail}</span>
          </div>
        </div>
      </div>
      </div>
    </section>
    {dialog === 'proxy' && <AddProxyDialog onClose={closeDialog} />}
    {dialog === 'provider' && <ProviderEditor presets={presets} onNotify={notify} onClose={closeDialog} />}
    {dialog === 'agent' && (
      <Dialog wide title={tr('配置 Agent', 'Configure agents')} onClose={closeDialog}
        description={tr('开启后将 Agent 接入所选路由组，关闭后恢复原配置。', 'Enable an agent to connect it to a routing group. Disable it to restore its original configuration.')}>
        <div className="agents-page"><Agents embedded /></div>
      </Dialog>
    )}
    <h2 className="start-heading">{tr('当前配置状态', 'Current configuration')}</h2>
    <div className="panel">
      {nodes.map(({ page, Icon, label, value, detail }) => (
        <a className="start-row" key={page} href={`/${page}`} onClick={event => followLink(event, page)}>
          <Icon size={18} className="muted" />
          <strong>{label}</strong>
          <span>{value}</span>
          <span className="muted">{detail}</span>
          <ChevronRight className="muted" size={16} />
        </a>
      ))}
    </div>
  </>;
}
