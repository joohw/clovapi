"use client";

import { useTranslation } from "react-i18next";

const API_STYLE_KEYS = ["chatCompletions", "openaiResponses", "anthropicMessages", "gemini"] as const;

export function HomeApiStyles() {
  const { t } = useTranslation();

  return (
    <section id="api-styles" className="relative z-[1] border-t border-border/60 px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-6xl">
        <h2 className="text-2xl font-medium leading-[1.4] tracking-[0.01em] text-foreground sm:text-3xl">
          {t("home.apiStyles")}
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-base">
          {t("home.apiStylesSubtitle")}
        </p>

        <div className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-2">
          {API_STYLE_KEYS.map((key) => (
            <div
              key={key}
              className="bg-background p-6 transition-colors hover:bg-muted/25 sm:p-7"
            >
              <h3 className="text-base font-semibold tracking-[0.005em] text-foreground">
                {t(`home.apiStyleItems.${key}.title`)}
              </h3>
              <code className="mt-2 inline-block break-all rounded border border-border/70 bg-muted/40 px-2.5 py-1 font-mono text-xs text-foreground">
                {t(`home.apiStyleItems.${key}.endpoint`)}
              </code>
              <p className="mt-3 text-sm leading-[1.8] tracking-[0.01em] text-muted-foreground">
                {t(`home.apiStyleItems.${key}.description`)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
