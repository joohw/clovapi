"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, Terminal } from "lucide-react";
import { FaGithub } from "react-icons/fa";
import { ClientDownloadButtons } from "@/components/home/client-download-buttons";
import { useToast } from "@/components/ui/toast-provider";
import { GITHUB_REPO_URL } from "@/lib/site";
import styles from "@/app/page.module.css";

const WORKFLOW_LINES = [
  { prompt: true, text: "npm i -g @clovapi/cli" },
  {
    prompt: true,
    text: "clovapi add --name deepseek --api-style chat \\\n  --base-url https://api.deepseek.com/v1 \\\n  --api-key sk-... --model deepseek-chat",
  },
  { prompt: false, text: '✓ Provider "deepseek" verified & saved to profiles.json' },
  { prompt: true, text: "clovapi proxy start" },
  { prompt: false, text: "✓ Unified gateway listening on http://127.0.0.1:27483" },
  { prompt: true, text: "curl -s http://127.0.0.1:27483/v1/models" },
  { prompt: false, text: '{"object":"list","data":[{"id":"deepseek/deepseek-chat"},{"id":"codex/gpt-5.4"}]}' },
  {
    prompt: true,
    text: 'curl -s http://127.0.0.1:27483/v1/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -d \'{"model":"deepseek/deepseek-chat",\n    "messages":[{"role":"user","content":"Hello"}]}\'',
  },
  { prompt: false, text: "✓ 200 OK · routed deepseek/deepseek-chat · SSE & usage logged" },
] as const;

const COPYABLE_WORKFLOW_SCRIPT = WORKFLOW_LINES.filter((line) => line.prompt)
  .map((line) => line.text)
  .join("\n\n");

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

function renderCommand(command: string, showCursor = false) {
  const lines = command.split("\n");
  return lines.map((line, lineIdx) => {
    const tokens = line.match(/"[^"]*"|'[^']*'|\s+|[^\s]+/g) ?? [line];
    let wordIndex = -1;
    let previousWord = "";
    const isLastLine = lineIdx === lines.length - 1;

    return (
      <span key={`${lineIdx}-${line}`} className="block">
        {tokens.map((token, index) => {
          if (/^\s+$/.test(token)) return token;

          wordIndex += 1;
          let className = "text-foreground/80";

          if (lineIdx === 0 && wordIndex === 0) {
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
            className = "text-foreground/95";
          } else if (lineIdx === 0 && wordIndex <= 2) {
            className = "font-medium text-foreground";
          }

          previousWord = token;
          return (
            <span key={`${lineIdx}-${index}-${token}`} className={className}>
              {token}
            </span>
          );
        })}
        {showCursor && isLastLine ? (
          <span
            className="ml-0.5 inline-block h-[0.95em] w-px align-middle bg-foreground motion-safe:animate-pulse"
            aria-hidden
          />
        ) : null}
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
  const { showSuccess, showError } = useToast();
  const language = i18n.language.startsWith("en") ? "en" : "zh-CN";
  const english = language === "en";
  const [renderedLines, setRenderedLines] = useState<RenderedWorkflowLine[]>(COMPLETE_WORKFLOW);
  const [proxyRunning, setProxyRunning] = useState(true);
  const [routesReady, setRoutesReady] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const proxyStatusLabel = proxyRunning
    ? english
      ? "Listening"
      : "运行中"
    : english
      ? "Starting"
      : "启动中";

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const wait = (duration: number) =>
      new Promise<void>((resolve) => {
        timeoutId = setTimeout(resolve, duration);
      });

    async function animateWorkflow() {
      await wait(1600);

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

            for (let length = 1; length <= line.text.length; length += 3) {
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

        await wait(4500);
      }
    }

    void animateWorkflow();

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  async function copyText(value: string, key: string) {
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
    <section className="relative z-[1] px-5 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-12 md:pb-24 md:pt-14">
      <div className="mx-auto max-w-6xl">
        <div className="max-w-3xl">
          <h1
            className={
              english
                ? "text-balance text-3xl font-medium leading-[1.14] tracking-[-0.025em] text-foreground sm:text-5xl sm:leading-[1.08]"
                : "text-balance text-[2.15rem] font-medium leading-[1.28] tracking-[0.02em] text-foreground sm:text-5xl sm:leading-[1.18]"
            }
          >
            {t("home.title")}
          </h1>

          <p
            className={
              english
                ? "mt-4 text-pretty text-base leading-[1.68] tracking-[-0.005em] text-muted-foreground sm:text-lg sm:leading-[1.68]"
                : "mt-4 text-pretty text-base leading-[1.88] tracking-[0.015em] text-muted-foreground sm:text-lg sm:leading-[1.88]"
            }
          >
            {t("home.subtitle")}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <ClientDownloadButtons />
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-transparent px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 sm:px-5"
            >
              <FaGithub className="size-4 shrink-0" aria-hidden />
              {t("home.ctaGithub")}
            </a>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => void copyText("npm i -g @clovapi/cli", "cli")}
              aria-label={english ? "Copy CLI install command" : "复制 CLI 安装命令"}
              className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border/80 bg-card px-3 py-1.5 font-mono text-xs text-foreground transition-colors hover:bg-muted/60"
            >
              <span>$ npm i -g @clovapi/cli</span>
              {copiedKey === "cli" ? (
                <Check className="size-3.5" aria-hidden />
              ) : (
                <Copy className="size-3.5 text-muted-foreground" aria-hidden />
              )}
            </button>
            <span>
              {english
                ? "macOS · Windows · Linux · Go CLI + Embedded Web UI"
                : "支持 macOS / Windows / Linux · Go CLI 与内置 Web UI"}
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
            <span className="ml-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Terminal className="size-3.5" aria-hidden />
              clovapi / {t("home.quickStart")}
            </span>
            <button
              type="button"
              onClick={() => void copyText(COPYABLE_WORKFLOW_SCRIPT, "workflow")}
              className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded border border-border/70 bg-background/80 px-2.5 py-1 text-[0.7rem] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {copiedKey === "workflow" ? (
                <Check className="size-3" aria-hidden />
              ) : (
                <Copy className="size-3" aria-hidden />
              )}
              <span>{copiedKey === "workflow" ? (english ? "Copied" : "已复制") : t("home.copy")}</span>
            </button>
          </div>

          <div className="grid lg:min-h-[34rem] lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div
              className="min-w-0 overflow-x-auto p-5 font-mono text-[0.8rem] leading-[1.7] sm:p-6 sm:text-[0.83rem] lg:border-r lg:border-border/80"
              aria-label={english ? "Animated clovapi gateway CLI workflow" : "clovapi 统一网关工作流示例"}
            >
              <div className="grid">
                {/* Invisible full-workflow layer reserves exact height across all breakpoints to prevent layout shift */}
                <div
                  className="pointer-events-none invisible col-start-1 row-start-1 select-none space-y-3"
                  aria-hidden
                >
                  {COMPLETE_WORKFLOW.map((line) => (
                    <div key={`spacer-${line.sourceIndex}`} className="flex gap-2.5">
                      {line.prompt ? (
                        <>
                          <span className="shrink-0">$</span>
                          <code className="min-w-0 whitespace-pre">{renderCommand(line.text)}</code>
                        </>
                      ) : (
                        <>
                          <span className="shrink-0">›</span>
                          <code className="min-w-0 whitespace-pre-wrap break-words">
                            {renderOutput(line.text)}
                          </code>
                        </>
                      )}
                    </div>
                  ))}
                </div>

                {/* Live animated terminal lines */}
                <div className="col-start-1 row-start-1 space-y-3">
                  {renderedLines.map((line, index) => {
                    const sourceLine = WORKFLOW_LINES[line.sourceIndex];
                    const isTyping =
                      line.prompt &&
                      index === renderedLines.length - 1 &&
                      line.text.length < sourceLine.text.length;

                    return (
                      <div
                        key={line.sourceIndex}
                        className="flex gap-2.5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
                      >
                        {line.prompt ? (
                          <>
                            <span className="shrink-0 select-none text-muted-foreground">$</span>
                            <code className="min-w-0 whitespace-pre">
                              {renderCommand(line.text, isTyping)}
                            </code>
                          </>
                        ) : (
                          <>
                            <span className="shrink-0 select-none text-muted-foreground/60">›</span>
                            <code className="min-w-0 whitespace-pre-wrap break-words">
                              {renderOutput(line.text)}
                            </code>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <aside className="border-t border-border/80 p-5 sm:p-6 lg:border-t-0">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs font-semibold text-foreground">
                  {english ? "Unified Gateway" : "统一本地网关"}
                </p>
                <span className="inline-flex min-w-[4.5rem] items-center justify-end gap-1.5 text-xs text-foreground">
                  <span
                    className={`size-1.5 rounded-full transition-colors duration-500 ${
                      proxyRunning
                        ? "bg-emerald-500"
                        : "bg-muted-foreground/50 motion-safe:animate-pulse"
                    }`}
                  />
                  {proxyStatusLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void copyText("http://127.0.0.1:27483/v1", "gateway-url")}
                className="mt-3 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border/70 bg-background px-2.5 py-1.5 font-mono text-xs text-foreground transition-colors hover:bg-muted/60"
                title={english ? "Copy unified base URL" : "复制统一网关地址"}
              >
                <span className="truncate">http://127.0.0.1:27483/v1</span>
                {copiedKey === "gateway-url" ? (
                  <Check className="size-3.5 shrink-0 text-foreground" aria-hidden />
                ) : (
                  <Copy className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                )}
              </button>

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
                  <code className="mt-0.5 block break-all text-muted-foreground">
                    /v1beta/models/&#123;model&#125;:generateContent
                  </code>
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
                    {routesReady ? (english ? "Ready" : "已就绪") : english ? "Loading" : "加载中"}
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
