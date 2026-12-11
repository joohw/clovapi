import type { AppLanguage } from "@/i18n/config";
import { normalizePath, SITE_NAME } from "@/lib/site";

export type SeoPageKey = "home" | "models" | "skill" | "blog" | "about" | "privacy";
export type FaqItem = { question: string; answer: string };

type SeoCopy = {
  title: string;
  description: string;
  ogImage: string;
};

export const SEO_COPY: Record<AppLanguage, Record<SeoPageKey, SeoCopy>> = {
  "zh-CN": {
    home: {
      title: "clovapi · 本地统一 AI API 网关与多供应商管理器",
      description:
        "极简轻量的本地统一 AI API 网关：聚合 12+ 预设与自定义 API、Claude / Codex OAuth 订阅及本地 Ollama，提供双向协议转换、provider/model 路由与优先级故障转移。",
      ogImage: "/use-case-zh.png",
    },
    models: {
      title: "预设与模型 · clovapi",
      description:
        "查看 clovapi 内置的 12 个供应商预设、自定义 API、Claude / Codex OAuth 订阅与本地 Ollama 集成示例及统一 /v1 调用方式。",
      ogImage: "/use-case-zh.png",
    },
    skill: {
      title: "Skill · clovapi",
      description:
        "给 AI 助手使用的 clovapi skill，说明本地统一网关 http://127.0.0.1:27483/v1 的路由、协议转换与 CLI 管理命令。",
      ogImage: "/use-case-zh.png",
    },
    blog: {
      title: "博客 · clovapi",
      description: "教程和博客文章，涵盖本地统一 AI API 网关、订阅接入、协议转换和调用调试。",
      ogImage: "/use-case-zh.png",
    },
    about: {
      title: "关于 clovapi",
      description:
        "了解 clovapi 如何作为本地统一 AI API 网关聚合多供应商、执行双向协议转换，并保持配置文件与 SQLite 日志完全留在本地。",
      ogImage: "/use-case-zh.png",
    },
    privacy: {
      title: "隐私说明 · clovapi",
      description: "clovapi 的本地优先隐私架构：profiles.json 配置、SQLite 日志与直接上游路由边界说明。",
      ogImage: "/use-case-zh.png",
    },
  },
  en: {
    home: {
      title: "clovapi · Local unified AI API gateway & multi-provider manager",
      description:
        "A minimalist, lightweight, high-speed local unified AI API gateway aggregating 12+ presets, custom APIs, Claude / Codex OAuth subscriptions, and local Ollama with bidirectional transcoding and priority failover.",
      ogImage: "/use-case-en.png",
    },
    models: {
      title: "Providers & Models · clovapi",
      description:
        "Browse clovapi built-in provider presets, custom APIs, Claude / Codex OAuth subscriptions, and local Ollama examples with unified /v1 snippets.",
      ogImage: "/use-case-en.png",
    },
    skill: {
      title: "Skill · clovapi",
      description:
        "A clovapi skill for AI assistants covering the local unified gateway at http://127.0.0.1:27483/v1, protocol transcoding, and CLI workflows.",
      ogImage: "/use-case-en.png",
    },
    blog: {
      title: "Articles · clovapi",
      description:
        "Tutorials and posts on local unified AI API gateways, subscription access, protocol transcoding, and call debugging.",
      ogImage: "/use-case-en.png",
    },
    about: {
      title: "About clovapi",
      description:
        "Learn how clovapi aggregates providers behind a local unified gateway, translates protocols bidirectionally, and keeps profiles and SQLite logs on your machine.",
      ogImage: "/use-case-en.png",
    },
    privacy: {
      title: "Privacy · clovapi",
      description:
        "How clovapi keeps profiles.json, credentials, OAuth tokens, and SQLite request logs strictly on your local machine.",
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
          "https://github.com/joohw/clovapi",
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
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Windows, macOS, Linux",
        offers: {
          "@type": "Offer",
          name: language === "zh-CN" ? "开源本地统一 AI API 网关" : "Open-source local unified AI API gateway",
          price: "0",
          priceCurrency: "USD",
          url: "https://www.npmjs.com/package/@clovapi/cli",
        },
        description: language === "zh-CN"
          ? "极简轻量的本地统一 AI API 网关与多供应商管理器，支持 12+ 预设、Claude / Codex OAuth 订阅、本地 Ollama、双向协议转换与优先级故障转移。"
          : "A minimalist, lightweight local unified AI API gateway and multi-provider manager supporting 12+ presets, Claude / Codex OAuth subscriptions, local Ollama, bidirectional protocol transcoding, and priority failover.",
        url: "https://github.com/joohw/clovapi",
        downloadUrl: "https://www.npmjs.com/package/@clovapi/cli",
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
    "@id": `${siteUrl}/#faq`,
    mainEntity: FAQ_ITEMS[language].map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}
