"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, Search } from "lucide-react";
import { useToast } from "@/components/ui/toast-provider";
import type { AppLanguage } from "@/i18n/config";
import { localizedPath } from "@/lib/seo-data";
import pageStyles from "@/app/page.module.css";
import styles from "./model-catalog.module.css";

type ProviderCategory = "preset" | "oauth" | "local" | "custom";
type FilterCategory = "all" | ProviderCategory;
type ProtocolTab = "chat" | "responses" | "messages" | "gemini";
type RouteMode = "exact" | "failover" | "scoped";

type ProviderPreset = {
  id: string;
  name: string;
  zhName: string;
  category: ProviderCategory;
  icon: string;
  protocol: string;
  baseUrl: string;
  models: string[];
  setupCommand: string;
};

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "openai",
    name: "OpenAI",
    zhName: "OpenAI",
    category: "preset",
    icon: "/vendor-icons/openai.svg",
    protocol: "OpenAI Responses / Chat",
    baseUrl: "https://api.openai.com/v1",
    models: ["openai/gpt-4.1", "openai/gpt-4o", "openai/o3"],
    setupCommand:
      "clovapi add --name openai --api-style responses --base-url https://api.openai.com/v1 --api-key YOUR_KEY --model gpt-4.1",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    zhName: "Anthropic",
    category: "preset",
    icon: "/vendor-icons/anthropic.svg",
    protocol: "Anthropic Messages",
    baseUrl: "https://api.anthropic.com",
    models: ["anthropic/claude-sonnet-4-5", "anthropic/claude-opus-4-1"],
    setupCommand:
      "clovapi add --name anthropic --api-style message --base-url https://api.anthropic.com --api-key YOUR_KEY --model claude-sonnet-4-5",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    zhName: "Google Gemini",
    category: "preset",
    icon: "/vendor-icons/google.svg",
    protocol: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini/gemini-2.5-pro", "gemini/gemini-2.5-flash"],
    setupCommand:
      "clovapi add --name gemini --api-style gemini --base-url https://generativelanguage.googleapis.com/v1beta --api-key YOUR_KEY --model gemini-2.5-pro",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    zhName: "DeepSeek",
    category: "preset",
    icon: "/vendor-icons/deepseek.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek/deepseek-chat", "deepseek/deepseek-reasoner"],
    setupCommand:
      "clovapi add --name deepseek --api-style chat --base-url https://api.deepseek.com/v1 --api-key YOUR_KEY --model deepseek-chat",
  },
  {
    id: "kimi",
    name: "Kimi (Moonshot)",
    zhName: "Kimi（月之暗面）",
    category: "preset",
    icon: "/vendor-icons/moonshotai.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://api.moonshot.cn/v1",
    models: ["kimi/kimi-k2.5", "kimi/moonshot-v1-128k"],
    setupCommand:
      "clovapi add --name kimi --api-style chat --base-url https://api.moonshot.cn/v1 --api-key YOUR_KEY --model kimi-k2.5",
  },
  {
    id: "glm",
    name: "Zhipu GLM",
    zhName: "智谱 GLM",
    category: "preset",
    icon: "/vendor-icons/zhipuai.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm/glm-4.7", "glm/glm-4-plus"],
    setupCommand:
      "clovapi add --name glm --api-style chat --base-url https://open.bigmodel.cn/api/paas/v4 --api-key YOUR_KEY --model glm-4.7",
  },
  {
    id: "ark",
    name: "Volcengine Ark",
    zhName: "火山方舟 Ark",
    category: "preset",
    icon: "/vendor-icons/bytedance-seed.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    models: ["ark/doubao-seed-1-6", "ark/deepseek-v3"],
    setupCommand:
      "clovapi add --name ark --api-style chat --base-url https://ark.cn-beijing.volces.com/api/v3 --api-key YOUR_KEY --model doubao-seed-1-6",
  },
  {
    id: "qwen",
    name: "Qwen (DashScope)",
    zhName: "通义千问 Qwen",
    category: "preset",
    icon: "/vendor-icons/alibaba.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: ["qwen/qwen3-coder-plus", "qwen/qwen-max", "qwen/qwq-plus"],
    setupCommand:
      "clovapi add --name qwen --api-style chat --base-url https://dashscope.aliyuncs.com/compatible-mode/v1 --api-key YOUR_KEY --model qwen3-coder-plus",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    zhName: "OpenRouter",
    category: "preset",
    icon: "/vendor-icons/openrouter.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://openrouter.ai/api/v1",
    models: ["openrouter/anthropic/claude-sonnet-4", "openrouter/google/gemini-2.5-pro"],
    setupCommand:
      "clovapi add --name openrouter --api-style chat --base-url https://openrouter.ai/api/v1 --api-key YOUR_KEY --model anthropic/claude-sonnet-4",
  },
  {
    id: "siliconflow",
    name: "SiliconFlow",
    zhName: "硅基流动 SiliconFlow",
    category: "preset",
    icon: "/vendor-icons/siliconflow.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://api.siliconflow.cn/v1",
    models: ["siliconflow/deepseek-ai/DeepSeek-V3", "siliconflow/Qwen/Qwen2.5-72B-Instruct"],
    setupCommand:
      "clovapi add --name siliconflow --api-style chat --base-url https://api.siliconflow.cn/v1 --api-key YOUR_KEY --model deepseek-ai/DeepSeek-V3",
  },
  {
    id: "groq",
    name: "Groq",
    zhName: "Groq",
    category: "preset",
    icon: "/vendor-icons/groq.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["groq/llama-3.3-70b-versatile", "groq/deepseek-r1-distill-llama-70b"],
    setupCommand:
      "clovapi add --name groq --api-style chat --base-url https://api.groq.com/openai/v1 --api-key YOUR_KEY --model llama-3.3-70b-versatile",
  },
  {
    id: "xai",
    name: "xAI Grok",
    zhName: "xAI Grok",
    category: "preset",
    icon: "/vendor-icons/xai.svg",
    protocol: "OpenAI Chat",
    baseUrl: "https://api.x.ai/v1",
    models: ["xai/grok-3", "xai/grok-3-mini"],
    setupCommand:
      "clovapi add --name xai --api-style chat --base-url https://api.x.ai/v1 --api-key YOUR_KEY --model grok-3",
  },
  {
    id: "claude-code",
    name: "Claude Subscription (OAuth)",
    zhName: "Claude OAuth 官方订阅",
    category: "oauth",
    icon: "/vendor-icons/anthropic.svg",
    protocol: "OAuth · Anthropic Messages",
    baseUrl: "clovapi auth login --provider claude-code",
    models: ["claude-code/claude-sonnet-4-5", "claude-code/claude-opus-4-1"],
    setupCommand: "clovapi auth login --provider claude-code",
  },
  {
    id: "codex",
    name: "Codex Subscription (OAuth)",
    zhName: "Codex OAuth 官方订阅",
    category: "oauth",
    icon: "/vendor-icons/openai.svg",
    protocol: "OAuth · OpenAI Responses",
    baseUrl: "clovapi auth login --provider codex",
    models: ["codex/gpt-5.4", "codex/gpt-5.3-codex"],
    setupCommand: "clovapi auth login --provider codex",
  },
  {
    id: "ollama",
    name: "Ollama (Local)",
    zhName: "Ollama（本机运行时）",
    category: "local",
    icon: "/vendor-icons/ollama-cloud.svg",
    protocol: "Local · OpenAI Chat",
    baseUrl: "http://127.0.0.1:11434/v1",
    models: ["ollama/qwen3:8b", "ollama/llama3.3", "ollama/deepseek-r1:14b"],
    setupCommand:
      "clovapi add --name ollama --api-style chat --base-url http://127.0.0.1:11434/v1 --api-key ollama --model qwen3:8b",
  },
  {
    id: "custom",
    name: "Custom API",
    zhName: "自定义 API 端点",
    category: "custom",
    icon: "/clover-light.svg",
    protocol: "Chat / Responses / Messages / Gemini",
    baseUrl: "https://your-endpoint.example.com/v1",
    models: ["custom/your-model-id"],
    setupCommand:
      "clovapi add --name custom --api-style chat --base-url https://your-endpoint.example.com/v1 --api-key YOUR_KEY --model your-model-id",
  },
];

function splitProviderModel(fullId: string): { providerId: string; bareModel: string } {
  const idx = fullId.indexOf("/");
  if (idx <= 0) return { providerId: "deepseek", bareModel: fullId };
  return {
    providerId: fullId.slice(0, idx),
    bareModel: fullId.slice(idx + 1),
  };
}

function buildSnippet(protocol: ProtocolTab, fullModelId: string, mode: RouteMode): string {
  const { providerId, bareModel } = splitProviderModel(fullModelId);
  const requestModel = mode === "exact" ? fullModelId : bareModel;
  const basePrefix = mode === "scoped" ? `http://127.0.0.1:27483/${providerId}` : "http://127.0.0.1:27483";

  switch (protocol) {
    case "chat":
      return `curl ${basePrefix}/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${requestModel}","messages":[{"role":"user","content":"Hello"}]}'`;
    case "responses":
      return `curl ${basePrefix}/v1/responses \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${requestModel}","input":"Hello"}'`;
    case "messages":
      return `curl ${basePrefix}/v1/messages \\
  -H "Content-Type: application/json" \\
  -H "anthropic-version: 2023-06-01" \\
  -d '{"model":"${requestModel}","max_tokens":1024,"messages":[{"role":"user","content":"Hello"}]}'`;
    case "gemini": {
      const geminiUrl =
        mode === "scoped"
          ? `${basePrefix}/v1/models/${bareModel}:generateContent`
          : `http://127.0.0.1:27483/v1beta/models/${requestModel}:generateContent`;
      return `curl "${geminiUrl}" \\
  -H "Content-Type: application/json" \\
  -d '{"contents":[{"parts":[{"text":"Hello"}]}]}'`;
    }
  }
}

export function ModelCatalogPage({ language }: { language: AppLanguage }) {
  const english = language === "en";
  const tr = (zh: string, en: string) => (english ? en : zh);
  const { showSuccess, showError } = useToast();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FilterCategory>("all");
  const [selectedModel, setSelectedModel] = useState("deepseek/deepseek-chat");
  const [protocolTab, setProtocolTab] = useState<ProtocolTab>("chat");
  const [routeMode, setRouteMode] = useState<RouteMode>("exact");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredProviders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PROVIDER_PRESETS.filter((provider) => {
      if (category !== "all" && provider.category !== category) return false;
      if (!q) return true;
      return (
        provider.id.toLowerCase().includes(q) ||
        provider.name.toLowerCase().includes(q) ||
        provider.zhName.toLowerCase().includes(q) ||
        provider.protocol.toLowerCase().includes(q) ||
        provider.models.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  const snippet = useMemo(
    () => buildSnippet(protocolTab, selectedModel, routeMode),
    [protocolTab, selectedModel, routeMode],
  );

  async function copyText(text: string, id: string, feedback?: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showSuccess(feedback ?? tr("已复制到剪贴板", "Copied to clipboard"));
      setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
    } catch {
      showError(tr("复制失败", "Copy failed"));
    }
  }

  return (
    <div className={styles.page} data-lang={language}>
      <div className={styles.container}>
        <div className={styles.heading}>
          <div>
            <h1 className={english ? styles.titleEn : styles.titleZh}>
              {tr("预设供应商与模型路由", "Provider Presets & Model Routing")}
            </h1>
            <p className={english ? styles.leadEn : styles.leadZh}>
              {tr(
                "12 个内置 API 预设、自定义端点、Claude / Codex OAuth 订阅与本地 Ollama，均通过统一网关暴露。",
                "12 built-in API presets, custom endpoints, Claude / Codex OAuth subscriptions, and local Ollama behind one unified gateway.",
              )}
            </p>
          </div>
          <Link className={styles.consoleLink} href={localizedPath("/console", language)}>
            {tr("启动本地 Web UI", "Open Local Web UI")}
            <ArrowUpRight size={15} aria-hidden />
          </Link>
        </div>

        <dl className={styles.metrics} aria-label={tr("支持概览", "Capabilities overview")}>
          <div>
            <dt>{tr("内置预设 + 自定义", "Built-in Presets")}</dt>
            <dd>12 + Custom</dd>
          </div>
          <div>
            <dt>{tr("订阅与本地运行时", "OAuth & Local")}</dt>
            <dd>Claude · Codex · Ollama</dd>
          </div>
          <div>
            <dt>{tr("统一本地网关", "Unified Local Gateway")}</dt>
            <dd className="font-mono !text-lg sm:!text-xl">127.0.0.1:27483/v1</dd>
          </div>
        </dl>

        <section className={styles.snippetBox} aria-label={tr("统一 /v1 调用示例", "Unified /v1 endpoint snippet")}>
          <div className={styles.snippetHeader}>
            <div className={styles.protocolTabs} role="tablist" aria-label={tr("请求协议", "Request protocol")}>
              {(
                [
                  { id: "chat", label: "OpenAI Chat" },
                  { id: "responses", label: "OpenAI Responses" },
                  { id: "messages", label: "Anthropic Messages" },
                  { id: "gemini", label: "Gemini" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={protocolTab === tab.id}
                  className={protocolTab === tab.id ? styles.tabActive : styles.tabButton}
                  onClick={() => setProtocolTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className={styles.snippetActions}>
              <div className={styles.modeGroup} role="group" aria-label={tr("路由模式", "Routing mode")}>
                {(
                  [
                    { id: "exact", label: "provider/model" },
                    { id: "failover", label: tr("裸模型故障转移", "Bare failover") },
                    { id: "scoped", label: "/{provider}/v1" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={routeMode === mode.id}
                    className={routeMode === mode.id ? styles.modeActive : styles.modeButton}
                    onClick={() => setRouteMode(mode.id)}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={styles.copySnippetButton}
                onClick={() => void copyText(snippet, "main-snippet")}
              >
                {copiedId === "main-snippet" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                <span>{copiedId === "main-snippet" ? tr("已复制", "Copied") : tr("复制命令", "Copy curl")}</span>
              </button>
            </div>
          </div>

          <pre className={styles.snippetCode}>
            <code>{snippet}</code>
          </pre>

          <div className={styles.snippetHint}>
            <span>
              {routeMode === "exact"
                ? tr(
                    "精确路由：通过 provider/model 直达指定后端。点击下方任意模型标签可切换示例并复制 ID。",
                    "Exact routing: provider/model pins the request to one configured backend. Click any model chip below to preview and copy.",
                  )
                : routeMode === "failover"
                  ? tr(
                      "优先级故障转移：传裸模型名时按已启用的供应商优先级顺序自动回退切换。",
                      "Priority failover: passing a bare model ID tries matching enabled backends in your configured priority order.",
                    )
                  : tr(
                      "兼容作用域路径：保留 /{providerId}/v1/... 路径，隔离单供应商视野给旧客户端使用。",
                      "Scoped compatibility path: /{providerId}/v1/... isolates a single provider surface for legacy clients.",
                    )}
            </span>
          </div>
        </section>

        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={16} aria-hidden />
            <span className={styles.srOnly}>{tr("搜索供应商或模型", "Search providers or models")}</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("搜索 DeepSeek、glm、ark、openrouter…", "Search DeepSeek, glm, ark, openrouter…")}
            />
          </label>
          <div className={styles.filterGroup} role="group" aria-label={tr("分类筛选", "Filter by category")}>
            {(
              [
                { id: "all", label: tr("全部 (16)", "All (16)") },
                { id: "preset", label: tr("内置预设 (12)", "Presets (12)") },
                { id: "oauth", label: tr("OAuth 订阅", "OAuth") },
                { id: "local", label: tr("本地 Ollama", "Ollama") },
                { id: "custom", label: tr("自定义", "Custom") },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                className={category === item.id ? styles.filterActive : styles.filterButton}
                onClick={() => setCategory(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {filteredProviders.length === 0 ? (
          <div className={styles.empty} role="status">
            <h2>{tr("没有匹配的供应商或模型", "No matching providers or models")}</h2>
            <p>{tr("尝试其他关键词或重置筛选条件。", "Try another search term or clear filters.")}</p>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => {
                setQuery("");
                setCategory("all");
              }}
            >
              {tr("重置筛选", "Reset filters")}
            </button>
          </div>
        ) : (
          <div className={styles.presetGrid}>
            {filteredProviders.map((provider) => (
              <article key={provider.id} className={styles.presetCard}>
                <div className={styles.presetHeader}>
                  <div className={styles.presetIdentity}>
                    <span className={styles.presetIconWrap}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={provider.icon}
                        alt=""
                        className={`${pageStyles.providerIcon} !h-5 !w-5`}
                        loading="lazy"
                      />
                    </span>
                    <div>
                      <h2>{english ? provider.name : provider.zhName}</h2>
                      <span className={styles.presetMeta}>{provider.protocol}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.iconCopyButton}
                    onClick={() =>
                      void copyText(
                        provider.setupCommand,
                        `cmd-${provider.id}`,
                        tr(`已复制 ${provider.id} CLI 命令`, `Copied ${provider.id} CLI command`),
                      )
                    }
                    title={tr("复制 CLI 添加命令", "Copy CLI setup command")}
                  >
                    {copiedId === `cmd-${provider.id}` ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                    <span>{copiedId === `cmd-${provider.id}` ? tr("已复制", "Copied") : "CLI"}</span>
                  </button>
                </div>

                <button
                  type="button"
                  className={styles.presetUrl}
                  onClick={() => void copyText(provider.baseUrl, `url-${provider.id}`)}
                  title={tr("点击复制 Base URL 或命令", "Click to copy base URL or command")}
                >
                  <code>{provider.baseUrl}</code>
                  {copiedId === `url-${provider.id}` ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
                </button>

                <div className={styles.modelChips}>
                  {provider.models.map((modelId) => {
                    const active = selectedModel === modelId;
                    return (
                      <button
                        key={modelId}
                        type="button"
                        className={active ? styles.modelChipActive : styles.modelChip}
                        onClick={() => {
                          setSelectedModel(modelId);
                          void copyText(modelId, `model-${modelId}`, tr(`已复制 ${modelId}`, `Copied ${modelId}`));
                        }}
                        title={tr("点击预览并复制模型 ID", "Click to preview and copy model ID")}
                      >
                        <code>{modelId}</code>
                        {copiedId === `model-${modelId}` ? <Check size={12} aria-hidden /> : null}
                      </button>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        )}

        <div className={styles.notes}>
          <p>
            {tr(
              "提示：在本地运行时，调用 GET http://127.0.0.1:27483/v1/models 即可列出你实际已配置并启用的全部模型。",
              "Tip: When running locally, GET http://127.0.0.1:27483/v1/models returns the live aggregated list of every model enabled on your machine.",
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
