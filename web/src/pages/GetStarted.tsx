import { useEffect, useState, type MouseEvent } from 'react';
import type { RouteActivity } from '../types';
import { ChevronRight, GitFork, Globe, Layers3, Network } from 'lucide-react';
import { PageHeading, ProviderIcon } from '../components/common';
import { useApp } from '../context';
import type { Page } from '../navigation';
import { proxyLabel, outboundActive } from './Outbound';
import './GetStarted.css';

const idle = { direct: 0, proxied: 0 };

function useRouteActivity() {
  const { api } = useApp();
  const [counts, setCounts] = useState<RouteActivity | null>(null);
  useEffect(() => {
    let controller: AbortController | undefined;
    let timer: number;
    function watch() {
      controller?.abort();
      window.clearTimeout(timer);
      if (document.hidden) return;
      controller = new AbortController();
      const { signal } = controller;
      async function read(previous: RouteActivity | null) {
        const result = await api.proxyActivity(previous, signal);
        if (signal.aborted) return;
        const next = result.ok ? { direct: result.direct, proxied: result.proxied } : null;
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

function LogoStack({ ids }: { ids: string[] }) {
  return <span className="flow-logos" aria-hidden="true">
    {ids.map(id => <ProviderIcon key={id} id={id} />)}
  </span>;
}

export function GetStarted({ followLink }: { followLink: (event: MouseEvent<HTMLAnchorElement>, page: Page) => void }) {
  const { config, status, gatewayUrl, tr } = useApp();
  const providers = config.profiles.filter(vendor => vendor.models.length);
  const models = providers.reduce((sum, vendor) => sum + vendor.models.length, 0);
  const proxy = config.proxy?.outboundProxy;
  const active = outboundActive(proxy || "", status);
  const activity = useRouteActivity();
  const { direct, proxied } = activity ?? idle;
  const [hover, setHover] = useState<{
    branch: 'shared' | 'direct' | 'proxied'; x: number; y: number; inbound: boolean;
  } | null>(null);
  const links = {
    shared: { label: tr('全部链路', 'All routes'), count: direct + proxied },
    direct: { label: tr('直连', 'Direct'), count: direct },
    proxied: { label: tr('出站代理', 'Proxy'), count: proxied },
  };
  const busy = direct + proxied > 0;
  const path = busy ? (direct && proxied ? 'both' : proxied > 0)
    : status.running === false ? 'offline' : active ?? 'unknown';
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
      value: !proxy ? tr('自动', 'Auto') : /^(direct|none|off)$/i.test(proxy) ? tr('直连', 'Direct') : proxyLabel(config, proxy),
      detail: tr(`全局默认 · 已保存 ${saved} 个代理`, `Global default · ${saved} saved proxies`),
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

  function doubleClickLink(page: Page) {
    return {
      href: `/${page}`,
      title: tr('双击打开', 'Double-click to open'),
      onClick(event: MouseEvent<HTMLAnchorElement>) {
        // Keyboard and assistive activation have no pointer click count.
        if (event.detail === 0 || event.detail === 2) followLink(event, page);
        else event.preventDefault();
      },
    };
  }

  const [upstream, outbound, gateway, routing] = nodes;

  return <>
    <PageHeading title={tr('快速入门', 'Get Started')} description={tr('上方是入站响应，下方是出站请求。直连和代理是两种可选路径。', 'Responses travel above and requests below. Direct and proxied paths are alternatives.')} />
    <section className="panel start-map" aria-label={tr('入站与出站拓扑', 'Inbound and outbound topology')}>
      <div className="start-network" data-outbound={path}>
        <svg viewBox="0 0 960 360" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="2">
            <g id="flow-shared">
              <path d="M147 140 H200 Q210 140 210 130 V106 Q210 96 220 96 H250" />
              <path d="M490 96 H533" />
              <path d="M767 96 H785 Q795 96 795 106 V130 Q795 140 805 140 H813" />
              <path d="M813 220 H805 Q795 220 795 230 V254 Q795 264 785 264 H767" />
              <path d="M533 264 H490" />
              <path d="M250 264 H220 Q210 264 210 254 V230 Q210 220 200 220 H147" />
            </g>
            <g id="flow-proxied" className="proxy-branch">
              <path d="M250 96 V130 Q250 140 260 140 H293" />
              <path d="M447 140 H480 Q490 140 490 130 V96" />
              <path d="M490 264 V230 Q490 220 480 220 H447" />
              <path d="M293 220 H260 Q250 220 250 230 V264" />
            </g>
            <g className="direct-branch" id="flow-direct">
              <path d="M250 96 V62 Q250 52 260 52 H480 Q490 52 490 62 V96" />
              <path d="M490 264 V298 Q490 308 480 308 H260 Q250 308 250 298 V264" />
            </g>
          </g>
          {busy && <g className="flow-traffic" fill="none">
            <use href="#flow-shared" />
            {direct > 0 && <use href="#flow-direct" />}
            {proxied > 0 && <use href="#flow-proxied" />}
          </g>}
          {hover && <use className="flow-highlight" href={`#flow-${hover.branch}`} fill="none" />}
          {[ [250,96], [490,96], [250,264], [490,264] ].map(([x,y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="currentColor" />)}
          <g fill="var(--card)" stroke="currentColor" strokeWidth="2" pointerEvents="none">
            {[[140, 140, 1], [140, 220, 1], [540, 96, -1], [540, 264, -1],
              [300, 140, -1], [300, 220, -1], [440, 140, 1], [440, 220, 1],
              [760, 96, 1], [760, 264, 1], [820, 140, -1], [820, 220, -1]].map(([x, y, side]) =>
              <path className={x === 300 || x === 440 ? "proxy-branch" : undefined} key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${side} 1)`}
                d="M0 -7 A7 7 0 0 1 0 7" />
            )}
          </g>
          <g fill="none" stroke="transparent" strokeWidth="16" pointerEvents="stroke">
            {(['shared', 'direct', 'proxied'] as const).map(branch =>
              <use key={branch} href={`#flow-${branch}`} onPointerLeave={() => setHover(null)}
                onPointerMove={event => {
                  const box = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
                  const y = event.clientY - box.top;
                  setHover({ branch, x: event.clientX - box.left, y, inbound: y < box.height / 2 });
                }} />
            )}
          </g>
        </svg>
        {hover && <div role="tooltip" className="flow-request-tip"
          style={{ left: hover.x, top: hover.y }}>
          <span>{links[hover.branch].label} · {hover.inbound ? tr('入站响应', 'Inbound') : tr('出站请求', 'Outbound')}</span>
          <strong>{activity ? tr(`${links[hover.branch].count} 个请求处理中`, `${links[hover.branch].count} in flight`) : tr('计数暂不可用', 'Count unavailable')}</strong>
        </div>}
        <strong className="flow-in">{tr('入站响应', 'Inbound')}</strong>
        <strong className="flow-out">{tr('出站请求', 'Outbound')}</strong>
        <a className="flow-node flow-provider" {...doubleClickLink(upstream.page)}>
          <LogoStack ids={['openai', 'claude', 'gemini']} />
          <strong>{upstream.label}</strong><span className="muted">{upstream.detail}</span>
        </a>
        <a className="flow-node flow-proxy" {...doubleClickLink(outbound.page)}>
          <Globe /><strong>{outbound.label}</strong>
        </a>
        <div className="flow-node flow-gateway">
          <span>{tr('响应协议适配', 'Response translation')}</span>
          <a {...doubleClickLink(gateway.page)}>
            <strong className="flow-brand">clovapi</strong><span className="muted">{gateway.value}</span>
          </a>
          <a {...doubleClickLink(routing.page)}>
            <GitFork size={16} />{routing.label}
          </a>
        </div>
        <a className="flow-node flow-agent" {...doubleClickLink('agents')}>
          <LogoStack ids={['claude-code', 'codex', 'opencode']} />
          <strong>Agent</strong><span className="muted">{tr('本机', 'Local')}</span>
        </a>
      </div>
    </section>
    <h2 className="start-heading">{tr('当前配置状态', 'Current configuration')}</h2>
    <div className="panel">
      {nodes.map(({ page, Icon, label, value, detail }) => (
        <a className="start-row" key={page} {...doubleClickLink(page)}>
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
