import Link from "next/link";
import { notFound } from "next/navigation";
import { LandingBackdrop } from "@/components/home/landing-backdrop";
import { StructuredData } from "@/components/structured-data";
import { isAppLanguage } from "@/i18n/config";
import { buildPageMetadata } from "@/lib/seo";
import { buildBreadcrumbJsonLd, localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL, PUBLIC_SITE_URL } from "@/lib/site";

type AboutPageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: AboutPageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) return {};
  return buildPageMetadata("about", locale);
}

export default async function AboutPage({ params }: AboutPageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) notFound();
  const english = locale === "en";
  const breadcrumb = buildBreadcrumbJsonLd({
    siteUrl: PUBLIC_SITE_URL,
    language: locale,
    items: [
      { name: english ? "Home" : "首页", pathname: "/" },
      { name: english ? "About" : "关于", pathname: "/about" },
    ],
  });

  return (
    <div className="page-wrap relative">
      <LandingBackdrop />
      <StructuredData data={breadcrumb} />
      <article className="site-container site-readable-container page-content page-content--with-bottom relative z-[1]">
        <h1
          className={
            english
              ? "text-3xl font-medium leading-[1.18] tracking-[-0.02em] text-foreground sm:text-4xl"
              : "text-3xl font-medium leading-[1.32] tracking-[0.015em] text-foreground sm:text-4xl"
          }
        >
          {english ? "About clovapi" : "关于 clovapi"}
        </h1>
        <p
          className={
            english
              ? "mt-4 text-base leading-[1.68] tracking-[-0.005em] text-muted-foreground"
              : "mt-4 text-base leading-[1.85] tracking-[0.015em] text-muted-foreground"
          }
        >
          {english
            ? "clovapi is a minimalist, lightweight, high-speed local unified AI API gateway and multi-provider manager."
            : "clovapi 是一个极简、轻量、高速的本地统一 AI API 网关与多供应商管理器。"}
        </p>

        <div className="blog-prose mt-10">
          <h2>{english ? "Why one local unified gateway" : "为什么需要统一本地网关"}</h2>
          <p>
            {english
              ? "Modern AI workflows span official API keys, third-party aggregators, OAuth coding subscriptions, and local Ollama models—each with different base URLs, auth headers, and request formats. clovapi unifies them behind http://127.0.0.1:27483/v1 (and /v1/messages, /v1beta/models/{model}:generateContent on port 27483)."
              : "日常开发往往同时用到多家官方 API、聚合平台、OAuth 订阅以及本机 Ollama 模型，不同客户端期待的协议与路径也各不相同。clovapi 将它们统一收敛在 http://127.0.0.1:27483/v1（以及 27483 端口的 /v1/messages 与 /v1beta/models/{model}:generateContent）。"}
          </p>
          <p>
            {english
              ? "Use exact provider/model IDs (such as deepseek/deepseek-chat or openrouter/anthropic/claude-sonnet-4) for deterministic routing, or bare model names to trigger priority failover across enabled backends."
              : "传入 deepseek/deepseek-chat 或 openrouter/anthropic/claude-sonnet-4 等 provider/model 前缀可精确路由到指定供应商；传入裸模型名则会按配置优先级自动故障转移。"}
          </p>

          <h2>{english ? "Bidirectional protocol bridge" : "双向协议转换引擎"}</h2>
          <p>
            {english
              ? "The Go protocol bridge translates bidirectionally across OpenAI Chat Completions, OpenAI Responses, Anthropic Messages, and Google Gemini—including SSE streaming, tool calls, reasoning blocks, and token usage."
              : "内置 Go 协议桥接器支持 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages 与 Google Gemini 四种协议之间的双向转换，完整覆盖流式 SSE、工具调用（tool calls）、推理过程与 token 用量。"}
          </p>

          <h2>{english ? "Three ways to run it" : "三种使用方式"}</h2>
          <ul>
            <li>
              {english
                ? "Electron Desktop app (Clov API Proxy) for macOS and Windows."
                : "Electron 桌面应用「Clov API代理」（macOS / Windows）。"}
            </li>
            <li>
              {english
                ? "Go CLI (@clovapi/cli) for headless automation, routing tests, and log export."
                : "Go CLI（@clovapi/cli），适合终端管理、连通性测试与日志导出。"}
            </li>
            <li>
              {english
                ? "Embedded four-tab Web UI via clovapi serve on http://127.0.0.1:27484 (Providers, Call Logs, System Logs, Settings)."
                : "通过 clovapi serve 启动的内置四栏浏览器管理界面（http://127.0.0.1:27484，包含「供应商 / 调用日志 / 系统日志 / 设置」）。"}
            </li>
          </ul>
          <p>
            <Link href={localizedPath("/blog", locale)}>
              {english ? "Read guides and articles" : "阅读技术文章与使用指引"}
            </Link>
          </p>

          <h2>{english ? "Open development & local privacy" : "开放开发与本地隐私"}</h2>
          <p>
            {english
              ? "The source code is public on GitHub. Download the latest release from clovapi.com. All profiles, API keys, OAuth tokens, and SQLite logs remain strictly on your device."
              : "clovapi 在 GitHub 公开源代码，最新版本可从 clovapi.com 下载。所有配置、API Key、OAuth 凭据与 SQLite 调用日志都只保存在你自己的设备上。"}
          </p>
          <p>
            <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">
              {english ? "View the repository on GitHub" : "在 GitHub 查看项目源码"}
            </a>
            {" · "}
            <Link href={localizedPath("/privacy", locale)}>
              {english ? "Read the privacy notice" : "阅读隐私说明"}
            </Link>
          </p>
        </div>
      </article>
    </div>
  );
}
