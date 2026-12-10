"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast-provider";

const PILLARS = [
  {
    key: "plainConfig",
    snippet: "~/.config/clovapi/profiles.json",
  },
  {
    key: "scriptableCli",
    snippet: "clovapi proxy health --json",
  },
  {
    key: "sharedState",
    snippet: "clovapi serve",
  },
  {
    key: "sqliteExport",
    snippet: "clovapi proxy logs export --out call-logs.jsonl",
  },
] as const;

export function HomeDeveloperFirst() {
  const { t, i18n } = useTranslation();
  const { showSuccess, showError } = useToast();
  const english = i18n.language.startsWith("en");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function copySnippet(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      showSuccess(t("home.copySuccess"));
      setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1800);
    } catch {
      showError(t("home.copyFailed"));
    }
  }

  return (
    <section id="developer-first" className="relative z-[1] border-t border-border/60 px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-6xl">
        <h2
          className={
            english
              ? "text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-foreground sm:text-[1.95rem]"
              : "text-2xl font-medium leading-[1.38] tracking-[0.015em] text-foreground sm:text-[1.95rem]"
          }
        >
          {t("home.devFirstTitle")}
        </h2>
        <p
          className={
            english
              ? "mt-3 max-w-2xl text-sm leading-[1.68] tracking-[-0.005em] text-muted-foreground sm:text-base"
              : "mt-3 max-w-2xl text-sm leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-base"
          }
        >
          {t("home.devFirstSubtitle")}
        </p>

        <div className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-2">
          {PILLARS.map(({ key, snippet }) => (
            <div
              key={key}
              className="flex flex-col justify-between bg-background p-6 transition-colors hover:bg-muted/25 sm:p-7"
            >
              <div>
                <h3
                  className={
                    english
                      ? "text-base font-semibold tracking-[-0.01em] text-foreground"
                      : "text-base font-semibold tracking-[0.01em] text-foreground"
                  }
                >
                  {t(`home.devFirstItems.${key}.title`)}
                </h3>
                <p
                  className={
                    english
                      ? "mt-2.5 text-sm leading-[1.65] tracking-[0em] text-muted-foreground"
                      : "mt-2.5 text-sm leading-[1.82] tracking-[0.01em] text-muted-foreground"
                  }
                >
                  {t(`home.devFirstItems.${key}.description`)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void copySnippet(snippet, key)}
                className="mt-5 flex w-full cursor-pointer items-center justify-between gap-2 rounded border border-border/70 bg-muted/35 px-3 py-2 text-left font-mono text-xs text-foreground transition-colors hover:bg-muted"
                title={english ? "Copy" : "复制"}
              >
                <span className="truncate">{snippet}</span>
                {copiedKey === key ? (
                  <Check className="size-3.5 shrink-0" aria-hidden />
                ) : (
                  <Copy className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                )}
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
