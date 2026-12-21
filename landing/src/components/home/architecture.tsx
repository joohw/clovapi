"use client";

import { ArrowRight } from "lucide-react";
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

const PROTOCOL_ENDPOINTS = [
  { name: "OpenAI Chat", path: "/v1/chat/completions" },
  { name: "OpenAI Responses", path: "/v1/responses" },
  { name: "Anthropic Messages", path: "/v1/messages" },
  { name: "Google Gemini", path: "/v1beta/models/{id}" },
] as const;

export function HomeArchitecture() {
  const { i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  const stats = [
    { value: "24+", label: english ? "Coding agents" : "主流编程 Agent" },
    { value: "12+", label: english ? "Provider presets" : "内置供应商预设" },
    { value: "4", label: english ? "Protocol bridges" : "协议双向转换" },
    { value: "100%", label: english ? "Local & private" : "完全本地运行" },
  ];

  return (
    <section id="architecture" className="relative z-[1] px-5 sm:px-6">
      <div className="mx-auto max-w-6xl border-t border-border py-20 sm:py-32">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-14">
          <Reveal>
            <h2
              className={
                english
                  ? "text-2xl font-bold leading-[1.15] tracking-[-0.025em] text-foreground sm:text-[1.75rem]"
                  : "text-2xl font-bold leading-[1.28] tracking-[0.005em] text-foreground sm:text-[1.75rem]"
              }
            >
              {english ? "Unified gateway" : "统一本地网关"}
            </h2>
          </Reveal>

          <div>
            <Reveal>
              <p
                className={
                  english
                    ? "max-w-2xl text-base leading-[1.75] text-muted-foreground sm:text-[1.125rem]"
                    : "max-w-2xl text-base leading-[1.9] tracking-[0.01em] text-muted-foreground sm:text-[1.125rem]"
                }
              >
                {english ? (
                  <>
                    <span className="font-medium text-foreground">
                      One local entry point for every model.
                    </span>{" "}
                    Aggregate 12+ cloud presets, Claude &amp; Codex OAuth subscriptions, and local
                    Ollama behind one localhost gateway — route with{" "}
                    <code className="font-mono text-sm text-foreground">provider/model</code> or
                    auto-failover by priority.
                  </>
                ) : (
                  <>
                    <span className="font-medium text-foreground">
                      一个本地地址，统管所有模型供给。
                    </span>{" "}
                    汇聚 12+ 云端预设、Claude / Codex OAuth 订阅与本机 Ollama；传{" "}
                    <code className="font-mono text-sm text-foreground">provider/model</code>{" "}
                    精确路由，或传裸模型名按优先级自动故障转移。
                  </>
                )}
              </p>
            </Reveal>

            {/* Sharp monochrome architectural diagram with Linear-inspired stepped surface sheen */}
            <Reveal delay={90}>
              <div className="mt-12 grid grid-cols-1 border-t border-l border-border md:grid-cols-3 sm:mt-14">
                {/* Left: Upstreams */}
                <div className="flex flex-col justify-between gap-6 border-r border-b border-border bg-gradient-to-b from-muted/35 to-background p-5 sm:p-6">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {english ? "Upstreams" : "上游供给"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {english ? "API keys, OAuth & Ollama" : "API 密钥、订阅与本地模型"}
                    </p>
                    <div className="mt-4 grid grid-cols-4 border-t border-l border-border">
                      {UPSTREAM_PRESET_ICONS.map((item) => (
                        <div
                          key={item.name}
                          title={item.name}
                          className="flex h-10 items-center justify-center border-r border-b border-border bg-background transition-colors hover:bg-muted/70"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.src}
                            alt={item.name}
                            className={`${styles.providerIcon} !h-4 !w-4 opacity-80`}
                            loading="lazy"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3 font-mono text-[0.7rem] text-muted-foreground">
                    <span>Claude · Codex OAuth</span>
                    <span>Ollama :11434</span>
                  </div>
                </div>

                {/* Center: Gateway hub */}
                <div className="relative flex flex-col justify-between gap-6 border-r border-b border-border bg-gradient-to-b from-muted/75 via-muted/45 to-background p-5 sm:p-6">
                  {/* Horizontal flow indicators between columns on desktop */}
                  <span
                    className="pointer-events-none absolute top-1/2 -left-3 z-10 hidden size-6 -translate-y-1/2 items-center justify-center border border-border bg-background text-muted-foreground md:flex"
                    aria-hidden
                  >
                    <ArrowRight className="size-3" />
                  </span>
                  <span
                    className="pointer-events-none absolute top-1/2 -right-3 z-10 hidden size-6 -translate-y-1/2 items-center justify-center border border-border bg-background text-muted-foreground md:flex"
                    aria-hidden
                  >
                    <ArrowRight className="size-3" />
                  </span>
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-foreground/25 to-transparent"
                    aria-hidden
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/clover-light.svg" alt="" className="size-4 dark:invert" />
                      clovapi
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-[0.7rem] text-muted-foreground">
                      <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                      {english ? "Local" : "本机"}
                    </span>
                  </div>

                  <div className="flex flex-col items-center py-2 text-center">
                    <svg
                      viewBox="0 0 240 60"
                      className="h-14 w-full max-w-[240px] text-foreground/20"
                      fill="none"
                      aria-hidden
                    >
                      {/* Base static tracks: 3 sources converging into 1 gateway */}
                      <path d="M 36 8 V 22 Q 36 34 52 34 H 120" stroke="currentColor" strokeWidth="1.2" />
                      <path d="M 204 8 V 22 Q 204 34 188 34 H 120" stroke="currentColor" strokeWidth="1.2" />
                      <path d="M 120 8 V 60" stroke="currentColor" strokeWidth="1.2" />

                      {/* Animated signal traces flowing into the gateway */}
                      <path
                        d="M 36 8 V 22 Q 36 34 52 34 H 120 V 60"
                        stroke="var(--foreground)"
                        strokeOpacity="0.65"
                        strokeWidth="1.2"
                        className={styles.signalTrace}
                      />
                      <path
                        d="M 120 8 V 60"
                        stroke="var(--foreground)"
                        strokeOpacity="0.65"
                        strokeWidth="1.2"
                        className={styles.signalTrace}
                      />
                      <path
                        d="M 204 8 V 22 Q 204 34 188 34 H 120 V 60"
                        stroke="var(--foreground)"
                        strokeOpacity="0.65"
                        strokeWidth="1.2"
                        className={styles.signalTrace}
                      />

                      {/* Source port nodes */}
                      <circle cx="36" cy="8" r="2.5" fill="var(--background)" stroke="currentColor" strokeWidth="1.2" />
                      <circle cx="120" cy="8" r="2.5" fill="var(--background)" stroke="currentColor" strokeWidth="1.2" />
                      <circle cx="204" cy="8" r="2.5" fill="var(--background)" stroke="currentColor" strokeWidth="1.2" />

                      {/* Convergence hub node */}
                      <circle
                        cx="120"
                        cy="34"
                        r="3"
                        fill="var(--background)"
                        stroke="var(--foreground)"
                        strokeOpacity="0.65"
                        strokeWidth="1.2"
                      />
                    </svg>

                    <div className="border border-foreground/25 bg-background px-3.5 py-1.5 font-mono text-xs font-medium text-foreground">
                      127.0.0.1:27483/v1
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[0.7rem]">
                    <div className="border border-border bg-background px-2.5 py-2">
                      <span className="block font-mono font-medium text-foreground">provider/model</span>
                      <span className="text-muted-foreground">
                        {english ? "Exact" : "精确路由"}
                      </span>
                    </div>
                    <div className="border border-border bg-background px-2.5 py-2">
                      <span className="block font-mono font-medium text-foreground">model</span>
                      <span className="text-muted-foreground">
                        {english ? "Failover" : "故障转移"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: Protocol endpoints */}
                <div className="flex flex-col justify-between gap-6 border-r border-b border-border bg-gradient-to-b from-muted/35 to-background p-5 sm:p-6">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      {english ? "Protocols" : "双向协议接口"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {english ? "Bidirectional transcoding" : "四协议无损互转"}
                    </p>

                    <ul className="mt-4 divide-y divide-border border-y border-border">
                      {PROTOCOL_ENDPOINTS.map((ep) => (
                        <li key={ep.path} className="py-2.5">
                          <span className="block text-xs font-medium text-foreground">{ep.name}</span>
                          <code className="mt-0.5 block font-mono text-[0.7rem] text-muted-foreground">
                            {ep.path}
                          </code>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="font-mono text-[0.7rem] text-muted-foreground">
                    SSE · Tool calls · Reasoning
                  </div>
                </div>
              </div>
            </Reveal>

            {/* OpenCode × Linear bold typographic metrics */}
            <Reveal delay={140}>
              <dl className="mt-14 grid grid-cols-2 gap-x-8 gap-y-8 border-t border-border pt-10 sm:grid-cols-4">
                {stats.map((item) => (
                  <div key={item.label}>
                    <dt className="text-xs text-muted-foreground">
                      {item.label}
                    </dt>
                    <dd className="mt-2 font-mono text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
