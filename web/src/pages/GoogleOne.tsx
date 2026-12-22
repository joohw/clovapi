import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, PlugZap, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Confirm, CopyButton, Dialog, IconButton, ProviderIcon } from '../components/common';
import { ProviderModelList } from '../components/ProviderModelList';
import { ModelStatus } from '../components/ModelStatus';
import type { useModelTests } from '../model-tests';
import { Usage } from '../components/Usage';
import { checked, useApp } from '../context';
import type { GoogleOneStatus } from '../types';

export function useGoogleOne(open: boolean, query: string) {
  const { api, config, refreshModels, notify } = useApp();
  const added = Boolean(config.googleOne);
  const active = added || open;
  const [status, setStatus] = useState<GoogleOneStatus>();
  const [checking, setChecking] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const signedIn = status?.state === 'signed-in';

  useEffect(() => {
    if (!active) {
      setStatus(undefined);
      setChecking(true);
      setWaiting(false);
      return;
    }
    const controller = new AbortController();
    setChecking(true);
    void api.googleOneStatus(added, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setStatus(result.ok ? result.status : undefined);
      if (result.status?.state === 'signed-in') setWaiting(false);
      setChecking(false);
      if (added && result.ok) void refreshModels().catch(error => notify(error.message, true));
    });
    return () => controller.abort();
  }, [api, active, added, revision, refreshModels, notify]);

  // The official CLI owns the browser callback and account picker. Re-check
  // when returning from sign-in or installation, without polling a subprocess.
  useEffect(() => {
    if (!open || signedIn) return;
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [open, signedIn, refresh]);

  const models = status?.models ?? [];
  const matches = `gemini 个人订阅 google one antigravity cli agy ${status?.email || ''}`.includes(query);
  const shownModels = matches ? models : models.filter(m => `agy/${m.id} ${m.label}`.toLowerCase().includes(query));
  return {
    added, status, checking, waiting, setWaiting, refresh, signedIn, shownModels,
    visible: added && (matches || shownModels.length > 0),
    modelCount: added ? models.length : 0,
  };
}

export function GoogleOne({ open, setOpen, connection, tests, test }: ReturnType<typeof useModelTests> & {
  open: boolean;
  setOpen: (open: boolean) => void;
  connection: ReturnType<typeof useGoogleOne>;
}) {
  const { api, busy, mutate, run, tr } = useApp();
  const { added, status, checking, waiting, setWaiting, refresh, signedIn, visible, shownModels, modelCount } = connection;
  const [removing, setRemoving] = useState(false);
  const title = tr('Gemini 个人订阅', 'Gemini personal plan');

  const save = (enabled: boolean) => run('google-one:save', async () => {
    await mutate(current => ({ ...current, googleOne: enabled }));
    setOpen(false);
    setRemoving(false);
  });
  const login = () => run('google-one:login', async () => {
    checked(await api.googleOneLogin());
    setWaiting(true);
  });
  const summary = checking ? added ? tr('正在读取模型和额度…', 'Loading models and quota…') : tr('正在检查登录状态…', 'Checking sign-in…')
    : signedIn ? [status?.email, modelCount ? tr(`${modelCount} 个模型`, `${modelCount} models`) : tr('已登录', 'Signed in')].join(' · ')
    : status?.state === 'missing' ? tr('未安装 Antigravity CLI（agy）', 'Antigravity CLI (agy) is not installed')
    : status?.state === 'other' ? tr('请在 Antigravity CLI 中切换到 Google 个人账号', 'Switch to your personal Google account in Antigravity CLI')
    : status?.state === 'signed-out' ? waiting ? tr('完成终端和浏览器中的登录后，刷新登录状态。', 'Finish signing in through the terminal and browser, then refresh.')
      : tr('尚未登录 Google 账号', 'Not signed in to Google')
    : tr('无法检查登录状态，请在终端运行 agy login --status。', 'Could not check sign-in. Run agy login --status in a terminal.');
  const refreshButton = <IconButton label={tr('刷新登录状态、模型和额度', 'Refresh sign-in, models and quota')} disabled={checking} onClick={refresh}>
    <RefreshCw size={14} className={checking ? 'spin' : ''} />
  </IconButton>;

  return <>
    {visible && <section className="panel provider-panel">
      <div className="provider-heading">
        <div className="provider-identity">
          <ProviderIcon id="gemini" />
          <div>
            <h2>{title}<span className="type-tag">Google One</span></h2>
            <p aria-live="polite">{summary} · {tr('本机网关 · 文本任务', 'Local gateway · Text tasks')}</p>
            {signedIn && <Usage value={{ usage: { tiers: status?.tiers } }} />}
            {signedIn && !checking && !status?.tiers?.length && <p>{tr('暂时无法读取额度，请在终端检查 agy usage。', 'Quota unavailable. Check agy usage in a terminal.')}</p>}
          </div>
        </div>
        <div className="actions">
          {!signedIn && !checking && <Button onClick={() => setOpen(true)}>{tr('连接账号', 'Connect account')}</Button>}
          {refreshButton}
          <IconButton label={tr('移除 Gemini 订阅', 'Remove Gemini subscription')} onClick={() => setRemoving(true)}><Trash2 size={14} /></IconButton>
        </div>
      </div>
      {signedIn && <div className="provider-content">
        {shownModels.length > 0 ? <ProviderModelList models={shownModels} withAccounts={false}>
          {model => {
            const id = `agy/${model.id}`;
            return <div className="provider-model-row" key={model.id}>
              <div className="provider-model-name" title={model.label}>
                <strong>{id}</strong>
                <span className="muted truncate">{model.label}</span>
              </div>
              <ModelStatus testState={tests[id]} />
              <span className="protocol-tag">agy</span>
              <div className="row-actions">
                <CopyButton value={id} label={tr(`复制模型 ID ${id}`, `Copy model ID ${id}`)} />
                <IconButton label={tr(`测试连接 ${id}`, `Test connection ${id}`)}
                  disabled={checking || busy.has(`test:${id}`)} onClick={() => void test('agy', model.id)}>
                  <PlugZap size={13} />
                </IconButton>
              </div>
            </div>;
          }}
        </ProviderModelList> : !checking && <div className="subtle-empty">
          {tr('未读取到 Gemini 模型，请在终端检查 agy models。', 'No Gemini models returned. Check agy models in a terminal.')}
        </div>}
      </div>}
    </section>}
    {open && <Dialog title={title} description={tr('用订阅 Google AI Pro 或 Ultra 的个人账号登录，在官方 Antigravity CLI 中使用。', 'Sign in with the personal Google account for your Google AI Pro or Ultra plan to use it in Antigravity CLI.')}
      onClose={() => setOpen(false)}>
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <ProviderIcon id="gemini" />
        <div className="min-w-0 flex-1">
          <strong>Google One</strong>
          <p className="muted break-words" aria-live="polite">{summary}</p>
        </div>
        {refreshButton}
      </div>
      <p className="mt-4 muted">{tr('本机客户端可通过网关或路由组将文本任务交给 agy。每次请求使用独立会话，不支持客户端工具调用和附件。额度由当前登录的个人账号提供。', 'Local clients can delegate text tasks to agy through the gateway or a routing group. Each request runs in a separate session under the current personal account. Client tools and attachments are unsupported.')}</p>
      <div className="dialog-actions">
        <Button onClick={() => setOpen(false)}>{tr('关闭', 'Close')}</Button>
        {status?.state === 'missing' && <a className="flex items-center gap-1 underline" href="https://antigravity.google/docs/getting-started/?tab=cli" target="_blank" rel="noreferrer">
          {tr('安装 Antigravity CLI', 'Install Antigravity CLI')}<ExternalLink size={14} />
        </a>}
        {status?.state === 'signed-out' && <Button variant="primary" disabled={checking} busy={busy.has('google-one:login')} onClick={() => void login()}>
          {tr('登录 Google', 'Sign in with Google')}
        </Button>}
        {signedIn && !added && <Button variant="primary" disabled={checking} busy={busy.has('google-one:save')} onClick={() => void save(true)}>
          {tr('添加当前账号', 'Add current account')}
        </Button>}
      </div>
    </Dialog>}
    {removing && <Confirm title={tr('移除 Gemini 个人订阅？', 'Remove Gemini personal plan?')}
      description={tr('仅从 clovapi 移除，保留本机 Antigravity 的登录状态。', 'This removes the entry from clovapi and keeps Antigravity signed in.')}
      busy={busy.has('google-one:save')} onClose={() => setRemoving(false)} onConfirm={() => void save(false)} />}
  </>;
}
