import { useEffect, useState, type MouseEvent } from 'react';
import { ArrowUpCircle, Bot, GitFork, Layers3, LoaderCircle, Menu, RefreshCw, Rocket, ScrollText, Settings2, X, CircleAlert } from 'lucide-react';
import { useApp } from './context';
import { Button, Empty, IconButton, Toast } from './components/common';
import type { UpdateStatusResult } from './types';
import { Providers } from './pages/Providers';
import { Routing } from './pages/Routing';
import { Agents } from './pages/Agents';
import { QuickStart } from './pages/QuickStart';
import { Logs } from './pages/Logs';
import { Settings } from './pages/Settings';
import { pages, resolveRoute, type Page } from './navigation';

export default function App() {
  const { api, tr, info, loading, error, refresh, run, notify } = useApp();
  const [page, setPage] = useState(() => resolveRoute(window.location).page);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateStatusResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);

  useEffect(() => {
    let alive = true;
    const syncStatus = async () => {
      try {
        const res = await api.updateStatus(false);
        if (alive && res.ok) setUpdateState(res);
      } catch {}
    };
    void syncStatus();
    const initialFollowup = window.setTimeout(() => void syncStatus(), 6500);
    const interval = window.setInterval(() => void syncStatus(), 15 * 60_000);
    return () => {
      alive = false;
      window.clearTimeout(initialFollowup);
      window.clearInterval(interval);
    };
  }, [api]);

  const checkUpdates = async () => {
    if (checkingUpdate || applyingUpdate) return;
    setCheckingUpdate(true);
    try {
      const res = await api.updateStatus(true);
      setUpdateState(res);
      if (!res.ok) {
        notify(res.error || tr('检查更新失败', 'Update check failed'), true);
      } else if (res.updateAvailable && res.latestVersion) {
        notify(tr(`发现新版本 v${res.latestVersion}`, `New version v${res.latestVersion} available`));
      } else {
        notify(tr('当前已是最新版本', 'Already up to date'));
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const applySelfUpdate = async () => {
    if (applyingUpdate) return;
    setApplyingUpdate(true);
    try {
      const res = await api.updateApply();
      if (!res.ok) {
        notify(res.error || tr('更新失败', 'Update failed'), true);
        setApplyingUpdate(false);
        return;
      }
      if (res.upToDate) {
        notify(tr('当前已是最新版本', 'Already up to date'));
        setApplyingUpdate(false);
        setUpdateState(cur => cur ? { ...cur, updateAvailable: false } : cur);
        return;
      }
      notify(tr('正在安装更新并重启服务…', 'Installing update and restarting service…'));
      const deadline = Date.now() + 60_000;
      await new Promise(resolve => setTimeout(resolve, 1800));
      while (Date.now() < deadline) {
        try {
          const probe = await fetch('/api/admin/info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Clovapi-Admin': '1' },
            body: '{}',
            cache: 'no-store',
          });
          if (probe.ok) {
            const payload = await probe.json();
            if (payload?.ok) {
              window.location.reload();
              return;
            }
          }
        } catch {}
        await new Promise(resolve => setTimeout(resolve, 1200));
      }
      notify(tr('更新已调度，请稍后刷新页面', 'Update scheduled; refresh shortly'));
      setApplyingUpdate(false);
    } catch {
      setApplyingUpdate(false);
    }
  };
  const names: Record<Page, string> = {
    providers: tr('供应商', 'Providers'),
    routing: tr('路由', 'Routing'),
    agents: 'Agent',
    'quick-start': tr('快速使用', 'Quick start'),
    logs: tr('日志', 'Logs'),
    settings: tr('设置', 'Settings'),
  };
  const icons = { providers: Layers3, routing: GitFork, agents: Bot, 'quick-start': Rocket, logs: ScrollText, settings: Settings2 };
  useEffect(() => {
    const update = () => {
      const route = resolveRoute(window.location);
      if (route.canonicalHref) window.history.replaceState(window.history.state, '', route.canonicalHref);
      setPage(route.page);
      setMobileOpen(false);
    };
    update();
    window.addEventListener('popstate', update);
    window.addEventListener('hashchange', update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener('hashchange', update);
    };
  }, []);
  const pageTitle = page ? names[page] : tr('页面不存在', 'Page not found');
  useEffect(() => { document.title = `${pageTitle} · clovapi`; }, [pageTitle]);
  function navigate(nextPage: Page) {
    const href = `/${nextPage}`;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== href) window.history.pushState(null, '', href);
    setPage(nextPage);
    setMobileOpen(false);
  }
  function followLink(event: MouseEvent<HTMLAnchorElement>, nextPage: Page) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (event.currentTarget.target && event.currentTarget.target !== '_self') || event.currentTarget.hasAttribute('download')) return;
    event.preventDefault();
    navigate(nextPage);
  }
  return <div className="app-shell">
    {mobileOpen && <button className="sidebar-overlay" aria-label={tr('关闭导航', 'Close navigation')} onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      <a className="brand" href="/providers" onClick={event => followLink(event, 'providers')} aria-label="clovapi"><span className="brand-full">clovapi</span></a>
      <IconButton className="mobile-close" label={tr('关闭导航', 'Close navigation')} onClick={() => setMobileOpen(false)}><X size={20} /></IconButton>
      <nav aria-label={tr('主导航', 'Main navigation')}>
        {pages.map(item => { const Icon = icons[item]; return <a key={item} href={`/${item}`} onClick={event => followLink(event, item)} className={`nav-item ${page === item ? 'active' : ''}`} aria-current={page === item ? 'page' : undefined} title={names[item]}><Icon size={19} strokeWidth={1.7} /><span className="sidebar-label">{names[item]}</span></a>; })}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-footer">
          <span className="version-label">{info.version}</span>
          <div className="sidebar-update-actions">
            {applyingUpdate ? (
              <span className="sidebar-update-pill busy">
                <LoaderCircle size={12} className="spin" />
                <span>{tr('更新中', 'Updating')}</span>
              </span>
            ) : updateState?.updateAvailable && updateState.latestVersion ? (
              <button
                type="button"
                className="sidebar-update-pill"
                title={tr(`一键更新到 v${updateState.latestVersion}`, `Update to v${updateState.latestVersion}`)}
                onClick={() => void applySelfUpdate()}
              >
                <ArrowUpCircle size={12} />
                <span>v{updateState.latestVersion}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="sidebar-update-check"
              title={tr('检查更新', 'Check for updates')}
              aria-label={tr('检查更新', 'Check for updates')}
              disabled={checkingUpdate || applyingUpdate}
              onClick={() => void checkUpdates()}
            >
              <RefreshCw size={13} className={checkingUpdate ? 'spin' : ''} />
            </button>
          </div>
        </div>
      </div>
    </aside>
    <div className="workspace">
      <header className="mobile-topbar"><IconButton label={tr('打开导航', 'Open navigation')} onClick={() => setMobileOpen(true)}><Menu size={20} /></IconButton></header>
      <main id="main-content" className={`main-content ${page ?? 'not-found'}-page`}>
        {error && <div className="error-banner" role="alert"><CircleAlert size={18} /><span>{error}</span><Button onClick={() => void run('refresh', refresh)}>{tr('重试', 'Retry')}</Button></div>}
        {loading ? <div className="loading-skeleton" aria-label={tr('加载中', 'Loading')}><div /><div /><div /></div> : <>
          {page === 'providers' && <Providers />}
          {page === 'routing' && <Routing />}
          {page === 'agents' && <Agents />}
          {page === 'quick-start' && <QuickStart />}
          {page === 'logs' && <Logs />}
          {page === 'settings' && <Settings />}
          {page === null && <Empty title={tr('页面不存在', 'Page not found')} action={<Button onClick={() => navigate('providers')}>{tr('返回供应商', 'Back to providers')}</Button>} />}
        </>}
      </main>
    </div>
    <Toast />
  </div>;
}
