import { notFound } from "next/navigation";
import { LandingBackdrop } from "@/components/home/landing-backdrop";
import { StructuredData } from "@/components/structured-data";
import { isAppLanguage } from "@/i18n/config";
import { buildPageMetadata } from "@/lib/seo";
import { buildBreadcrumbJsonLd } from "@/lib/seo-data";
import { PUBLIC_SITE_URL } from "@/lib/site";

type PrivacyPageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: PrivacyPageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) return {};
  return buildPageMetadata("privacy", locale);
}

export default async function PrivacyPage({ params }: PrivacyPageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) notFound();
  const english = locale === "en";
  const breadcrumb = buildBreadcrumbJsonLd({
    siteUrl: PUBLIC_SITE_URL,
    language: locale,
    items: [
      { name: english ? "Home" : "首页", pathname: "/" },
      { name: english ? "Privacy" : "隐私", pathname: "/privacy" },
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
          {english ? "Privacy" : "隐私说明"}
        </h1>
        <p className="mt-4 text-sm text-muted-foreground">
          {english ? "Last updated: December 10, 2026" : "最后更新：2026 年 12 月 10 日"}
        </p>

        <div className="blog-prose mt-10">
          <h2>{english ? "Local-first architecture" : "本地优先架构"}</h2>
          <p>
            {english
              ? "clovapi runs entirely on your local machine as a desktop application, CLI, and localhost gateway. There is no clovapi cloud account, telemetry relay, or remote prompt proxy."
              : "clovapi 作为桌面应用、命令行工具与本机网关完全运行在你的设备上，没有云端账户系统、遥测上报或远程提示词中转服务器。"}
          </p>

          <h2>{english ? "Local configuration & SQLite logs" : "本地配置文件与 SQLite 日志"}</h2>
          <p>
            {english
              ? "Provider presets, custom base URLs, API keys, OAuth subscription sessions, and routing priorities are stored locally in ~/.config/clovapi/profiles.json (%APPDATA%\\clovapi\\profiles.json on Windows)."
              : "供应商预设、自定义地址、API Key、OAuth 订阅会话以及路由优先级保存在本机的 ~/.config/clovapi/profiles.json（Windows 为 %APPDATA%\\clovapi\\profiles.json）。"}
          </p>
          <p>
            {english
              ? "Proxy call logs and system events are persisted in local SQLite databases (call-logs.sqlite and system-logs.sqlite) under the same clovapi config directory so you can inspect or export them locally."
              : "代理调用记录与系统事件写入同一配置目录下的本地 SQLite 数据库（call-logs.sqlite 与 system-logs.sqlite），仅用于你本机排查、导出或清理。"}
          </p>

          <h2>{english ? "Upstream provider traffic" : "发往上游供应商的流量"}</h2>
          <p>
            {english
              ? "When you send a request through the local gateway, clovapi translates the protocol locally and sends the request directly from your machine to the upstream provider you configured. That upstream provider's privacy policy and terms apply."
              : "通过本地网关发起调用时，clovapi 仅在本机完成协议转换，并直接向你配置的上游供应商发送请求；相关数据适用该上游供应商的隐私政策与服务条款。"}
          </p>

          <h2>{english ? "Static website & downloads" : "静态官网与安装包下载"}</h2>
          <p>
            {english
              ? "The clovapi.com website is a static site. Standard CDN/edge delivery may process ordinary HTTP metadata such as IP address, user agent, requested URL, and timestamps for delivery and abuse protection. Browser preferences such as theme mode are stored locally in your browser."
              : "clovapi.com 为纯静态站点。CDN 与下载分发节点可能为了内容交付与防护处理常规 HTTP 元数据（如 IP 地址、User-Agent、请求路径与时间戳）。明暗主题等界面偏好仅保存在你的浏览器本地。"}
          </p>

          <h2>{english ? "Questions and changes" : "问题与更新"}</h2>
          <p>
            {english
              ? "Questions and corrections can be raised in the public GitHub repository. Material changes to this notice will update the date above."
              : "如有疑问或建议，欢迎在公开 GitHub 仓库提交 Issue。本说明如有更新，将同步修改上方更新日期。"}
          </p>
        </div>
      </article>
    </div>
  );
}
