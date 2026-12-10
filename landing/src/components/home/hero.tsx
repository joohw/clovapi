"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { ClientDownloadButtons } from "@/components/home/client-download-buttons";
import { localizedPath } from "@/lib/seo-data";
import styles from "@/app/page.module.css";

const WORKFLOW_LINES = [
  { prompt: true, text: "npm i -g @clovapi/cli" },
  {
    prompt: true,
    text: "clovapi add --name DeepSeek --api-style chat --base-url https://api.deepseek.com/v1 --api-key sk-... --model deepseek-chat",
  },
  { prompt: false, text: '✓ Provider "DeepSeek" verified & saved to profiles.json' },
  { prompt: true, text: "clovapi proxy start" },
  { prompt: false, text: "✓ Unified gateway listening on http://127.0.0.1:27483" },
  { prompt: true, text: "curl -s http://127.0.0.1:27483/v1/models" },
  { prompt: false, text: '{"object":"list","data":[{"id":"deepseek/deepseek-chat"},{"id":"codex/gpt-5.4"}]}' },
  {
    prompt: true,
    text: 'curl -s http://127.0.0.1:27483/v1/chat/completions -H "Content-Type: application/json" -d \'{"model":"deepseek/deepseek-chat","messages":[{"role":"user","content":"Hello"}]}\'',
  },
  { prompt: false, text: '✓ 200 OK · routed deepseek/deepseek-chat · SSE & usage logged' },
] as const;

type RenderedWorkflowLine = {
  sourceIndex: number;
  prompt: boolean;
  text: string;
};

const COMPLETE_WORKFLOW: RenderedWorkflowLine[] = WORKFLOW_LINES.map((line, sourceIndex) => ({
  sourceIndex,
  prompt: line.prompt,
  text: line.text,
}));

function renderCommand(command: string) {
  const tokens = command.match(/"[^"]*"|'[^']*'|\s+|[^\s]+/g) ?? [command];
  let wordIndex = -1;
  let previousWord = "";

  return tokens.map((token, index) => {
    if (/^\s+$/.test(token)) return token;

    wordIndex += 1;
    let className = "text-foreground/80";

    if (wordIndex === 0) {
      className = "font-semibold text-foreground";
    } else if (token.startsWith("-")) {
      className = "text-muted-foreground";
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith("http") ||
      token.startsWith("@") ||
      previousWord.startsWith("-")
    ) {
      className = "text-foreground/90";
    } else if (wordIndex <= 2) {
      className = "font-medium text-foreground";
    }

    previousWord = token;
    return (
      <span key={`${index}-${token}`} className={className}>
        {token}
      </span>
    );
  });
}

function renderOutput(output: string) {
  if (output.startsWith("✓")) {
    return (
      <>
        <span className="font-semibold text-foreground">✓</span>
        <span className="text-muted-foreground">{output.slice(1)}</span>
      </>
    );
  }

  return <span className="text-muted-foreground">{output}</span>;
}

export function HomeHero() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh-CN";
  const english = language === "en";
  const [renderedLines, setRenderedLines] = useState<RenderedWorkflowLine[]>(COMPLETE_WORKFLOW);
  const [proxyRunning, setProxyRunning] = useState(true);
  const [routesReady, setRoutesReady] = useState(true);
  const [copiedCli, setCopiedCli] = useState(false);

  const proxyStatusLabel = proxyRunning
    ? english ? "Listening" : "运行中"
    : english ? "Starting" : "启动中";

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const wait = (duration: number) =>
      new Promise<void>((resolve) => {
        timeoutId = setTimeout(resolve, duration);
      });

    async function animateWorkflow() {
      await wait(1400);

      while (!cancelled) {
        setRenderedLines([]);
        setProxyRunning(false);
        setRoutesReady(false);
        await wait(450);
        if (cancelled) return;

        for (let sourceIndex = 0; sourceIndex < WORKFLOW_LINES.length; sourceIndex += 1) {
          const line = WORKFLOW_LINES[sourceIndex];

          if (line.prompt) {
            setRenderedLines((current) => [
              ...current,
              { sourceIndex, prompt: true, text: "" },
            ]);

            for (let length = 1; length <= line.text.length; length += 2) {
              await wait(14);
              if (cancelled) return;
              setRenderedLines((current) =>
                current.map((item) =>
                  item.sourceIndex === sourceIndex
                    ? { ...item, text: line.text.slice(0, length) }
                    : item,
                ),
              );
            }
            setRenderedLines((current) =>
              current.map((item) =>
                item.sourceIndex === sourceIndex ? { ...item, text: line.text } : item,
              ),
            );
            await wait(280);
          } else {
            await wait(220);
            if (cancelled) return;
            setRenderedLines((current) => [
              ...current,
              { sourceIndex, prompt: false, text: line.text },
            ]);
            if (sourceIndex === 4) setProxyRunning(true);
            if (sourceIndex === 6) setRoutesReady(true);
            await wait(380);
          }

          if (cancelled) return;
        }

        await wait(4200);
      }
    }

    void animateWorkflow();

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  async function copyCliCommand() {
    try {
      await navigator.clipboard.writeText("npm i -g @clovapi/cli");
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // ignore clipboard error
    }
  }

  return (
    <section className="relative z-[1] px-5 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-12 md:pb-24 md:pt-14">
      <div className="mx-auto max-w-6xl">
        <div className="max-w-3xl">
          <h1 className="text-balance text-3xl font-medium leading-[1.35] tracking-[0.01em] text-foreground sm:text-5xl sm:leading-[1.24]">
            {t("home.title")}
          </h1>

          <p className="mt-4 text-pretty text-base leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-lg sm:leading-[1.85]">
            {t("home.subtitle")}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <ClientDownloadButtons />
            <Link
              href={localizedPath("/models", language)}
              className="inline-flex h-11 min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-transparent px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 sm:px-5"
            >
              {english ? "Presets & Models" : "预设与模型"}
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => void copyCliCommand()}
              className="inline-flex items-center gap-2 rounded-md border border-border/80 bg-card px-3 py-1.5 font-mono text-xs text-foreground transition-colors hover:bg-muted/60"
            >
              <span>$ npm i -g @clovapi/cli</span>
              {copiedCli ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5 text-muted-foreground" aria-hidden />}
            </button>
            <span>
              {english ? "macOS · Windows · Linux · Go CLI + Embedded Web UI" : "支持 macOS / Windows / Linux · Go CLI 与内置 Web UI"}
            </span>
          </div>
        </div>

        <div className={`${styles.terminalCard} mt-12 sm:mt-14`}>
          <div className={styles.terminalHeader}>
            <div className="flex gap-1.5" aria-hidden>
              <span className={styles.terminalDot} />
              <span className={styles.terminalDot} />
              <span className={styles.terminalDot} />
            </div>
            <span className="ml-3 text-xs font-medium text-muted-foreground">clovapi / {t("home.quickStart")}</span>
          </div>

          <div className="grid lg:min-h-[36rem] lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div
              className="space-y-2.5 p-5 font-mono text-[0.8125rem] leading-[1.7] sm:p-6 sm:text-[0.84rem] lg:border-r lg:border-border/80"
              aria-label={english ? "Animated clovapi gateway CLI workflow" : "clovapi 统一网关工作流示例"}
            >
              {renderedLines.map((line, index) => {
                const sourceLine = WORKFLOW_LINES[line.sourceIndex];
                const isTyping =
                  line.prompt &&
                  index === renderedLines.length - 1 &&
                  line.text.length < sourceLine.text.length;

                return (
                  <div
                    key={line.sourceIndex}
                    className="flex gap-2.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300"
                  >
                    {line.prompt ? (
                      <>
                        <span className="shrink-0 select-none text-muted-foreground">$</span>
                        <code className="min-w-0 break-all sm:break-words">
                          {renderCommand(line.text)}
                          {isTyping ? (
                            <span
                              className="ml-0.5 inline-block h-[1em] w-px translate-y-[0.12em] bg-foreground motion-safe:animate-pulse"
                              aria-hidden
                            />
                          ) : null}
                        </code>
                      </>
                    ) : (
                      <>
                        <span className="shrink-0 select-none text-muted-foreground/60">›</span>
                        <code className="min-w-0 break-all sm:break-words">{renderOutput(line.text)}</code>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <aside className="border-t border-border/80 p-5 sm:p-6 lg:border-t-0">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs font-semibold text-foreground">
                  {english ? "Unified Gateway" : "统一本地网关"}
                </p>
                <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
                  <span
                    className={`size-1.5 rounded-full transition-colors duration-500 ${
                      proxyRunning ? "bg-foreground" : "bg-muted-foreground/50 motion-safe:animate-pulse"
                    }`}
                  />
                  {proxyStatusLabel}
                </span>
              </div>

              <p className="mt-3 break-all font-mono text-xs text-muted-foreground">
                http://127.0.0.1:27483/v1
              </p>

              <div
                className={`mt-5 space-y-3 border-t border-border/80 pt-5 text-xs transition-opacity duration-500 ${
                  proxyRunning ? "opacity-100" : "opacity-35"
                }`}
              >
                <div>
                  <p className="font-medium text-foreground">OpenAI Chat</p>
                  <code className="mt-0.5 block break-all text-muted-foreground">/v1/chat/completions</code>
                </div>
                <div>
                  <p className="font-medium text-foreground">OpenAI Responses</p>
                  <code className="mt-0.5 block break-all text-muted-foreground">/v1/responses</code>
                </div>
                <div>
                  <p className="font-medium text-foreground">Anthropic Messages</p>
                  <code className="mt-0.5 block break-all text-muted-foreground">/v1/messages</code>
                </div>
                <div>
                  <p className="font-medium text-foreground">Google Gemini</p>
                  <code className="mt-0.5 block break-all text-muted-foreground">/v1beta/models/&#123;model&#125;:generateContent</code>
                </div>
              </div>

              <div
                className={`mt-5 border-t border-border/80 pt-5 transition-opacity duration-500 ${
                  routesReady ? "opacity-100" : "opacity-35"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-foreground">
                    {english ? "Presets & OAuth" : "预设与订阅后端"}
                  </p>
                  <span className="text-[0.6875rem] text-muted-foreground">
                    {routesReady ? (english ? "Ready" : "已就绪") : (english ? "Loading" : "加载中")}
                  </span>
                </div>

                <div className="mt-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">DeepSeek · Preset</span>
                    <code className="text-[0.6875rem] text-muted-foreground">deepseek/deepseek-chat</code>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">Claude · OAuth</span>
                    <span className="text-muted-foreground">{english ? "Connected" : "已连接"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">Codex · OAuth</span>
                    <span className="text-muted-foreground">{english ? "Connected" : "已连接"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">Ollama · Local</span>
                    <code className="text-[0.6875rem] text-muted-foreground">127.0.0.1:11434</code>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
