"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { CliInstallButton } from "@/components/home/cli-install-button";
import { ClientDownloadButtons } from "@/components/home/client-download-buttons";
import { ScanHeading } from "@/components/home/scan-heading";
import { cn } from "@/lib/utils";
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
  const [showAllAgents, setShowAllAgents] = useState(false);

  return (
    <section className="relative z-[1] px-5 pb-20 pt-16 sm:px-6 sm:pb-28 sm:pt-24">
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[32rem] ${styles.heroDotMatrix}`}
        aria-hidden
      />
      <div className="relative mx-auto max-w-6xl">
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

          <p
            className={
              english
                ? "mx-auto mt-6 max-w-xl text-pretty text-base font-normal leading-[1.65] text-muted-foreground sm:text-[1.125rem]"
                : "mx-auto mt-6 max-w-xl text-pretty text-base font-normal leading-[1.8] tracking-[0.01em] text-muted-foreground sm:text-[1.125rem]"
            }
          >
            {t("home.subtitle")}
          </p>

          <div className="relative z-20 mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <ClientDownloadButtons align="center" />
            <CliInstallButton />
          </div>
        </div>

        <div className="relative z-10 mt-18 sm:mt-24">
          <div className="mb-4 text-xs text-muted-foreground">
            <span>{t("home.agentsTitle")}</span>
          </div>

          <ul
            aria-label={t("home.agentsTitle")}
            className="grid grid-cols-2 border-t border-l border-border sm:grid-cols-4 lg:grid-cols-6"
          >
            {SUPPORTED_AGENTS.map((agent, index) => (
              <li
                key={agent.id}
                className={cn(
                  "group flex-col items-center justify-center gap-3 border-r border-b border-border bg-background px-3 py-6 text-center transition-colors duration-150 hover:bg-muted/60 sm:py-7",
                  index >= 8 && !showAllAgents ? "hidden sm:flex" : "flex",
                )}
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

          <div className="mt-4 flex justify-center sm:hidden">
            <button
              type="button"
              onClick={() => setShowAllAgents((current) => !current)}
              aria-expanded={showAllAgents}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/80 px-4 py-1.5 text-xs text-muted-foreground transition-colors hover:border-foreground/35 hover:text-foreground"
            >
              <span>
                {showAllAgents
                  ? english
                    ? "Show fewer"
                    : "收起列表"
                  : english
                    ? `Show all ${SUPPORTED_AGENTS.length} tools`
                    : `展开全部 ${SUPPORTED_AGENTS.length} 个工具`}
              </span>
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  showAllAgents && "rotate-180",
                )}
                aria-hidden
              />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
