"use client";

import Link from "next/link";
import { useState } from "react";
import { FaApple, FaWindows } from "react-icons/fa";
import { ArrowUpRight, Check, Copy, Terminal } from "lucide-react";
import type { AppLanguage } from "@/i18n/config";
import { getDesktopDownloadUrls } from "@/lib/downloads";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";

export function PlatformConsole({ language }: { language: AppLanguage }) {
  const english = language === "en";
  const tr = (zh: string, en: string) => (english ? en : zh);
  const { mac, windows } = getDesktopDownloadUrls();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="page-wrap relative">
      <div className="site-container page-content page-content--with-bottom relative z-[1]">
        <div className="max-w-3xl">
          <h1 className="text-3xl font-medium tracking-[0.01em] text-foreground sm:text-4xl">
            {tr("本地管理控制台与桌面客户端", "Local Web UI & Desktop App")}
          </h1>
          <p className="mt-4 text-base leading-[1.85] tracking-[0.015em] text-muted-foreground">
            {tr(
              "clovapi 完全在你的本机运行，无需登录云端账号。通过 CLI 启动内置浏览器管理界面，或下载 Electron 桌面应用「Clov API代理」管理供应商、OAuth 订阅与实时日志。",
              "clovapi runs 100% locally with no cloud account or sign-in required. Launch the embedded browser Web UI from the CLI or download the Clov API代理 Electron desktop app.",
            )}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Card 1: Embedded Web UI via CLI */}
          <section className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-6 sm:p-8">
            <div>
              <div className="flex items-center gap-2.5 text-foreground">
                <Terminal className="size-5" aria-hidden />
                <h2 className="text-xl font-medium tracking-[0.005em]">
                  {tr("方式一：启动内置 Web UI", "Option 1: Launch Embedded Web UI")}
                </h2>
              </div>
              <p className="mt-3 text-sm leading-[1.85] text-muted-foreground">
                {tr(
                  "Go 二进制内置了完整管理界面。安装 CLI 后执行 clovapi serve，即可在本地浏览器打开管理台并自动拉起网关。",
                  "The Go binary ships the full management UI embedded inside it. Install the CLI and run clovapi serve to open the local dashboard and gateway.",
                )}
              </p>

              <div className="mt-6 space-y-3">
                <div className="rounded-lg border border-border/80 bg-background p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{tr("1. 安装 CLI（需 Node.js 18+）", "1. Install CLI (Node.js 18+)")}</span>
                    <button
                      type="button"
                      onClick={() => void copy("npm i -g @clovapi/cli", "install")}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-foreground hover:bg-muted"
                    >
                      {copiedKey === "install" ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                      <span>{copiedKey === "install" ? tr("已复制", "Copied") : tr("复制", "Copy")}</span>
                    </button>
                  </div>
                  <code className="mt-1.5 block font-mono text-sm text-foreground">
                    npm i -g @clovapi/cli
                  </code>
                </div>

                <div className="rounded-lg border border-border/80 bg-background p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{tr("2. 启动内置 Web UI 与网关", "2. Start Web UI & gateway")}</span>
                    <button
                      type="button"
                      onClick={() => void copy("clovapi serve", "serve")}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-foreground hover:bg-muted"
                    >
                      {copiedKey === "serve" ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                      <span>{copiedKey === "serve" ? tr("已复制", "Copied") : tr("复制", "Copy")}</span>
                    </button>
                  </div>
                  <code className="mt-1.5 block font-mono text-sm text-foreground">
                    clovapi serve
                  </code>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border/70 pt-5">
              <a
                href="http://127.0.0.1:27484"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-foreground/85"
              >
                {tr("打开 http://127.0.0.1:27484", "Open http://127.0.0.1:27484")}
                <ArrowUpRight className="size-4" aria-hidden />
              </a>
              <span className="text-xs text-muted-foreground">
                {tr("支持 --port 自定义端口 / --no-proxy 仅开管理台", "Supports --port and --no-proxy flags")}
              </span>
            </div>
          </section>

          {/* Card 2: Electron Desktop App */}
          <section className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-6 sm:p-8">
            <div>
              <h2 className="text-xl font-medium tracking-[0.005em] text-foreground">
                {tr("方式二：下载 Electron 桌面端「Clov API代理」", "Option 2: Clov API代理 Desktop App")}
              </h2>
              <p className="mt-3 text-sm leading-[1.85] text-muted-foreground">
                {tr(
                  "开箱即用的桌面应用，内置系统托盘、供应商预设向导、Claude / Codex OAuth 登录、优先级拖拽排序与 SQLite 实时请求日志面板。",
                  "A standalone desktop application with tray status, provider preset setup, Claude / Codex OAuth sign-in, priority ordering, and a live SQLite call log inspector.",
                )}
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href={mac}
                  download
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/85"
                >
                  <FaApple className="size-4 shrink-0" aria-hidden />
                  {tr("下载 macOS 版 (.dmg)", "Download macOS (.dmg)")}
                </a>
                <a
                  href={windows}
                  download
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-border bg-background px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70"
                >
                  <FaWindows className="size-4 shrink-0" aria-hidden />
                  {tr("下载 Windows 版 (.exe)", "Download Windows (.exe)")}
                </a>
              </div>
            </div>

            <div className="mt-6 border-t border-border/70 pt-5 text-sm text-muted-foreground">
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                <Link href={localizedPath("/docs/quick-start", language)} className="text-foreground underline underline-offset-4 hover:opacity-80">
                  {tr("阅读快速开始文档", "Read quick start guide")}
                </Link>
                <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4 hover:opacity-80">
                  {tr("查看 GitHub Releases", "GitHub Releases")}
                </a>
              </div>
            </div>
          </section>
        </div>

        {/* Local endpoints & paths reference */}
        <section className="mt-8 rounded-xl border border-border/80 bg-card p-6 sm:p-8">
          <h2 className="text-lg font-medium text-foreground">
            {tr("本地端口与数据路径速查", "Local ports & storage reference")}
          </h2>
          <dl className="mt-5 grid grid-cols-1 gap-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">{tr("统一网关 (OpenAI)", "Unified Gateway (OpenAI)")}</dt>
              <dd className="mt-1.5 font-mono text-foreground">http://127.0.0.1:27483/v1</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{tr("Anthropic / Gemini", "Anthropic / Gemini")}</dt>
              <dd className="mt-1.5 font-mono text-foreground">http://127.0.0.1:27483</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{tr("内置 Web 管理台", "Embedded Web UI")}</dt>
              <dd className="mt-1.5 font-mono text-foreground">http://127.0.0.1:27484</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{tr("profiles.json 配置", "Profiles Config")}</dt>
              <dd className="mt-1.5 break-all font-mono text-xs text-foreground">
                ~/.config/clovapi/profiles.json
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
