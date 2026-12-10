"use client";

import { useTranslation } from "react-i18next";
import styles from "@/app/page.module.css";

const UPSTREAM_PRESET_ICONS = [
  { name: "OpenAI", src: "/vendor-icons/openai.svg" },
  { name: "Anthropic", src: "/vendor-icons/anthropic.svg" },
  { name: "Gemini", src: "/vendor-icons/google.svg" },
  { name: "DeepSeek", src: "/vendor-icons/deepseek.svg" },
  { name: "Kimi", src: "/vendor-icons/moonshotai.svg" },
  { name: "Zhipu GLM", src: "/vendor-icons/zhipuai.svg" },
  { name: "Volcengine Ark", src: "/vendor-icons/bytedance-seed.svg" },
  { name: "Qwen", src: "/vendor-icons/alibaba.svg" },
  { name: "OpenRouter", src: "/vendor-icons/openrouter.svg" },
  { name: "SiliconFlow", src: "/vendor-icons/siliconflow.svg" },
  { name: "Groq", src: "/vendor-icons/groq.svg" },
  { name: "xAI", src: "/vendor-icons/xai.svg" },
] as const;

const AGENT_CLIENTS = [
  { id: "cursor", name: "Cursor", icon: "/vendor-icons/cursor.svg", endpoint: "/v1" },
  { id: "claude-code", name: "Claude Code", icon: "/vendor-icons/anthropic.svg", endpoint: "/v1/messages" },
  { id: "codex", name: "Codex", icon: "/vendor-icons/openai.svg", endpoint: "/v1/responses" },
  { id: "opencode", name: "OpenCode", icon: "/vendor-icons/opencode.svg", endpoint: "/v1" },
  { id: "kilo", name: "Kilo Code", icon: "/vendor-icons/kilo.svg", endpoint: "/v1" },
  { id: "copilot", name: "GitHub Copilot", icon: "/vendor-icons/github-copilot.svg", endpoint: "/v1" },
  { id: "vercel-sdk", name: "Vercel AI / Any SDK", icon: "/vendor-icons/vercel.svg", endpoint: "/v1 · /v1beta" },
] as const;

function ConvergeConnector() {
  return (
    <div className="flex items-center justify-center" aria-hidden>
      <svg
        viewBox="0 0 48 160"
        className="hidden h-40 w-10 text-foreground/25 lg:block"
        fill="none"
      >
        <path d="M 0 28 C 22 28, 20 80, 44 80" stroke="currentColor" strokeWidth="1.25" />
        <path d="M 0 80 H 44" stroke="currentColor" strokeWidth="1.25" />
        <path d="M 0 132 C 22 132, 20 80, 44 80" stroke="currentColor" strokeWidth="1.25" />
        <circle cx="2" cy="28" r="2" fill="currentColor" />
        <circle cx="2" cy="80" r="2" fill="currentColor" />
        <circle cx="2" cy="132" r="2" fill="currentColor" />
        <path d="M 39 75.5 45 80 39 84.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <svg
        viewBox="0 0 120 32"
        className="h-7 w-24 text-foreground/25 lg:hidden"
        fill="none"
      >
        <path d="M 20 0 C 20 16, 60 12, 60 28" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 60 0 V 28" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 100 0 C 100 16, 60 12, 60 28" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 55.5 23.5 60 29 64.5 23.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function DivergeConnector() {
  return (
    <div className="flex items-center justify-center" aria-hidden>
      <svg
        viewBox="0 0 48 160"
        className="hidden h-40 w-10 text-foreground/25 lg:block"
        fill="none"
      >
        <path d="M 4 80 C 28 80, 26 28, 46 28" stroke="currentColor" strokeWidth="1.25" />
        <path d="M 4 80 H 46" stroke="currentColor" strokeWidth="1.25" />
        <path d="M 4 80 C 28 80, 26 132, 46 132" stroke="currentColor" strokeWidth="1.25" />
        <circle cx="3" cy="80" r="2" fill="currentColor" />
        <path d="M 41 24 46.5 28 41 32" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M 41 76 46.5 80 41 84" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M 41 128 46.5 132 41 136" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <svg
        viewBox="0 0 120 32"
        className="h-7 w-24 text-foreground/25 lg:hidden"
        fill="none"
      >
        <path d="M 60 2 C 60 18, 20 14, 20 29" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 60 2 V 29" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 60 2 C 60 18, 100 14, 100 29" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 55.5 24 60 29.5 64.5 24" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function HomeArchitecture() {
  const { i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  return (
    <section id="architecture" className="relative z-[1] px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-6xl">
        <h2
          className={
            english
              ? "text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-foreground sm:text-[1.95rem]"
              : "text-2xl font-medium leading-[1.38] tracking-[0.015em] text-foreground sm:text-[1.95rem]"
          }
        >
          {english ? "Multiple upstreams, one local gateway" : "多路模型供给，汇入一个本地入口"}
        </h2>
        <p
          className={
            english
              ? "mt-3 max-w-2xl text-sm leading-[1.68] tracking-[-0.005em] text-muted-foreground sm:text-base"
              : "mt-3 max-w-2xl text-sm leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-base"
          }
        >
          {english
            ? "Route deterministically with provider/model, or pass a bare model ID for automatic priority failover. Every request is routed and logged locally."
            : "通过 provider/model 精确指定上游，或直接传裸模型名按优先级自动故障转移。所有路由调度与请求日志均在本地完成。"}
        </p>

        <div className="mt-10 grid grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,1.02fr)_auto_minmax(0,1.16fr)_auto_minmax(0,0.94fr)] lg:gap-1.5">
          {/* Column 1: Upstreams */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-border/75 bg-card p-5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {english ? "12+ Presets & Custom APIs" : "12+ 内置预设与自定义 API"}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {english
                  ? "OpenAI, Anthropic, Gemini, DeepSeek, Kimi, Zhipu GLM, Volcengine Ark, Qwen, OpenRouter, SiliconFlow, Groq, xAI"
                  : "OpenAI、Anthropic、Gemini、DeepSeek、Kimi、智谱 GLM、火山方舟、Qwen、OpenRouter、SiliconFlow、Groq、xAI"}
              </p>
              <div className="mt-4 grid grid-cols-6 gap-2">
                {UPSTREAM_PRESET_ICONS.map((item) => (
                  <div
                    key={item.name}
                    title={item.name}
                    className="flex h-10 items-center justify-center rounded-md border border-border/60 bg-background p-1.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.src}
                      alt={item.name}
                      className={`${styles.providerIcon} !h-4 !w-4`}
                      loading="lazy"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-3.5 text-xs">
              <div className="rounded-md border border-border/60 bg-background px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/vendor-icons/anthropic.svg" alt="" className={`${styles.providerIcon} !h-3.5 !w-3.5`} loading="lazy" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/vendor-icons/openai.svg" alt="" className={`${styles.providerIcon} !h-3.5 !w-3.5`} loading="lazy" />
                  <p className="font-medium text-foreground">{english ? "OAuth" : "OAuth 订阅"}</p>
                </div>
                <p className="mt-1 text-[0.75rem] text-muted-foreground">Claude · Codex</p>
              </div>
              <div className="rounded-md border border-border/60 bg-background px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/vendor-icons/ollama-cloud.svg" alt="" className={`${styles.providerIcon} !h-3.5 !w-3.5`} loading="lazy" />
                  <p className="font-medium text-foreground">{english ? "Local" : "本机运行"}</p>
                </div>
                <p className="mt-1 text-[0.75rem] text-muted-foreground">Ollama · 11434</p>
              </div>
            </div>
          </div>

          <ConvergeConnector />

          {/* Column 2: Centerpiece Architectural Hub (hairline border only, rich internal topology) */}
          <div
            className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-border/75 bg-card p-5 sm:p-6"
            style={{
              backgroundImage:
                "radial-gradient(color-mix(in srgb, var(--foreground) 11%, transparent) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
          >
            <div className="relative z-[1] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 items-center justify-center rounded-lg border border-border/75 bg-background">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/clover-light.svg" alt="" className={`${styles.providerIcon} !h-4 !w-4`} />
                </span>
                <div>
                  <span className="block text-xs font-semibold tracking-tight text-foreground">clovapi</span>
                  <span className="block font-mono text-[0.7rem] text-muted-foreground">
                    127.0.0.1:27483
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/75 bg-background px-2.5 py-1 text-[0.6875rem] font-medium text-muted-foreground">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                {english ? "Localhost" : "本机常驻"}
              </span>
            </div>

            {/* Central converging visual */}
            <div className="relative z-[1] my-5 flex flex-col items-center">
              <div className="flex w-full items-center justify-between gap-1.5 text-center font-mono text-[0.6875rem] text-muted-foreground">
                <span className="flex-1 rounded-md border border-border/70 bg-background/95 px-2 py-1.5 text-foreground">
                  /v1/chat
                </span>
                <span className="flex-1 rounded-md border border-border/70 bg-background/95 px-2 py-1.5 text-foreground">
                  /v1/responses
                </span>
                <span className="flex-1 rounded-md border border-border/70 bg-background/95 px-2 py-1.5 text-foreground">
                  /v1/messages
                </span>
              </div>

              <svg
                viewBox="0 0 260 52"
                className="h-12 w-full text-foreground/20"
                fill="none"
                aria-hidden
              >
                <path d="M 42 0 V 18 Q 42 26 52 26 H 130" stroke="currentColor" strokeWidth="1.2" />
                <path d="M 130 0 V 52" stroke="currentColor" strokeWidth="1.2" />
                <path d="M 218 0 V 18 Q 218 26 208 26 H 130" stroke="currentColor" strokeWidth="1.2" />
                <circle cx="130" cy="26" r="14" fill="var(--background)" stroke="var(--border)" strokeWidth="1.2" />
              </svg>

              <div className="-mt-9 mb-2 flex size-9 items-center justify-center rounded-full bg-foreground text-background">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/clover.svg" alt="" className="size-4 dark:invert" />
              </div>

              <p className="font-mono text-sm font-medium tracking-tight text-foreground">
                http://127.0.0.1:27483/v1
              </p>
            </div>

            {/* Routing & Local store summary */}
            <div className="relative z-[1] grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md border border-border/75 bg-background/95 px-3 py-2.5">
                <span className="block font-mono text-[0.7rem] font-medium text-foreground">provider/model</span>
                <span className="mt-0.5 block text-[0.7rem] text-muted-foreground">
                  {english ? "Exact routing" : "精确路由"}
                </span>
              </div>
              <div className="rounded-md border border-border/75 bg-background/95 px-3 py-2.5">
                <span className="block font-mono text-[0.7rem] font-medium text-foreground">bare model</span>
                <span className="mt-0.5 block text-[0.7rem] text-muted-foreground">
                  {english ? "Priority failover" : "优先级故障转移"}
                </span>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-md border border-border/75 bg-background/95 px-3 py-2 font-mono text-[0.7rem] text-muted-foreground">
                <span>profiles.json</span>
                <span>SQLite · call-logs</span>
              </div>
            </div>
          </div>

          <DivergeConnector />

          {/* Column 3: Clients & Agents with vendor icons */}
          <div className="flex flex-col justify-between rounded-xl border border-border/75 bg-card p-5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {english ? "Apps & Coding Agents" : "客户端与编程 Agent"}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {english
                  ? "Point your tools at one stable localhost endpoint."
                  : "所有工具只需指向同一个稳定的本地地址。"}
              </p>
            </div>

            <ul className="mt-4 space-y-2 text-xs">
              {AGENT_CLIENTS.map((client) => (
                <li
                  key={client.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background px-3 py-2 font-medium text-foreground"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={client.icon}
                      alt=""
                      className={`${styles.providerIcon} !h-4 !w-4`}
                      loading="lazy"
                    />
                    <span className="truncate">{client.name}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[0.6875rem] text-muted-foreground">
                    {client.endpoint}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
