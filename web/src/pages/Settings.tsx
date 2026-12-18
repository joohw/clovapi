import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useState } from 'react';
import { checked, useApp, type LocalePreference, type Theme } from '../context';
import { Button, PageHeading } from '../components/common';

export function Settings() {
  const { tr, localePreference, setLocalePreference, theme, setTheme, status, config, info, api, run, busy, refresh } = useApp();
  const savedOutbound = (config.proxy?.outboundProxy ?? status.config?.outboundProxy ?? '').trim();
  const [outboundInput, setOutboundInput] = useState('');
  const [editingOutbound, setEditingOutbound] = useState(false);
  const [outboundDirty, setOutboundDirty] = useState(false);
  const saveOutboundProxy = async (value: string) => {
    const trimmed = value.trim();
    const ok = await run('outbound-proxy', async () => {
      checked(await api.proxyConfigSave({
        enabled: status.config?.enabled ?? true,
        host: status.config?.host ?? '0.0.0.0',
        port: status.config?.port ?? 27483,
        debugLocalOnly: status.config?.debugLocalOnly,
        outboundProxy: trimmed,
      }));
      if (status.running) {
        checked(await api.proxyStop());
        checked(await api.proxyStart(status.config?.port, status.config?.host));
      }
      await refresh();
    }, tr('出站代理已保存', 'Outbound proxy saved'));
    if (ok) { setEditingOutbound(false); setOutboundDirty(false); }
  };
  const outboundMode = savedOutbound === 'direct' ? 'direct' : savedOutbound ? 'custom' : 'auto';
  return <>
    <PageHeading title={tr('设置', 'Settings')} description={tr('管理本地代理与工作空间偏好。', 'Manage your local proxy and workspace preferences.')} />
    <div className="panel page-panel"><div className="settings-content" tabIndex={0} role="region" aria-label={tr('设置内容', 'Settings content')}>
      <section className="settings-panel">
        <div className="setting-row setting-row-compact">
          <div>
            <h2>{tr('出站代理', 'Outbound proxy')}</h2>
            <p>{tr('请求上游模型与 OAuth 时使用的全局出站代理（支持 http / https / socks5，自动绕过回环地址）。供应商与账号可单独覆盖。', 'Global proxy for upstream requests (http / https / socks5; loopback bypassed automatically). Can be overridden per provider or account.')}</p>
          </div>
          <Select
            value={editingOutbound ? 'custom' : outboundMode}
            onValueChange={value => {
              if (value === 'auto') {
                setEditingOutbound(false);
                void saveOutboundProxy('');
              } else if (value === 'direct') {
                setEditingOutbound(false);
                void saveOutboundProxy('direct');
              } else {
                setOutboundInput(savedOutbound && savedOutbound !== 'direct' ? savedOutbound : 'http://127.0.0.1:7890');
                setOutboundDirty(true);
                setEditingOutbound(true);
              }
            }}
          >
            <SelectTrigger className="settings-select" aria-label={tr('选择出站代理模式', 'Select outbound proxy mode')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              <SelectItem value="auto">{tr('自动（系统代理 / 环境变量）', 'Auto (system / env)')}</SelectItem>
              <SelectItem value="direct">{tr('直连（不使用代理）', 'Direct (no proxy)')}</SelectItem>
              <SelectItem value="custom">{tr('自定义代理', 'Custom proxy')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {(editingOutbound || outboundMode === 'custom') && (
          <form
            className="proxy-address-editor"
            onSubmit={event => {
              event.preventDefault();
              void saveOutboundProxy(editingOutbound ? outboundInput : savedOutbound);
            }}
          >
            <label htmlFor="outbound-proxy-url">{tr('代理地址（HTTP / SOCKS5）', 'Proxy URL (HTTP / SOCKS5)')}</label>
            <div className="proxy-address-input">
              <Input
                id="outbound-proxy-url"
                disabled={busy.has('outbound-proxy')}
                value={editingOutbound ? outboundInput : savedOutbound}
                onChange={event => {
                  if (!editingOutbound) setEditingOutbound(true);
                  setOutboundDirty(true);
                  setOutboundInput(event.target.value);
                }}
                placeholder="socks5://127.0.0.1:7891"
              />
              <div className="actions">
                <Button type="submit" variant="primary" busy={busy.has('outbound-proxy')} disabled={!outboundDirty && !editingOutbound}>
                  {tr('保存', 'Save')}
                </Button>
                {editingOutbound && (
                  <Button disabled={busy.has('outbound-proxy')} onClick={() => { setEditingOutbound(false); setOutboundDirty(false); }}>
                    {tr('取消', 'Cancel')}
                  </Button>
                )}
              </div>
            </div>
          </form>
        )}
      </section>
      <section className="settings-panel">
        <div className="setting-row setting-row-compact">
          <div>
            <h2>{tr('界面语言', 'Language')}</h2>
            <p>{tr('选择管理界面的显示语言。', 'Choose the display language for the management UI.')}</p>
          </div>
          <Select value={localePreference} onValueChange={value => setLocalePreference(value as LocalePreference)}>
            <SelectTrigger className="settings-select" aria-label={tr('选择界面语言', 'Select display language')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              <SelectItem value="system">{tr('跟随系统', 'Follow system')}</SelectItem>
              <SelectItem value="zh">简体中文</SelectItem>
              <SelectItem value="en">English</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>
      <section className="settings-panel">
        <div className="setting-row setting-row-compact">
          <div>
            <h2>{tr('外观主题', 'Theme')}</h2>
            <p>{tr('切换浅色、深色或跟随系统外观。', 'Switch between light, dark, or system appearance.')}</p>
          </div>
          <Select value={theme} onValueChange={value => setTheme(value as Theme)}>
            <SelectTrigger className="settings-select" aria-label={tr('选择外观主题', 'Select theme')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              <SelectItem value="system">{tr('跟随系统', 'Follow system')}</SelectItem>
              <SelectItem value="light">{tr('浅色', 'Light')}</SelectItem>
              <SelectItem value="dark">{tr('深色', 'Dark')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>
      <section className="settings-panel">
        <div className="setting-row setting-row-compact"><strong>clovapi</strong><code className="protocol-tag">{info.version}</code></div>
      </section>
    </div></div>
  </>;
}
