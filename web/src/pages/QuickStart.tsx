import { useApp } from '../context';
import { proxyAddresses } from '../domain';
import { CopyButton, PageHeading } from '../components/common';

export function QuickStart() {
  const { models, gatewayUrl, status, tr } = useApp();
  const rootUrl = proxyAddresses(status).baseUrl;
  const unifiedBaseUrl = gatewayUrl || `${rootUrl}/v1`;
  const preferredGroup = models.find(item => item.providerId === 'group');
  const firstModel = preferredGroup || models[0];
  const sampleModel = firstModel?.unifiedModelId || (firstModel ? `${firstModel.providerId}/${firstModel.modelId}` : 'deepseek/deepseek-chat');
  const bareSampleModel = firstModel?.modelId || 'deepseek-chat';

  return <>
    <PageHeading
      title={tr('快速使用', 'Quick start')}
      description={tr('所有已添加与本机自动纳管的模型都通过同一个本地网关暴露，复制地址即可接入任意客户端。', 'Every configured and auto-discovered model is served through one local gateway endpoint.')}
    />

    <div className="quick-start-stack">
      <section className="panel gateway-banner" aria-label={tr('统一网关入口', 'Unified gateway endpoint')}>
        <div className="gateway-banner-item">
          <span className="gateway-label">
            <span className={`status-dot ${status.running ? 'running' : ''}`} />
            {tr('统一 Base URL（OpenAI Chat / Responses）', 'Unified Base URL (OpenAI Chat / Responses)')}
          </span>
          <div className="gateway-value">
            <code>{unifiedBaseUrl}</code>
            <CopyButton value={unifiedBaseUrl} label={tr('复制统一 Base URL', 'Copy unified base URL')} />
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
        <div className="endpoint-row">
          <strong>{tr('聚合模型列表', 'Unified Models List')}</strong>
          <code>{`${unifiedBaseUrl}/models`}</code>
          <CopyButton value={`${unifiedBaseUrl}/models`} />
        </div>
      </section>
    </div>
  </>;
}
