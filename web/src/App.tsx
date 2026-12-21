import { useEffect, useState, type MouseEvent } from 'react';
import { Outbound } from './pages/Outbound';
import { GetStarted } from './pages/GetStarted';
import { Compass, Globe, Bot, GitFork, Layers3, Menu, Network, ScrollText, SettingsIcon, X, CircleAlert } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuRadioGroup, DropdownMenuRadioItem } from './components/ui/dropdown-menu';
import { useApp, type Theme, type LocalePreference } from './context';
import { Button, Empty, IconButton, Toast } from './components/common';
import { Providers } from './pages/Providers';
import { Routing } from './pages/Routing';
import { Agents } from './pages/Agents';
import { ProxyPage } from './pages/Proxy';
import { Logs } from './pages/Logs';
import { Settings } from './pages/Settings';
import { pages, resolveRoute, type Page } from './navigation';

export default function App() {
  const { theme, setTheme, localePreference, setLocalePreference, tr, loading, error, refresh, run } = useApp();
  const [page, setPage] = useState(() => resolveRoute(window.location).page);
  const [mobileOpen, setMobileOpen] = useState(false);
  const names: Record<Page, string> = {
    'get-started': tr('快速入门', 'Get Started'),
    providers: tr('供应商', 'Providers'),
    routing: tr('路由', 'Routing'),
    agents: 'Agent',
    gateway: tr('本地网关', 'Gateway'), proxy: tr('出站代理', 'Proxy'),
    logs: tr('日志', 'Logs'),
    settings: tr('设置', 'Settings'),
  };
  const icons = { 'get-started': Compass, providers: Layers3, routing: GitFork, agents: Bot, gateway: Network, proxy: Globe, logs: ScrollText, settings: SettingsIcon };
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
        {pages.filter(item => item !== 'settings').map(item => { const Icon = icons[item]; return <a key={item} href={`/${item}`} onClick={event => followLink(event, item)} className={`nav-item ${page === item ? 'active' : ''}`} aria-current={page === item ? 'page' : undefined} title={names[item]}><Icon size={19} strokeWidth={1.7} /><span className="sidebar-label">{names[item]}</span></a>; })}
      </nav>
      <div className="sidebar-bottom">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="nav-item sidebar-settings-trigger"><SettingsIcon size={18} />{tr('设置&反馈', 'Settings & Feedback')}</button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" sideOffset={8}>
              <DropdownMenuItem onSelect={() => navigate('settings')}>{tr('打开设置页面', 'Open settings page')}</DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>{tr('主题', 'Theme')}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={theme} onValueChange={value => setTheme(value as Theme)}>
                    <DropdownMenuRadioItem value="system">{tr('跟随系统', 'Follow system')}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="light">{tr('浅色', 'Light')}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark">{tr('深色', 'Dark')}</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>{tr('语言', 'Language')}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={localePreference} onValueChange={value => setLocalePreference(value as LocalePreference)}>
                    <DropdownMenuRadioItem value="system">{tr('跟随系统', 'Follow system')}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="zh">简体中文</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="en">English</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuItem asChild>
                <a href="https://github.com/joohw/clovapi/issues/new" target="_blank" rel="noopener noreferrer">
                  {tr('提交反馈（GitHub）', 'Send feedback (GitHub)')}
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
      </div>
    </aside>
    <div className="workspace">
      <header className="mobile-topbar"><IconButton label={tr('打开导航', 'Open navigation')} onClick={() => setMobileOpen(true)}><Menu size={20} /></IconButton></header>
      <main id="main-content" className={`main-content ${page ?? 'not-found'}-page`}>
        {error && <div className="error-banner" role="alert"><CircleAlert size={18} /><span>{error}</span><Button onClick={() => void run('refresh', refresh)}>{tr('重试', 'Retry')}</Button></div>}
        {loading ? <div className="loading-skeleton" aria-label={tr('加载中', 'Loading')}><div /><div /><div /></div> : <>
          {page === 'get-started' && <GetStarted followLink={followLink} />}
          {page === 'providers' && <Providers />}
          {page === 'routing' && <Routing />}
          {page === 'agents' && <Agents />}
          {page === 'gateway' && <ProxyPage />}
          {page === 'proxy' && <Outbound />}
          {page === 'logs' && <Logs />}
          {page === 'settings' && <Settings />}
          {page === null && <Empty title={tr('页面不存在', 'Page not found')} action={<Button onClick={() => navigate('providers')}>{tr('返回供应商', 'Back to providers')}</Button>} />}
        </>}
      </main>
    </div>
    <Toast />
  </div>;
}
