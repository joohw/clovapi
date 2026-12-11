import type { AppLanguage } from "@/i18n/config";
import { GITHUB_REPO_URL, normalizePath, SITE_NAME } from "@/lib/site";

export type SeoPageKey = "home" | "skill" | "blog" | "about" | "privacy";
export type FaqItem = { question: string; answer: string };

type SeoCopy = {
  title: string;
  description: string;
  keywords: string[];
  ogImage: string;
};

export const SEO_COPY: Record<AppLanguage, Record<SeoPageKey, SeoCopy>> = {
  "zh-CN": {
    home: {
      title: "clovapi · 本地统一 AI API 网关与多供应商管理器",
      description:
        "极简轻量的本地统一 AI API 网关：聚合 OpenAI、Anthropic、Gemini、DeepSeek、Kimi、智谱 GLM、火山方舟、Qwen、OpenRouter、Claude / Codex OAuth 订阅及本地 Ollama 到 http://127.0.0.1:27483/v1，支持双向协议转换与优先级故障转移。",
      keywords: [
        "clovapi",
        "Clov API代理",
        "本地 AI API 网关",
        "统一大模型网关",
        "OpenAI API 本地代理",
        "Anthropic Messages 转换",
        "Gemini API 转换",
        "Claude OAuth 本地 API",
        "Codex OAuth 本地 API",
        "Ollama 统一网关",
        "大模型故障转移",
        "provider/model 路由",
      ],
      ogImage: "/use-case-zh.png",
    },
    skill: {
      title: "Skill · clovapi",
      description:
        "给 AI 助手使用的 clovapi skill，说明本地统一网关 http://127.0.0.1:27483/v1 的路由、协议转换与 CLI 管理命令。",
      keywords: ["clovapi skill", "AI 编程助手", "本地统一网关", "skill.md"],
      ogImage: "/use-case-zh.png",
    },
    blog: {
      title: "技术博客 · clovapi",
      description:
        "深入介绍本地统一 AI API 网关架构、Codex / Claude OAuth 订阅转接、四协议双向转换与本地 SQLite 日志调试方法。",
      keywords: [
        "clovapi 博客",
        "Codex 订阅本地 API",
        "本地大模型代理",
        "OpenAI Responses 转换",
        "SQLite API 日志调试",
      ],
      ogImage: "/use-case-zh.png",
    },
    about: {
      title: "关于 clovapi · 本地统一 AI API 网关",
      description:
        "了解 clovapi 如何作为本地统一 AI API 网关聚合多供应商、执行双向协议转换，并保持配置文件与 SQLite 日志完全留在本地。",
      keywords: ["关于 clovapi", "本地 AI 网关", "多供应商管理", "协议转换"],
      ogImage: "/use-case-zh.png",
    },
    privacy: {
      title: "隐私说明 · clovapi",
      description: "clovapi 的本地优先隐私架构：profiles.json 配置、SQLite 日志与直接上游路由边界说明。",
      keywords: ["clovapi 隐私", "本地优先", "profiles.json", "SQLite 本地日志"],
      ogImage: "/use-case-zh.png",
    },
  },
  en: {
    home: {
      title: "clovapi · Local unified AI API gateway & multi-provider manager",
      description:
        "A minimalist, lightweight, high-speed local unified AI API gateway aggregating OpenAI, Anthropic, Gemini, DeepSeek, Kimi, Zhipu GLM, Volcengine Ark, Qwen, OpenRouter, Claude / Codex OAuth subscriptions, and local Ollama behind http://127.0.0.1:27483/v1.",
      keywords: [
        "clovapi",
        "local AI API gateway",
        "unified LLM gateway",
        "OpenAI Anthropic Gemini proxy",
        "protocol transcoding",
        "Claude OAuth local API",
        "Codex OAuth local API",
        "Ollama unified endpoint",
        "LLM priority failover",
        "multi-provider AI router",
      ],
      ogImage: "/use-case-en.png",
    },
    skill: {
      title: "Skill · clovapi",
      description:
        "A clovapi skill for AI assistants covering the local unified gateway at http://127.0.0.1:27483/v1, protocol transcoding, and CLI workflows.",
      keywords: ["clovapi skill", "AI coding assistant", "local unified gateway", "skill.md"],
      ogImage: "/use-case-en.png",
    },
    blog: {
      title: "Articles · clovapi",
      description:
        "Guides and technical posts on local unified AI API gateways, Codex & Claude OAuth access, protocol transcoding, and SQLite log debugging.",
      keywords: [
        "clovapi blog",
        "Codex subscription API",
        "local model API proxy",
        "OpenAI Responses transcoding",
        "SQLite API call logs",
      ],
      ogImage: "/use-case-en.png",
    },
    about: {
      title: "About clovapi · Local unified AI API gateway",
      description:
        "Learn how clovapi aggregates providers behind a local unified gateway, translates protocols bidirectionally, and keeps profiles and SQLite logs on your machine.",
      keywords: ["about clovapi", "local AI gateway", "multi-provider manager", "protocol bridge"],
      ogImage: "/use-case-en.png",
    },
    privacy: {
      title: "Privacy · clovapi",
      description:
        "How clovapi keeps profiles.json, credentials, OAuth tokens, and SQLite request logs strictly on your local machine.",
      keywords: ["clovapi privacy", "local-first AI gateway", "profiles.json", "SQLite logs"],
      ogImage: "/use-case-en.png",
    },
  },
};

export const FAQ_ITEMS: Record<AppLanguage, FaqItem[]> = {
  "zh-CN": [
    {
      question: "统一本地网关暴露了哪些地址与接口？",
      answer:
        "OpenAI 兼容客户端可将 Base URL 设为 http://127.0.0.1:27483/v1（支持 /v1/models、/v1/chat/completions 与 /v1/responses）；Anthropic 与 Gemini 客户端可直接指向 http://127.0.0.1:27483（支持 /v1/messages 与 /v1beta/models/{model}:generateContent）。旧版 /{providerId}/v1/... 路径也继续兼容。",
    },
    {
      question: "provider/model 精确路由和裸模型名故障转移有什么区别？",
      answer:
        "传入带前缀的模型 ID（如 deepseek/deepseek-chat 或 openrouter/anthropic/claude-sonnet-4）时，网关会精确命中该供应商配置；只传裸模型名（如 claude-sonnet-4）时，网关会按你在本地配置的优先级顺序自动尝试多个后端并完成故障转移。",
    },
    {
      question: "支持哪些协议的双向转换？",
      answer:
        "支持 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages 与 Google Gemini 四种协议之间的双向无损适配，覆盖流式 SSE 输出、工具调用（tool calls）、推理字段（reasoning）与 token 用量统计。",
    },
    {
      question: "数据会上传到云端吗？配置文件和日志保存在哪里？",
      answer:
        "不会。clovapi 完全本地运行，请求直接从本机发往你配置的上游供应商。配置文件保存在 ~/.config/clovapi/profiles.json（Windows 为 %APPDATA%\\clovapi\\profiles.json），调用与系统日志写入本地 SQLite 数据库。",
    },
    {
      question: "有哪些使用方式？需要下载桌面端还是 CLI？",
      answer:
        "你可以按习惯任选其一：通过 npm i -g @clovapi/cli 安装 Go CLI，运行 clovapi serve 在 http://127.0.0.1:27484 打开「供应商 / 调用日志 / 系统日志 / 设置」四栏内置 Web 管理界面；也可以直接下载 Electron 桌面应用「Clov API代理」（macOS / Windows）。",
    },
  ],
  en: [
    {
      question: "Which endpoints does the unified local gateway expose?",
      answer:
        "Point OpenAI-compatible clients at http://127.0.0.1:27483/v1 (/v1/models, /v1/chat/completions, /v1/responses), and Anthropic or Gemini clients at http://127.0.0.1:27483 (/v1/messages and /v1beta/models/{model}:generateContent). Provider-scoped /{providerId}/v1/... paths remain supported.",
    },
    {
      question: "How do provider/model routing and bare-model priority failover work?",
      answer:
        "Pass a prefixed ID such as deepseek/deepseek-chat or openrouter/anthropic/claude-sonnet-4 to target a specific provider directly. Pass a bare model name to try matching enabled backends in your configured priority order with automatic failover.",
    },
    {
      question: "Which protocols can be transcoded bidirectionally?",
      answer:
        "clovapi translates requests and responses bidirectionally across OpenAI Chat Completions, OpenAI Responses, Anthropic Messages, and Google Gemini—including SSE streaming, tool calls, reasoning blocks, and token usage.",
    },
    {
      question: "Is any prompt or credential sent to a clovapi cloud server?",
      answer:
        "No. clovapi runs strictly on your machine and sends traffic directly to your configured upstreams. Profiles live in ~/.config/clovapi/profiles.json (%APPDATA%\\clovapi\\profiles.json on Windows), and call/system logs stay in local SQLite databases.",
    },
    {
      question: "How do I manage providers and start the gateway?",
      answer:
        "Install the CLI with npm i -g @clovapi/cli and run clovapi serve to open the embedded four-tab Web UI (Providers, Call Logs, System Logs, Settings) at http://127.0.0.1:27484, use CLI commands directly, or download the Clov API Proxy Electron desktop app for macOS or Windows.",
    },
  ],
};

export function localizedPath(pathname: string, language: AppLanguage): string {
  const path = normalizePath(pathname);
  return `/${language}${path === "/" ? "" : path}`;
}

export function hreflangUrl(siteUrl: string, pathname: string, language: AppLanguage): string {
  return `${siteUrl}${localizedPath(pathname, language)}`;
}

export function resolvePageCopy(page: SeoPageKey, language: AppLanguage): SeoCopy {
  return SEO_COPY[language][page];
}

export function pathnameForPage(page: SeoPageKey): string {
  if (page === "home") return "/";
  return `/${page}`;
}

export function buildBaseJsonLdGraph(options: {
  siteUrl: string;
  language: AppLanguage;
}): Record<string, unknown> {
  const { siteUrl, language } = options;
  const english = language === "en";
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: SITE_NAME,
        url: siteUrl,
        description: SEO_COPY[language].home.description,
        logo: `${siteUrl}/clover-light.svg`,
        sameAs: [
          GITHUB_REPO_URL,
          "https://www.npmjs.com/package/@clovapi/cli",
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: SITE_NAME,
        description: SEO_COPY[language].home.description,
        publisher: { "@id": `${siteUrl}/#organization` },
        inLanguage: ["zh-CN", "en"],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${siteUrl}/#software`,
        name: "clovapi",
        alternateName: english ? "Clov API Proxy" : "Clov API代理",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Windows, macOS, Linux",
        inLanguage: language,
        featureList: english
          ? [
              "Unified local /v1 gateway for OpenAI, Anthropic, and Gemini SDKs",
              "12+ built-in provider presets and Custom API endpoints",
              "Claude & Codex OAuth subscriptions and local Ollama integration",
              "Bidirectional protocol transcoding across Chat, Responses, Messages, and Gemini",
              "Exact provider/model routing and bare-model priority failover",
              "Local profiles.json configuration and SQLite call/system logs",
            ]
          : [
              "统一本地 /v1 网关，兼容 OpenAI、Anthropic 与 Gemini 客户端",
              "内置 12+ 供应商预设与自定义 API 接口",
              "接入 Claude / Codex 官方 OAuth 订阅与本机 Ollama",
              "OpenAI Chat、Responses、Anthropic Messages 与 Gemini 双向协议转换",
              "provider/model 精确路由与裸模型优先级故障转移",
              "本地 profiles.json 配置与 SQLite 调用/系统日志",
            ],
        offers: {
          "@type": "Offer",
          name: english ? "Open-source local unified AI API gateway" : "开源本地统一 AI API 网关",
          price: "0",
          priceCurrency: "USD",
          url: "https://www.npmjs.com/package/@clovapi/cli",
        },
        description: SEO_COPY[language].home.description,
        url: GITHUB_REPO_URL,
        downloadUrl: "https://www.npmjs.com/package/@clovapi/cli",
        screenshot: `${siteUrl}${SEO_COPY[language].home.ogImage}`,
        publisher: { "@id": `${siteUrl}/#organization` },
      },
    ],
  };
}

export function buildFaqJsonLd(options: {
  siteUrl: string;
  language: AppLanguage;
}): Record<string, unknown> {
  const { siteUrl, language } = options;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${siteUrl}/${language}/#faq`,
    inLanguage: language,
    mainEntity: FAQ_ITEMS[language].map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function buildBreadcrumbJsonLd(options: {
  siteUrl: string;
  language: AppLanguage;
  items: Array<{ name: string; pathname: string }>;
}): Record<string, unknown> {
  const { siteUrl, language, items } = options;
  const lastPath = items[items.length - 1]?.pathname ?? "/";
  const pageUrl = `${siteUrl}${localizedPath(lastPath, language)}`;

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "@id": `${pageUrl}#breadcrumb`,
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${siteUrl}${localizedPath(item.pathname, language)}`,
    })),
  };
}
