import { useState, type FormEvent } from 'react';
import { Pencil, Play, Square, RotateCw } from 'lucide-react';
import { checked, useApp } from '../context';
import { parseProxyAddress, proxyAddresses } from '../domain';
import { Input } from "@/components/ui/input";
import { Button, IconButton, CopyButton, PageHeading } from '../components/common';

export function useProxyControl() {
  const { api, run, refresh, status } = useApp();
  return (action: 'start' | 'stop' | 'restart') => run('proxy', async () => {
    try {
      if (action !== 'start') checked(await api.proxyStop());
      if (action !== 'stop') checked(await api.proxyStart(status.config?.port, status.config?.host));
    } finally { await refresh(); }
  });
}

export function ProxyPage() {
  const { models, gatewayUrl, status, tr, api, run, busy, refresh } = useApp();
  const [address, setAddress] = useState('');
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  const { listenAddress: configured, baseUrl: rootUrl } = proxyAddresses(status);
  const proxyBusy = busy.has('proxy');
  const editAddress = () => { setAddress(configured); setDirty(false); setEditing(true); };
  const cancelEdit = () => { setAddress(configured); setDirty(false); setEditing(false); };
  const control = useProxyControl();
  const saveAddress = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run('proxy', async () => {
      const parsed = parseProxyAddress(address.trim());
      checked(await api.proxyConfigSave({ ...status.config, ...parsed }));
      try {
        if (status.running) {
          checked(await api.proxyStop());
          checked(await api.proxyStart(parsed.port, parsed.host));
        }
      } finally { await refresh(); }
    }, tr('网关地址已更新', 'Gateway address updated'));
    if (ok) { setDirty(false); setEditing(false); }
  };

  const unifiedBaseUrl = gatewayUrl || `${rootUrl}/v1`;
  const preferredGroup = models.find(item => item.providerId === 'group');
  const firstModel = preferredGroup || models[0];
  const sampleModel = firstModel?.unifiedModelId || (firstModel ? `${firstModel.providerId}/${firstModel.modelId}` : 'deepseek/deepseek-chat');
  const bareSampleModel = firstModel?.modelId || 'deepseek-chat';

  return <>
    <PageHeading
      title={tr('本地网关', 'Gateway')}
      description={tr('所有已添加与本机自动纳管的模型都通过同一个本地网关暴露，复制地址即可接入任意客户端。', 'Every configured and auto-discovered model is served through one local gateway endpoint.')}
    />

    <div className="quick-start-stack">
      <section className="panel gateway-banner">
        <div className="proxy-settings-heading">
          <div className="proxy-settings-title"><h2>{tr('本地网关', 'Local gateway')}</h2><span className="proxy-settings-status" role="status"><span className={`status-dot ${status.running ? 'running' : ''}`} />{status.running ? tr('运行中', 'Running') : tr('已停止', 'Stopped')}</span></div>
          <div className="actions">{status.running ? <><Button busy={proxyBusy} disabled={editing} onClick={() => void control('restart')}><RotateCw size={15} />{tr('重启', 'Restart')}</Button><Button busy={proxyBusy} disabled={editing} onClick={() => void control('stop')}><Square size={13} />{tr('停止', 'Stop')}</Button></> : <Button variant="primary" busy={proxyBusy} disabled={editing} onClick={() => void control('start')}><Play size={14} />{tr('启动网关', 'Start gateway')}</Button>}</div>
        </div>
        {editing && <form className="proxy-address-editor" onSubmit={saveAddress} onKeyDown={event => { if (event.key === 'Escape' && !proxyBusy) { event.preventDefault(); cancelEdit(); } }}>
          <label htmlFor="proxy-listen-address">{tr('监听地址', 'Listen address')}</label>
          <div className="proxy-address-input">
            <Input id="proxy-listen-address" required autoFocus disabled={proxyBusy} value={address} onChange={event => { setDirty(true); setAddress(event.target.value); }} placeholder="127.0.0.1:27483" />
            <div className="actions"><Button type="submit" variant="primary" busy={proxyBusy} disabled={!dirty}>{tr('保存', 'Save')}</Button><Button disabled={proxyBusy} onClick={cancelEdit}>{tr('取消', 'Cancel')}</Button></div>
          </div>
          {status.running && <p className="muted">{tr('保存后会重启网关，请同步更新客户端地址。', 'Saving restarts the gateway. Update your client address to match.')}</p>}
        </form>}
        <div className="gateway-banner-item">
          <span className="gateway-label">
            {tr('统一 Base URL（OpenAI Chat / Responses）', 'Unified Base URL (OpenAI Chat / Responses)')}
          </span>
          <div className="gateway-value">
            <code>{unifiedBaseUrl}</code>
            <CopyButton value={unifiedBaseUrl} label={tr('复制统一 Base URL', 'Copy unified base URL')} />
            {!editing && <IconButton label={tr('编辑监听地址', 'Edit listen address')} disabled={proxyBusy} onClick={editAddress}><Pencil size={15} /></IconButton>}
          </div>
        </div>
        <div className="gateway-banner-item">
          <span className="gateway-label">{tr('Anthropic / Gemini 入口根地址', 'Anthropic / Gemini Root URL')}</span>
          <div className="gateway-value">
            <code>{rootUrl}</code>
            <CopyButton value={rootUrl} label={tr('复制网关根地址', 'Copy gateway root URL')} />
          </div>
        </div>
        <div className="gateway-banner-hint muted">
          {tr(
            `传入 ${sampleModel} 可精确路由到指定供应商；传入裸模型名（如 ${bareSampleModel}）则按优先级自动跨供应商故障转移。`,
            `Pass ${sampleModel} for deterministic routing, or a bare model name (e.g. ${bareSampleModel}) for automatic multi-provider failover.`,
          )}
        </div>
      </section>

      <section className="panel quick-start-endpoints" aria-label={tr('协议端点一览', 'Supported endpoints')}>
        <div className="endpoint-row">
          <strong>OpenAI Chat Completions</strong>
          <code>{`${unifiedBaseUrl}/chat/completions`}</code>
          <CopyButton value={`${unifiedBaseUrl}/chat/completions`} />
        </div>
        <div className="endpoint-row">
          <strong>OpenAI Responses</strong>
          <code>{`${unifiedBaseUrl}/responses`}</code>
          <CopyButton value={`${unifiedBaseUrl}/responses`} />
        </div>
        <div className="endpoint-row">
          <strong>Anthropic Messages</strong>
          <code>{`${rootUrl}/v1/messages`}</code>
          <CopyButton value={`${rootUrl}/v1/messages`} />
        </div>
        <div className="endpoint-row">
          <strong>Google Gemini</strong>
          <code>{`${rootUrl}/v1beta/models/{model}:generateContent`}</code>
          <CopyButton value={`${rootUrl}/v1beta/models/`} />
        </div>
        {[
          ['OpenAI Decisions', `${unifiedBaseUrl}/decisions`],
          ['Gemini Decisions', `${rootUrl}/v1beta/decisions`],
          ['TypeSafe Jev', `${unifiedBaseUrl}/systemone`],
        ].map(([name, url]) => <div className="endpoint-row" key={name}>
          <strong>{name}</strong>
          <code>{url}</code>
          <CopyButton value={url} />
        </div>)}
        <div className="endpoint-row">
          <strong>{tr('聚合模型列表', 'Unified Models List')}</strong>
          <code>{`${unifiedBaseUrl}/models`}</code>
          <CopyButton value={`${unifiedBaseUrl}/models`} />
        </div>
      </section>
    </div>
  </>;
}
