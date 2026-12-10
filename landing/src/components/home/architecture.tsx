"use client";

import { useTranslation } from "react-i18next";
import { Reveal } from "@/components/home/reveal";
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
  { id: "vercel-sdk", name: "Vercel AI / SDK", icon: "/vendor-icons/vercel.svg", endpoint: "/v1 · /v1beta" },
] as const;

export function HomeArchitecture() {
  const { i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  return (
    <section id="architecture" className="relative z-[1] px-5 py-16 sm:px-6 md:py-24">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <h2
            className={
              english
                ? "text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-foreground sm:text-[2rem]"
                : "text-2xl font-medium leading-[1.35] tracking-[0.015em] text-foreground sm:text-[2rem]"
            }
          >
            {english ? "Multiple upstreams, one local gateway" : "多路模型供给，汇入一个本地入口"}
          </h2>
          <p
            className={
              english
                ? "mt-3 max-w-2xl text-base font-normal leading-[1.68] tracking-[-0.005em] text-muted-foreground"
                : "mt-3 max-w-2xl text-base font-normal leading-[1.85] tracking-[0.015em] text-muted-foreground"
            }
          >
            {english
              ? "Use provider/model for exact routing, or a bare model ID for priority failover—all locally."
              : "传 provider/model 精确路由，或传裸模型名自动故障转移，所有调度都在本机完成。"}
          </p>
        </Reveal>

        <Reveal delay={120}>
          {/* 4-column architectural grid: Col 1 (Upstreams) + Col 2-3 (Center Hub) + Col 4 (Agents) */}
          <div className="relative mt-12 grid grid-cols-1 gap-px border border-border/75 bg-border/75 lg:grid-cols-4">
            {/* Column 1: Upstreams */}
            <div className="flex flex-col justify-between gap-6 bg-background p-6 sm:p-7 lg:col-span-1">
              <div>
                <h3 className="text-base font-medium text-foreground">
                  {english ? "Presets & Sources" : "预设与模型供给"}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {english
                    ? "12+ API presets, Custom APIs, OAuth, Ollama"
                    : "12+ 预设 · 自定义 · 订阅 · 本地"}
                </p>

                <div className="mt-5 grid grid-cols-4 gap-2">
                  {UPSTREAM_PRESET_ICONS.map((item) => (
                    <div
                      key={item.name}
                      title={item.name}
                      className="flex h-10 items-center justify-center rounded-md border border-border/65 bg-card transition-all duration-200 hover:scale-[1.04] hover:border-foreground/30"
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

              <div className="space-y-2 border-t border-border/65 pt-4 text-xs">
                <div className="flex items-center justify-between rounded-md border border-border/65 bg-card px-3 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/vendor-icons/anthropic.svg" alt="" className={`${styles.providerIcon} !h-3.5 !w-3.5`} loading="lazy" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/vendor-icons/openai.svg" alt="" className={`${styles.providerIcon} !h-3.5 !w-3.5`} loading="lazy" />
                    <span>{english ? "OAuth" : "OAuth 订阅"}</span>
                  </span>
                  <span className="font-mono text-muted-foreground">Claude · Codex</span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border/65 bg-card px-3 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/vendor-icons/ollama-cloud.svg" alt="" className={`${styles.providerIcon} !h-3.5 !w-3.5`} loading="lazy" />
                    <span>{english ? "Local" : "本机运行"}</span>
                  </span>
                  <span className="font-mono text-muted-foreground">Ollama :11434</span>
                </div>
              </div>
            </div>

            {/* Columns 2-3: Centerpiece Architectural Hub */}
            <div
              className="relative flex flex-col justify-between overflow-hidden bg-card p-6 sm:p-8 lg:col-span-2"
              style={{
                backgroundImage:
                  "radial-gradient(color-mix(in srgb, var(--foreground) 11%, transparent) 1px, transparent 1px)",
                backgroundSize: "18px 18px",
              }}
            >
              {/* Top hub bar */}
              <div className="relative z-[1] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-8 items-center justify-center rounded-md border border-border/80 bg-background">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/clover-light.svg" alt="" className={`${styles.providerIcon} !h-4 !w-4`} />
                  </span>
                  <span className="text-sm font-medium text-foreground">clovapi</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background px-3 py-1 text-xs text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-emerald-500 ring-4 ring-emerald-500/15" aria-hidden />
                  {english ? "Localhost" : "本机运行"}
                </span>
              </div>

              {/* Central signal convergence & animated flow topology */}
              <div className="relative z-[1] my-7 flex flex-col items-center">
                <div className="grid w-full grid-cols-3 gap-2 text-center font-mono text-xs text-foreground">
                  <span className="rounded-md border border-border/75 bg-background/95 px-2 py-2">
                    /v1/chat
                  </span>
                  <span className="rounded-md border border-border/75 bg-background/95 px-2 py-2">
                    /v1/responses
                  </span>
                  <span className="rounded-md border border-border/75 bg-background/95 px-2 py-2">
                    /v1/messages
                  </span>
                </div>

                {/* Animated monochrome convergence traces */}
                <svg
                  viewBox="0 0 360 72"
                  className="h-16 w-full text-foreground/25"
                  fill="none"
                  aria-hidden
                >
                  <path d="M 60 0 V 22 Q 60 36 78 36 H 180" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M 180 0 V 72" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M 300 0 V 22 Q 300 36 282 36 H 180" stroke="currentColor" strokeWidth="1.2" />
                  <path
                    d="M 60 0 V 22 Q 60 36 78 36 H 180"
                    stroke="var(--foreground)"
                    strokeOpacity="0.45"
                    strokeWidth="1.2"
                    className={styles.signalTrace}
                  />
                  <path
                    d="M 300 0 V 22 Q 300 36 282 36 H 180"
                    stroke="var(--foreground)"
                    strokeOpacity="0.45"
                    strokeWidth="1.2"
                    className={styles.signalTrace}
                  />
                </svg>

                <div className="-mt-11 mb-3 flex size-11 items-center justify-center rounded-full border border-foreground/20 bg-foreground text-background shadow-sm ring-8 ring-background/90">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/clover.svg" alt="" className="size-5 dark:invert" />
                </div>

                <p className="font-mono text-sm font-medium tracking-tight text-foreground">
                  http://127.0.0.1:27483/v1
                </p>
              </div>

              {/* Bottom routing & storage bar */}
              <div className="relative z-[1] grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border/75 bg-background/95 px-3.5 py-2.5">
                  <span className="block font-mono font-medium text-foreground">provider/model</span>
                  <span className="mt-0.5 block text-muted-foreground">
                    {english ? "Exact routing" : "精确路由"}
                  </span>
                </div>
                <div className="rounded-md border border-border/75 bg-background/95 px-3.5 py-2.5">
                  <span className="block font-mono font-medium text-foreground">bare model</span>
                  <span className="mt-0.5 block text-muted-foreground">
                    {english ? "Priority failover" : "优先级故障转移"}
                  </span>
                </div>
              </div>
            </div>

            {/* Column 4: Clients & Coding Agents */}
            <div className="flex flex-col justify-between gap-6 bg-background p-6 sm:p-7 lg:col-span-1">
              <div>
                <h3 className="text-base font-medium text-foreground">
                  {english ? "Coding Agents" : "编程 Agent 与客户端"}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {english ? "One stable localhost address" : "统一指向同一本地地址"}
                </p>
              </div>

              <ul className="space-y-2 text-xs">
                {AGENT_CLIENTS.map((client) => (
                  <li
                    key={client.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border/65 bg-card px-3 py-2 font-medium text-foreground transition-colors duration-150 hover:border-foreground/30"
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
                    <span className="shrink-0 font-mono text-muted-foreground">
                      {client.endpoint}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
