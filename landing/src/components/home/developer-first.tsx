"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Reveal } from "@/components/home/reveal";
import { cn } from "@/lib/utils";
import styles from "@/app/page.module.css";

const PILLARS = [
  {
    key: "npmPackage",
    step: "01",
    snippet: "npm i -g @clovapi/cli",
  },
  {
    key: "embeddable",
    step: "02",
    snippet: "clovapi proxy start",
  },
  {
    key: "plainConfig",
    step: "03",
    snippet: "~/.config/clovapi/profiles.json",
  },
  {
    key: "scriptableCli",
    step: "04",
    snippet: "clovapi proxy health --json",
  },
] as const;

const QUICK_START_EXAMPLES = [
  {
    id: "claude-code",
    label: "Claude Code",
    code: [
      "export ANTHROPIC_BASE_URL=http://127.0.0.1:27483",
      "export ANTHROPIC_AUTH_TOKEN=clovapi",
      "export ANTHROPIC_MODEL=deepseek/deepseek-chat",
      "claude",
    ].join("\n"),
  },
  {
    id: "openai",
    label: "Codex / OpenAI",
    code: [
      "export OPENAI_BASE_URL=http://127.0.0.1:27483/v1",
      "export OPENAI_API_KEY=clovapi",
      "codex",
    ].join("\n"),
  },
  {
    id: "curl",
    label: "curl",
    code: [
      "curl http://127.0.0.1:27483/v1/chat/completions \\",
      '  -H "Authorization: Bearer clovapi" \\',
      '  -H "Content-Type: application/json" \\',
      '  -d \'{"model":"gpt-4o","messages":[{"role":"user","content":"hi"}]}\'',
    ].join("\n"),
  },
] as const;

export function HomeDeveloperFirst() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<(typeof QUICK_START_EXAMPLES)[number]["id"]>("claude-code");

  const activeExample =
    QUICK_START_EXAMPLES.find((item) => item.id === activeTab) ?? QUICK_START_EXAMPLES[0];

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
    <section id="developer-first" className="relative z-[1] px-5 sm:px-6">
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
              {t("home.devFirstTitle")}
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
                {t("home.devFirstSubtitle")}
              </p>
            </Reveal>

            <ol className="mt-12 divide-y divide-border border-y border-border sm:mt-14">
              {PILLARS.map(({ key, step, snippet }, index) => (
                <li key={key} className="py-6 sm:py-7">
                  <Reveal
                    delay={index * 60}
                    className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8"
                  >
                    <div className="flex min-w-0 items-start gap-5">
                      <span className="mt-1 w-6 shrink-0 font-mono text-xs text-muted-foreground">
                        {step}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-foreground">
                          {t(`home.devFirstItems.${key}.title`)}
                        </h3>
                        <p
                          className={
                            english
                              ? "mt-1.5 max-w-md text-sm leading-[1.7] text-muted-foreground"
                              : "mt-1.5 max-w-md text-sm leading-[1.85] tracking-[0.01em] text-muted-foreground"
                          }
                        >
                          {t(`home.devFirstItems.${key}.description`)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void copySnippet(snippet, key)}
                      className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2.5 self-start rounded-full border border-border bg-card/80 px-4 font-mono text-xs text-foreground transition-colors hover:border-foreground/35 hover:bg-muted sm:self-center"
                      title={english ? "Copy" : "复制"}
                    >
                      <span>{snippet}</span>
                      {copiedKey === key ? (
                        <Check className="size-3.5 shrink-0 text-foreground" aria-hidden />
                      ) : (
                        <Copy className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                    </button>
                  </Reveal>
                </li>
              ))}
            </ol>

            <Reveal delay={120} className="mt-10 sm:mt-12">
              <div className={styles.terminalCard}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/85 bg-muted/35 px-3 py-2 sm:px-4">
                  <div className="flex items-center gap-1" role="tablist" aria-label={english ? "Client examples" : "客户端接入示例"}>
                    {QUICK_START_EXAMPLES.map((item) => {
                      const selected = item.id === activeExample.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => setActiveTab(item.id)}
                          className={cn(
                            "cursor-pointer px-2.5 py-1 font-mono text-xs transition-colors",
                            selected
                              ? "bg-background font-medium text-foreground shadow-[inset_0_0_0_1px_var(--border)]"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => void copySnippet(activeExample.code, `terminal-${activeExample.id}`)}
                    className="inline-flex cursor-pointer items-center gap-1.5 px-2 py-1 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
                    title={english ? "Copy" : "复制"}
                  >
                    {copiedKey === `terminal-${activeExample.id}` ? (
                      <>
                        <Check className="size-3.5 text-foreground" aria-hidden />
                        <span className="text-foreground">{english ? "Copied" : "已复制"}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden />
                        <span>{english ? "Copy" : "复制"}</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="overflow-x-auto p-4 font-mono text-xs leading-[1.75] text-foreground sm:p-5">
                  <code>{activeExample.code}</code>
                </pre>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
