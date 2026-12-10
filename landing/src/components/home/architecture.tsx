"use client";

import { useState } from "react";
import { ArrowDown, ArrowRight, Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast-provider";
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

const CLIENTS = ["Cursor", "Claude Code", "Codex", "OpenCode", "Any SDK"] as const;

export function HomeArchitecture() {
  const { t, i18n } = useTranslation();
  const { showSuccess, showError } = useToast();
  const english = i18n.language.startsWith("en");
  const [copiedUrl, setCopiedUrl] = useState(false);

  async function copyGatewayUrl() {
    try {
      await navigator.clipboard.writeText("http://127.0.0.1:27483/v1");
      setCopiedUrl(true);
      showSuccess(t("home.copySuccess"));
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      showError(t("home.copyFailed"));
    }
  }

  return (
    <section id="architecture" className="relative z-[1] border-t border-border/60 px-5 py-14 sm:px-6 md:py-20">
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
            ? "Route deterministically with provider/model, or pass a bare model ID for automatic priority failover. Every request is bridged and logged locally."
            : "通过 provider/model 精确指定上游，或直接传裸模型名按优先级自动故障转移。所有协议转换与请求日志均在本地完成。"}
        </p>

        <div className="mt-10 grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.08fr)_auto_minmax(0,1.1fr)_auto_minmax(0,0.85fr)]">
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-border/70 bg-card p-5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {english ? "12+ Presets & Custom APIs" : "12+ 内置预设与自定义 API"}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {english
                  ? "OpenAI, Anthropic, Gemini, DeepSeek, Kimi, Zhipu GLM, Volcengine Ark, Qwen, OpenRouter, SiliconFlow, Groq, xAI"
                  : "OpenAI、Anthropic、Gemini、DeepSeek、Kimi、智谱 GLM、火山方舟、Qwen、OpenRouter、SiliconFlow、Groq、xAI"}
              </p>
              <div className="mt-3.5 grid grid-cols-6 gap-2">
                {UPSTREAM_PRESET_ICONS.map((item) => (
                  <div
                    key={item.name}
                    title={item.name}
                    className="flex h-9 items-center justify-center rounded border border-border/60 bg-background p-1.5"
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

            <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-3 text-xs">
              <div className="rounded border border-border/60 bg-background px-3 py-2">
                <p className="font-medium text-foreground">{english ? "OAuth Subscriptions" : "OAuth 官方订阅"}</p>
                <p className="mt-0.5 text-[0.75rem] text-muted-foreground">Claude · Codex</p>
              </div>
              <div className="rounded border border-border/60 bg-background px-3 py-2">
                <p className="font-medium text-foreground">{english ? "Local Runtime" : "本地模型运行时"}</p>
                <p className="mt-0.5 text-[0.75rem] text-muted-foreground">Ollama · 11434</p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center text-muted-foreground" aria-hidden>
            <ArrowRight className="hidden size-5 lg:block" />
            <ArrowDown className="size-5 lg:hidden" />
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-foreground/30 bg-muted/40 p-5 sm:p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted-foreground">clovapi</span>
                <button
                  type="button"
                  onClick={() => void copyGatewayUrl()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-border/70 bg-background px-2 py-0.5 text-[0.7rem] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {copiedUrl ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
                  <span>{copiedUrl ? (english ? "Copied" : "已复制") : t("home.copy")}</span>
                </button>
              </div>
              <h3 className="mt-1.5 font-mono text-lg font-medium tracking-tight text-foreground sm:text-xl">
                127.0.0.1:27483/v1
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {english
                  ? "Unified local gateway & bidirectional protocol bridge"
                  : "统一本地网关与双向协议转换引擎"}
              </p>
            </div>

            <div className="mt-5 space-y-2 text-xs">
              <div className="rounded border border-border/70 bg-background px-3 py-2 font-mono text-foreground">
                Chat ↔ Responses ↔ Messages ↔ Gemini
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded border border-border/70 bg-background px-3 py-2">
                  <span className="block font-mono text-[0.7rem] text-foreground">provider/model</span>
                  <span className="mt-0.5 block text-[0.7rem] text-muted-foreground">
                    {english ? "Exact routing" : "精确路由"}
                  </span>
                </div>
                <div className="rounded border border-border/70 bg-background px-3 py-2">
                  <span className="block font-mono text-[0.7rem] text-foreground">model</span>
                  <span className="mt-0.5 block text-[0.7rem] text-muted-foreground">
                    {english ? "Priority failover" : "优先级故障转移"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center text-muted-foreground" aria-hidden>
            <ArrowRight className="hidden size-5 lg:block" />
            <ArrowDown className="size-5 lg:hidden" />
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border/70 bg-card p-5">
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
              {CLIENTS.map((client) => (
                <li
                  key={client}
                  className="flex items-center justify-between rounded border border-border/60 bg-background px-3 py-2 font-medium text-foreground"
                >
                  <span>
                    {client === "Any SDK"
                      ? english
                        ? "Any OpenAI / Claude / Gemini SDK"
                        : "任意 OpenAI / Claude / Gemini SDK"
                      : client}
                  </span>
                  <span className="font-mono text-[0.6875rem] text-muted-foreground">/v1</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
