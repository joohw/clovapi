"use client";

import Link from "next/link";
import { useState } from "react";
import { FaApple, FaWindows } from "react-icons/fa";
import { ArrowUpRight, Check, Copy, Terminal } from "lucide-react";
import { useToast } from "@/components/ui/toast-provider";
import type { AppLanguage } from "@/i18n/config";
import { getDesktopDownloadUrls } from "@/lib/downloads";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";

type ConsoleTab = "providers" | "call-logs" | "system-logs" | "settings";

const PREVIEW_PROVIDERS = [
  {
    id: "deepseek",
    label: "DeepSeek",
    kind: "Preset · OpenAI Chat",
    priority: "#1",
    models: ["deepseek-chat", "deepseek-reasoner"],
    status: "ready",
  },
  {
    id: "codex",
    label: "Codex Subscription",
    kind: "OAuth · OpenAI Responses",
    priority: "#2",
    models: ["gpt-5.4", "gpt-5.3-codex"],
    status: "ready",
  },
  {
    id: "claude-code",
    label: "Claude Subscription",
    kind: "OAuth · Anthropic Messages",
    priority: "#3",
    models: ["claude-sonnet-4-5", "claude-opus-4-1"],
    status: "ready",
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    kind: "Local · 127.0.0.1:11434",
    priority: "#4",
    models: ["qwen3:8b", "deepseek-r1:14b"],
    status: "ready",
  },
] as const;

const PREVIEW_CALL_LOGS = [
  {
    id: "call_98a1f",
    time: "16:08:12",
    inbound: "Anthropic /v1/messages",
    route: "deepseek/deepseek-chat",
    upstream: "OpenAI Chat (200)",
    latency: "420ms",
    tokens: "1,284",
    note: "Transcoded Messages -> Chat Completions · SSE streamed",
  },
  {
    id: "call_98a0c",
    time: "16:06:45",
    inbound: "OpenAI /v1/chat/completions",
    route: "codex/gpt-5.4",
    upstream: "Responses (200)",
    latency: "610ms",
    tokens: "2,041",
    note: "Transcoded Chat -> Responses · tool calls mapped",
  },
  {
    id: "call_989f3",
    time: "16:04:09",
    inbound: "Gemini /v1beta/models/...:generateContent",
    route: "claude-sonnet-4-5",
    upstream: "Failover #3 (200)",
    latency: "790ms",
    tokens: "940",
    note: "Bare model failover resolved claude-code/claude-sonnet-4-5",
  },
] as const;

const PREVIEW_SYSTEM_LOGS = [
  { at: "16:02:10", stream: "proxy", message: "unified gateway listening on http://127.0.0.1:27483" },
  { at: "16:02:11", stream: "webadmin", message: "embedded console listening on http://127.0.0.1:27484" },
  { at: "16:03:04", stream: "profiles", message: "saved 4 enabled backends to profiles.json" },
  { at: "16:04:08", stream: "failover", message: "bare model claude-sonnet-4-5 switched to claude-code (#3)" },
] as const;

export function PlatformConsole({ language }: { language: AppLanguage }) {
  const english = language === "en";
  const tr = (zh: string, en: string) => (english ? en : zh);
  const { showSuccess, showError } = useToast();
  const { mac, windows } = getDesktopDownloadUrls();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ConsoleTab>("providers");
  const [selectedCallId, setSelectedCallId] = useState<string>(PREVIEW_CALL_LOGS[0].id);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showSuccess(tr("已复制到剪贴板", "Copied to clipboard"));
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      showError(tr("复制失败", "Copy failed"));
    }
  }

  const selectedCall =
    PREVIEW_CALL_LOGS.find((item) => item.id === selectedCallId) ?? PREVIEW_CALL_LOGS[0];

  const storageRefItems = [
    {
      key: "gateway-openai",
      label: tr("统一网关 (OpenAI)", "Unified Gateway (OpenAI)"),
      value: "http://127.0.0.1:27483/v1",
      monoClass: "text-sm",
    },
    {
      key: "gateway-other",
      label: "Anthropic / Gemini",
      value: "http://127.0.0.1:27483",
      monoClass: "text-sm",
    },
    {
      key: "webui",
      label: tr("内置 Web 管理台", "Embedded Web UI"),
      value: "http://127.0.0.1:27484",
      monoClass: "text-sm",
    },
    {
      key: "profiles-path",
      label: tr("profiles.json 配置", "Profiles Config"),
      value: "~/.config/clovapi/profiles.json",
      monoClass: "text-xs break-all",
    },
  ] as const;

  return (
    <div className="page-wrap relative">
      <div className="site-container page-content page-content--with-bottom relative z-[1]">
        <div className="max-w-3xl">
          <h1
            className={
              english
                ? "text-3xl font-medium leading-[1.18] tracking-[-0.02em] text-foreground sm:text-4xl"
                : "text-3xl font-medium leading-[1.32] tracking-[0.015em] text-foreground sm:text-4xl"
            }
          >
            {tr("本地管理控制台与桌面客户端", "Local Web UI & Desktop App")}
          </h1>
          <p
            className={
              english
                ? "mt-4 text-base leading-[1.68] tracking-[-0.005em] text-muted-foreground"
                : "mt-4 text-base leading-[1.85] tracking-[0.015em] text-muted-foreground"
            }
          >
            {tr(
              "clovapi 完全在你的本机运行，无需登录云端账号。通过 CLI 启动四栏式内置浏览器管理界面，或下载 Electron 桌面应用「Clov API代理」管理供应商、OAuth 订阅与 SQLite 实时日志。",
              "clovapi runs 100% locally with no cloud account or sign-in required. Launch the four-tab embedded browser Web UI from the CLI or download the Clov API Proxy Electron desktop app.",
            )}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-6 sm:p-8">
            <div>
              <div className="flex items-center gap-2.5 text-foreground">
                <Terminal className="size-5" aria-hidden />
                <h2 className="text-xl font-medium tracking-[0.005em]">
                  {tr("方式一：启动内置 Web UI", "Option 1: Launch Embedded Web UI")}
                </h2>
              </div>
              <p className="mt-3 text-sm leading-[1.82] text-muted-foreground">
                {tr(
                  "Go 二进制内置了「供应商 / 调用日志 / 系统日志 / 设置」四栏管理界面。安装 CLI 后执行 clovapi serve，即可在本地浏览器打开管理台并自动拉起网关。",
                  "The Go binary ships the embedded four-tab UI (Providers, Call Logs, System Logs, Settings). Install the CLI and run clovapi serve to open the local dashboard and gateway.",
                )}
              </p>

              <div className="mt-6 space-y-3">
                <div className="rounded-lg border border-border/80 bg-background p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{tr("1. 安装 CLI（需 Node.js 18+）", "1. Install CLI (Node.js 18+)")}</span>
                    <button
                      type="button"
                      onClick={() => void copy("npm i -g @clovapi/cli", "install")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-foreground hover:bg-muted"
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
                      className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-foreground hover:bg-muted"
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

          <section className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-6 sm:p-8">
            <div>
              <h2 className="text-xl font-medium tracking-[0.005em] text-foreground">
                {tr("方式二：下载 Electron 桌面端「Clov API代理」", "Option 2: Clov API Proxy Desktop App")}
              </h2>
              <p className="mt-3 text-sm leading-[1.82] text-muted-foreground">
                {tr(
                  "开箱即用的桌面应用，内置系统托盘、供应商预设向导、Claude / Codex OAuth 登录、优先级排序与 SQLite 调用 / 系统日志面板。",
                  "A standalone desktop application with system tray status, provider presets, Claude / Codex OAuth sign-in, priority ordering, and local SQLite call/system log panels.",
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

        {/* Interactive offline preview of the 4-tab embedded Web UI */}
        <section className="mt-8 overflow-hidden rounded-xl border border-border/80 bg-card">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/80 bg-muted/35 px-5 py-3.5 sm:px-6">
            <div>
              <h2 className="text-base font-medium text-foreground">
                {tr("内置 Web 控制台界面预览（四栏结构）", "Embedded Web UI Preview (4-Tab Workspace)")}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {tr(
                  "离线静态演示视图，对应本机 http://127.0.0.1:27484 实际提供的四栏界面。",
                  "Static offline preview mirroring the four views served locally at http://127.0.0.1:27484.",
                )}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={tr("控制台栏位", "Console tabs")}>
              {(
                [
                  { id: "providers", label: tr("供应商", "Providers") },
                  { id: "call-logs", label: tr("调用日志", "Call Logs") },
                  { id: "system-logs", label: tr("系统日志", "System Logs") },
                  { id: "settings", label: tr("设置", "Settings") },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={
                      active
                        ? "cursor-pointer rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background"
                        : "cursor-pointer rounded-md border border-border/70 bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {activeTab === "providers" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {PREVIEW_PROVIDERS.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-3 rounded-lg border border-border/70 bg-background p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                            <span className="text-sm font-medium text-foreground">{item.label}</span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{item.kind}</p>
                        </div>
                        <span className="rounded border border-border/70 px-2 py-0.5 font-mono text-[0.7rem] text-muted-foreground">
                          {item.priority}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {item.models.map((m) => (
                          <code
                            key={m}
                            className="rounded border border-border/60 bg-muted/40 px-2 py-0.5 font-mono text-[0.7rem] text-foreground"
                          >
                            {item.id}/{m}
                          </code>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {activeTab === "call-logs" ? (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-lg border border-border/70 bg-background">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border/70 text-muted-foreground">
                        <th className="whitespace-nowrap px-3 py-2.5 font-medium">ID</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-medium">{tr("入站协议", "Inbound")}</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-medium">{tr("目标路由", "Route")}</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-medium">{tr("上游", "Upstream")}</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-medium">{tr("耗时", "Latency")}</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-medium">Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {PREVIEW_CALL_LOGS.map((row) => {
                        const selected = row.id === selectedCall.id;
                        return (
                          <tr
                            key={row.id}
                            onClick={() => setSelectedCallId(row.id)}
                            className={
                              selected
                                ? "cursor-pointer bg-muted/60"
                                : "cursor-pointer hover:bg-muted/30"
                            }
                          >
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono text-foreground">{row.id}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{row.inbound}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono text-foreground">{row.route}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{row.upstream}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono text-muted-foreground">{row.latency}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono text-muted-foreground">{row.tokens}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="rounded-lg border border-border/70 bg-background px-4 py-3 text-xs text-muted-foreground">
                  <span className="font-mono text-foreground">{selectedCall.id}</span>
                  {" · "}
                  <span>{selectedCall.time}</span>
                  {" · "}
                  <span>{selectedCall.note}</span>
                </div>
              </div>
            ) : null}

            {activeTab === "system-logs" ? (
              <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-background font-mono text-xs">
                {PREVIEW_SYSTEM_LOGS.map((entry) => (
                  <div key={`${entry.at}-${entry.stream}`} className="flex flex-wrap items-baseline gap-3 px-4 py-2.5">
                    <span className="text-muted-foreground">{entry.at}</span>
                    <span className="rounded border border-border/70 px-1.5 py-0.5 text-[0.6875rem] text-foreground">
                      {entry.stream}
                    </span>
                    <span className="text-muted-foreground">{entry.message}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {activeTab === "settings" ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-border/70 bg-background p-4 text-xs">
                  <p className="font-medium text-foreground">
                    {tr("网关与控制台端口", "Gateway & Web UI Ports")}
                  </p>
                  <div className="mt-3 space-y-2 text-muted-foreground">
                    <div className="flex items-center justify-between">
                      <span>{tr("统一本地网关", "Unified Gateway")}</span>
                      <code className="font-mono text-foreground">127.0.0.1:27483</code>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{tr("管理控制台", "Embedded Web UI")}</span>
                      <code className="font-mono text-foreground">127.0.0.1:27484</code>
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-background p-4 text-xs">
                  <p className="font-medium text-foreground">
                    {tr("常用 CLI 运维命令", "Useful CLI Commands")}
                  </p>
                  <div className="mt-3 space-y-2">
                    <button
                      type="button"
                      onClick={() => void copy("clovapi proxy status --json", "cli-status")}
                      className="flex w-full cursor-pointer items-center justify-between rounded border border-border/70 px-2.5 py-1.5 font-mono text-foreground hover:bg-muted/60"
                    >
                      <span>clovapi proxy status --json</span>
                      {copiedKey === "cli-status" ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5 text-muted-foreground" aria-hidden />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copy("clovapi proxy logs export --out call-logs.jsonl", "cli-export")}
                      className="flex w-full cursor-pointer items-center justify-between rounded border border-border/70 px-2.5 py-1.5 font-mono text-foreground hover:bg-muted/60"
                    >
                      <span>clovapi proxy logs export --out call-logs.jsonl</span>
                      {copiedKey === "cli-export" ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5 text-muted-foreground" aria-hidden />}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Local endpoints & paths reference */}
        <section className="mt-8 rounded-xl border border-border/80 bg-card p-6 sm:p-8">
          <h2 className="text-lg font-medium text-foreground">
            {tr("本地端口与数据路径速查", "Local ports & storage reference")}
          </h2>
          <dl className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {storageRefItems.map((item) => (
              <div key={item.key} className="rounded-lg border border-border/70 bg-background p-3.5">
                <dt className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{item.label}</span>
                  <button
                    type="button"
                    onClick={() => void copy(item.value, item.key)}
                    aria-label={tr(`复制 ${item.label}`, `Copy ${item.label}`)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[0.6875rem] text-foreground hover:bg-muted"
                  >
                    {copiedKey === item.key ? <Check className="size-3" aria-hidden /> : <Copy className="size-3 text-muted-foreground" aria-hidden />}
                  </button>
                </dt>
                <dd className={`mt-1.5 font-mono text-foreground ${item.monoClass}`}>
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
