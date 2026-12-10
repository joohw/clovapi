"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast-provider";

const API_STYLE_ITEMS = [
  {
    key: "chatCompletions",
    curl: `curl http://127.0.0.1:27483/v1/chat/completions -H "Content-Type: application/json" -d '{"model":"deepseek/deepseek-chat","messages":[{"role":"user","content":"Hello"}]}'`,
  },
  {
    key: "openaiResponses",
    curl: `curl http://127.0.0.1:27483/v1/responses -H "Content-Type: application/json" -d '{"model":"codex/gpt-5.4","input":"Hello"}'`,
  },
  {
    key: "anthropicMessages",
    curl: `curl http://127.0.0.1:27483/v1/messages -H "Content-Type: application/json" -H "anthropic-version: 2023-06-01" -d '{"model":"claude-code/claude-sonnet-4-5","max_tokens":1024,"messages":[{"role":"user","content":"Hello"}]}'`,
  },
  {
    key: "gemini",
    curl: `curl "http://127.0.0.1:27483/v1beta/models/gemini/gemini-2.5-pro:generateContent" -H "Content-Type: application/json" -d '{"contents":[{"parts":[{"text":"Hello"}]}]}'`,
  },
] as const;

export function HomeApiStyles() {
  const { t, i18n } = useTranslation();
  const { showSuccess, showError } = useToast();
  const english = i18n.language.startsWith("en");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function copyValue(value: string, id: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      showSuccess(t("home.copySuccess"));
      setTimeout(() => setCopiedKey((current) => (current === id ? null : current)), 1800);
    } catch {
      showError(t("home.copyFailed"));
    }
  }

  return (
    <section id="api-styles" className="relative z-[1] border-t border-border/60 px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-6xl">
        <h2
          className={
            english
              ? "text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-foreground sm:text-[1.95rem]"
              : "text-2xl font-medium leading-[1.38] tracking-[0.015em] text-foreground sm:text-[1.95rem]"
          }
        >
          {t("home.apiStyles")}
        </h2>
        <p
          className={
            english
              ? "mt-3 max-w-2xl text-sm leading-[1.68] tracking-[-0.005em] text-muted-foreground sm:text-base"
              : "mt-3 max-w-2xl text-sm leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-base"
          }
        >
          {t("home.apiStylesSubtitle")}
        </p>

        <div className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-2">
          {API_STYLE_ITEMS.map(({ key, curl }) => {
            const endpoint = t(`home.apiStyleItems.${key}.endpoint`);
            return (
              <div
                key={key}
                className="flex flex-col justify-between bg-background p-6 transition-colors hover:bg-muted/25 sm:p-7"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3
                      className={
                        english
                          ? "text-base font-semibold tracking-[-0.01em] text-foreground"
                          : "text-base font-semibold tracking-[0.01em] text-foreground"
                      }
                    >
                      {t(`home.apiStyleItems.${key}.title`)}
                    </h3>
                    <button
                      type="button"
                      onClick={() => void copyValue(curl, `curl-${key}`)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-border/70 bg-card px-2 py-1 text-[0.7rem] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {copiedKey === `curl-${key}` ? (
                        <Check className="size-3" aria-hidden />
                      ) : (
                        <Copy className="size-3" aria-hidden />
                      )}
                      <span>
                        {copiedKey === `curl-${key}`
                          ? english
                            ? "Copied"
                            : "已复制"
                          : "curl"}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void copyValue(endpoint.replace(/^POST\s+/, ""), `ep-${key}`)}
                    className="mt-2.5 inline-flex max-w-full cursor-pointer items-center gap-2 rounded border border-border/70 bg-muted/40 px-2.5 py-1 text-left font-mono text-xs text-foreground transition-colors hover:bg-muted"
                    title={english ? "Copy endpoint URL" : "复制接口地址"}
                  >
                    <span className="break-all">{endpoint}</span>
                    {copiedKey === `ep-${key}` ? (
                      <Check className="size-3 shrink-0" aria-hidden />
                    ) : null}
                  </button>

                  <p
                    className={
                      english
                        ? "mt-3 text-sm leading-[1.65] tracking-[0em] text-muted-foreground"
                        : "mt-3 text-sm leading-[1.82] tracking-[0.01em] text-muted-foreground"
                    }
                  >
                    {t(`home.apiStyleItems.${key}.description`)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
