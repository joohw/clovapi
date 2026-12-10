"use client";

import { useState } from "react";
import { Blocks, Check, Copy, FileJson2, Package, Terminal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Reveal } from "@/components/home/reveal";

const PILLARS = [
  {
    key: "npmPackage",
    Icon: Package,
    snippet: "npm i -g @clovapi/cli",
  },
  {
    key: "embeddable",
    Icon: Blocks,
    snippet: "clovapi proxy start",
  },
  {
    key: "plainConfig",
    Icon: FileJson2,
    snippet: "~/.config/clovapi/profiles.json",
  },
  {
    key: "scriptableCli",
    Icon: Terminal,
    snippet: "clovapi proxy health --json",
  },
] as const;

export function HomeDeveloperFirst() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function copySnippet(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <section id="developer-first" className="relative z-[1] px-5 py-16 sm:px-6 md:py-24">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <h2
            className={
              english
                ? "text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-foreground sm:text-[2rem]"
                : "text-2xl font-medium leading-[1.35] tracking-[0.015em] text-foreground sm:text-[2rem]"
            }
          >
            {t("home.devFirstTitle")}
          </h2>
          <p
            className={
              english
                ? "mt-3 max-w-2xl text-base font-normal leading-[1.68] tracking-[-0.005em] text-muted-foreground"
                : "mt-3 max-w-2xl text-base font-normal leading-[1.85] tracking-[0.015em] text-muted-foreground"
            }
          >
            {t("home.devFirstSubtitle")}
          </p>
        </Reveal>

        <div className="relative mt-12 grid grid-cols-1 gap-px border border-border/75 bg-border/75 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map(({ key, Icon, snippet }, index) => (
            <div
              key={key}
              className="group flex flex-col justify-between bg-background p-6 transition-colors duration-200 hover:bg-muted/25 sm:p-7"
            >
              <Reveal delay={index * 80} className="flex h-full flex-col justify-between">
                <div>
                  <h3
                    className={
                      english
                        ? "flex items-center gap-2.5 text-base font-medium tracking-[-0.01em] text-foreground"
                        : "flex items-center gap-2.5 text-base font-medium tracking-[0.01em] text-foreground"
                    }
                  >
                    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border/75 bg-card text-foreground transition-colors duration-200 group-hover:border-foreground group-hover:bg-foreground group-hover:text-background">
                      <Icon className="size-3.5" aria-hidden />
                    </span>
                    <span>{t(`home.devFirstItems.${key}.title`)}</span>
                  </h3>
                  <p
                    className={
                      english
                        ? "mt-3.5 text-sm font-normal leading-[1.65] text-muted-foreground"
                        : "mt-3.5 text-sm font-normal leading-[1.8] tracking-[0.01em] text-muted-foreground"
                    }
                  >
                    {t(`home.devFirstItems.${key}.description`)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void copySnippet(snippet, key)}
                  className="mt-6 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border/75 bg-card px-3 py-2 text-left font-mono text-xs text-foreground transition-colors hover:border-foreground/30 hover:bg-muted/60"
                  title={english ? "Copy" : "复制"}
                >
                  <span className="truncate">{snippet}</span>
                  {copiedKey === key ? (
                    <Check className="size-3.5 shrink-0" aria-hidden />
                  ) : (
                    <Copy className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                </button>
              </Reveal>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
