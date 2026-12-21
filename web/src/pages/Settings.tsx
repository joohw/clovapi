import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { useApp, type LocalePreference, type Theme } from '../context';
import { PageHeading } from '../components/common';

export function Settings() {
  const { tr, localePreference, setLocalePreference, theme, setTheme, info } = useApp();
  return <>
    <PageHeading title={tr('设置', 'Settings')} description={tr('管理工作空间偏好。', 'Manage workspace preferences.')} />
    <div className="panel page-panel"><div className="settings-content" tabIndex={0} role="region" aria-label={tr('设置内容', 'Settings content')}>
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
