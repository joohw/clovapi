import { Input } from '@/components/ui/input';
import { useMemo, useState } from 'react';
import { ArrowRight, Search, PlugZap, Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { useApp } from '../context';
import { proxyAddresses } from '../domain';
import { useModelTests } from '../model-tests';
import { Button, CopyButton, Empty, IconButton, PageHeading, ProviderIcon, ProviderName } from '../components/common';

export function Models({ onManage }: { onManage: () => void }) {
  const { models, gatewayUrl, status, tr } = useApp();
  const [search, setSearch] = useState('');
  const [provider, setProvider] = useState('all');
  const { tests, test } = useModelTests();
  const rootUrl = proxyAddresses(status).baseUrl;
  const unifiedBaseUrl = gatewayUrl || `${rootUrl}/v1`;
  const providers = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of models) {
      if (!map.has(item.providerId)) map.set(item.providerId, item.vendorName);
    }
    return [...map.entries()];
  }, [models]);
  const visible = models.filter(model => {
    const unifiedId = model.unifiedModelId || `${model.providerId}/${model.modelId}`;
    return (provider === 'all' || provider === model.providerId)
      && `${model.label} ${model.modelId} ${unifiedId} ${model.vendorName} ${model.providerId} ${model.apiStyle}`.toLowerCase().includes(search.trim().toLowerCase());
  });
  return <>
    <PageHeading title={tr('模型库', 'Models')} description={tr('通过一个统一网关入口调用所有已聚合的模型与供应商。', 'Access every configured provider and model through one unified gateway.')} />
    <section className="panel gateway-banner" aria-label={tr('统一网关入口', 'Unified gateway endpoint')}>
      <div className="gateway-banner-item">
        <span className="gateway-label"><span className={`status-dot ${status.running ? 'running' : ''}`} />{tr('统一 Base URL (OpenAI 兼容)', 'Unified Base URL (OpenAI)')}</span>
        <div className="gateway-value"><code>{unifiedBaseUrl}</code><CopyButton value={unifiedBaseUrl} label={tr('复制统一 Base URL', 'Copy unified base URL')} /></div>
      </div>
      <div className="gateway-banner-item">
        <span className="gateway-label">{tr('Anthropic / Gemini 入口', 'Anthropic / Gemini Root')}</span>
        <div className="gateway-value"><code>{rootUrl}</code><CopyButton value={rootUrl} label={tr('复制网关根地址', 'Copy gateway root URL')} /></div>
      </div>
      <div className="gateway-banner-hint muted">
        {tr('请求传入 provider/model（如 deepseek/deepseek-chat）精确路由，或传裸模型名自动多源故障转移。', 'Pass provider/model (e.g. deepseek/deepseek-chat) or a bare model name for automatic multi-provider failover.')}
      </div>
    </section>
    <section className="panel page-panel">
      <div className="panel-toolbar"><div className="filter-tabs" aria-label={tr('按供应商筛选', 'Filter by provider')}><button className={provider === 'all' ? 'selected' : ''} onClick={() => setProvider('all')}>{tr('全部模型', 'All models')}<span>{models.length}</span></button>{providers.map(([id, vendorName]) => <button key={id} className={provider === id ? 'selected' : ''} onClick={() => setProvider(id)}><ProviderName id={id} fallback={vendorName} /></button>)}</div><label className="search"><Search size={16} /><Input value={search} onChange={event => setSearch(event.target.value)} placeholder={tr('搜索模型、供应商…', 'Search models, providers…')} aria-label={tr('搜索模型', 'Search models')} /></label></div>
      {visible.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label={tr('模型列表', 'Model list')}><table className="model-table"><thead><tr><th>{tr('模型', 'MODEL')}</th><th>{tr('供应商', 'PROVIDER')}</th><th>{tr('API 格式', 'API FORMAT')}</th><th>{tr('连接测试', 'CONNECTION TEST')}</th><th className="align-right">{tr('操作', 'ACTIONS')}</th></tr></thead><tbody>{visible.map(model => {
        const unifiedId = model.unifiedModelId || `${model.providerId}/${model.modelId}`;
        const result = tests[`${model.providerId}/${model.modelId}`];
        return <tr key={unifiedId}>
          <td><div className="model-cell"><CopyButton value={unifiedId} label={`${tr('复制模型 ID', 'Copy model ID')}: ${unifiedId}`} /><div><strong title={unifiedId}>{model.label && model.label !== model.modelId ? model.label : unifiedId}</strong>{model.label && model.label !== model.modelId && <code>{unifiedId}</code>}</div></div></td>
          <td><span className="provider-cell"><ProviderIcon id={model.providerId} small /><ProviderName id={model.providerId} fallback={model.vendorName} /></span></td>
          <td><span className="protocol-tag">{model.apiStyle}</span></td>
          <td><span className={`test-state ${result?.status || ''}`} title={result?.summary}>{result?.status === 'pass' ? <Check size={13} /> : result?.status === 'fail' ? <CircleAlert size={13} /> : result?.status === 'testing' ? <LoaderCircle size={13} className="spin" /> : <span className="tiny-dash" />}{result?.status === 'pass' ? tr('连接正常', 'Passed') : result?.status === 'fail' ? tr('测试失败', 'Failed') : result?.status === 'testing' ? tr('测试中', 'Testing') : tr('未测试', 'Not tested')}</span></td>
          <td><div className="row-actions"><IconButton label={`${tr('测试连接', 'Test connection')}: ${unifiedId}`} disabled={result?.status === 'testing'} onClick={() => void test(model.providerId, model.modelId)}><PlugZap size={14} /></IconButton><CopyButton value={model.proxyBaseUrl || unifiedBaseUrl} label={tr('复制统一网关地址', 'Copy unified gateway URL')} /></div></td>
        </tr>;
      })}</tbody></table></div> : <Empty title={search || provider !== 'all' ? tr('没有匹配的模型', 'No matching models') : tr('添加你的第一个供应商', 'Add your first provider')} description={search ? tr('试试其他关键词，或切换供应商。', 'Try another search or provider filter.') : tr('在供应商页面连接 OpenAI、Anthropic、DeepSeek、OpenRouter 或订阅账号。', 'Add OpenAI, Anthropic, DeepSeek, OpenRouter or a subscription in Providers.')} action={!search && <Button onClick={onManage}>{tr('前往供应商', 'Go to providers')}<ArrowRight size={15} /></Button>} />}
      <div className="panel-footer"><span>{tr(`显示 ${visible.length} 个模型，共 ${models.length} 个`, `Showing ${visible.length} of ${models.length} models`)}</span><span className="muted">{tr('复制模型 ID 和统一 Base URL，即可接入任意客户端', 'Copy a model ID and the unified Base URL to connect any client')}</span></div>
    </section>
  </>;
}
