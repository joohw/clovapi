"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { ClientDownloadButtons } from "@/components/home/client-download-buttons";
import { Reveal } from "@/components/home/reveal";
import { ScanHeading } from "@/components/home/scan-heading";
import styles from "@/app/page.module.css";

const SUPPORTED_AGENTS = [
  { id: "claude-code", name: "Claude Code", icon: "/agent-icons/claudecode.svg" },
  { id: "codex", name: "Codex", icon: "/agent-icons/codex.svg" },
  { id: "cursor", name: "Cursor", icon: "/agent-icons/cursor.svg" },
  { id: "opencode", name: "OpenCode", icon: "/agent-icons/opencode.svg" },
  { id: "gemini-cli", name: "Gemini CLI", icon: "/agent-icons/gemini.svg" },
  { id: "antigravity", name: "Antigravity", icon: "/agent-icons/antigravity.svg" },
  { id: "copilot", name: "GitHub Copilot", icon: "/agent-icons/copilot.svg" },
  { id: "vscode", name: "VS Code", icon: "/agent-icons/vscode.svg" },
  { id: "zed", name: "Zed", icon: "/agent-icons/zed.svg" },
  { id: "cline", name: "Cline", icon: "/agent-icons/cline.svg" },
  { id: "kilocode", name: "Kilo Code", icon: "/agent-icons/kilocode.svg" },
  { id: "roocode", name: "Roo Code", icon: "/agent-icons/roocode.svg" },
  { id: "goose", name: "Goose", icon: "/agent-icons/goose.svg" },
  { id: "openclaw", name: "OpenClaw", icon: "/agent-icons/openclaw.svg" },
  { id: "hermes", name: "Hermes Agent", icon: "/agent-icons/hermes.svg" },
  { id: "factory", name: "Factory Droid", icon: "/agent-icons/factory.svg" },
  { id: "qoder", name: "Qoder", icon: "/agent-icons/qoder.svg" },
  { id: "cherrystudio", name: "Cherry Studio", icon: "/agent-icons/cherrystudio.svg" },
  { id: "kimi-code", name: "Kimi Code", icon: "/agent-icons/kimi.svg" },
  { id: "qwen-code", name: "Qwen Code", icon: "/agent-icons/qwen.svg" },
  { id: "deepseek", name: "DeepSeek Harness", icon: "/agent-icons/deepseek.svg" },
  { id: "pi", name: "Pi", icon: "/agent-icons/pi.svg" },
  { id: "claude-desktop", name: "Claude Desktop", icon: "/agent-icons/claude.svg" },
  { id: "vercel-sdk", name: "Vercel AI SDK", icon: "/agent-icons/vercel.svg" },
] as const;

export function HomeHero() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh-CN";
  const english = language === "en";
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function copyText(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <section className="relative z-[1] px-5 pb-20 pt-16 sm:px-6 sm:pb-28 sm:pt-24">
      <div className="mx-auto max-w-6xl">
        <div className="relative z-20 mx-auto max-w-3xl text-center">
          <ScanHeading
            as="h1"
            text={t("home.title")}
            className={
              english
                ? "text-balance text-4xl font-semibold leading-[1.06] tracking-[-0.035em] text-foreground sm:text-[3.85rem] sm:leading-[1.03]"
                : "text-balance text-4xl font-bold leading-[1.18] tracking-[-0.015em] text-foreground sm:text-[3.6rem] sm:leading-[1.12]"
            }
          />

          <Reveal delay={180}>
            <p
              className={
                english
                  ? "mx-auto mt-6 max-w-xl text-pretty text-base font-normal leading-[1.65] text-muted-foreground sm:text-[1.125rem]"
                  : "mx-auto mt-6 max-w-xl text-pretty text-base font-normal leading-[1.8] tracking-[0.01em] text-muted-foreground sm:text-[1.125rem]"
              }
            >
              {t("home.subtitle")}
            </p>
          </Reveal>

          <Reveal delay={260} className="relative z-20">
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
              <ClientDownloadButtons align="center" />
              <button
                type="button"
                onClick={() => void copyText("npm i -g @clovapi/cli", "cli")}
                aria-label={english ? "Copy CLI install command" : "复制 CLI 安装命令"}
                className="inline-flex h-10 cursor-pointer items-center gap-2.5 rounded-full border border-border bg-card/80 px-4 font-mono text-xs text-foreground transition-colors hover:border-foreground/35 hover:bg-muted"
              >
                <span className="text-muted-foreground">$</span>
                <span>npm i -g @clovapi/cli</span>
                {copiedKey === "cli" ? (
                  <Check className="size-3.5 text-foreground" aria-hidden />
                ) : (
                  <Copy className="size-3.5 text-muted-foreground" aria-hidden />
                )}
              </button>
            </div>
          </Reveal>
        </div>

        <Reveal delay={340} className="relative z-10 mt-18 sm:mt-24">
          <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground">
            <span>{t("home.agentsTitle")}</span>
            <span className="hidden font-mono sm:inline">http://127.0.0.1:27483/v1</span>
          </div>

          <ul
            aria-label={t("home.agentsTitle")}
            className="grid grid-cols-2 border-t border-l border-border sm:grid-cols-4 lg:grid-cols-6"
          >
            {SUPPORTED_AGENTS.map((agent) => (
              <li
                key={agent.id}
                className="group flex flex-col items-center justify-center gap-3 border-r border-b border-border bg-background px-3 py-6 text-center transition-colors duration-150 hover:bg-muted/60 sm:py-7"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={agent.icon}
                  alt=""
                  aria-hidden="true"
                  className={`${styles.providerIcon} !h-5 !w-5 opacity-75 transition-opacity duration-150 group-hover:opacity-100`}
                  loading="lazy"
                />
                <span className="max-w-full truncate text-xs text-muted-foreground transition-colors duration-150 group-hover:text-foreground">
                  {agent.name}
                </span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
