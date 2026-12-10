"use client";

import {
  Blocks,
  Database,
  GitBranch,
  KeyRound,
  Layers,
  Waypoints,
} from "lucide-react";
import { useTranslation } from "react-i18next";

const FEATURE_ITEMS = [
  { key: "gateway", Icon: Waypoints },
  { key: "presets", Icon: Blocks },
  { key: "transcoding", Icon: Layers },
  { key: "failover", Icon: GitBranch },
  { key: "oauthOllama", Icon: KeyRound },
  { key: "privacyLogs", Icon: Database },
] as const;

export function HomeFeatures() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  return (
    <section id="features" className="relative z-[1] px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-6xl">
        <h2
          className={
            english
              ? "text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-foreground sm:text-[1.95rem]"
              : "text-2xl font-medium leading-[1.38] tracking-[0.015em] text-foreground sm:text-[1.95rem]"
          }
        >
          {t("home.featuresTitle")}
        </h2>
        <p
          className={
            english
              ? "mt-3 max-w-2xl text-sm leading-[1.68] tracking-[-0.005em] text-muted-foreground sm:text-base"
              : "mt-3 max-w-2xl text-sm leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-base"
          }
        >
          {t("home.featuresSubtitle")}
        </p>

        <div className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_ITEMS.map(({ key, Icon }) => (
            <div
              key={key}
              className="bg-background p-6 transition-colors hover:bg-muted/25 sm:p-7"
            >
              <h3
                className={
                  english
                    ? "flex items-center gap-2.5 text-base font-semibold tracking-[-0.01em] text-foreground"
                    : "flex items-center gap-2.5 text-base font-semibold tracking-[0.01em] text-foreground"
                }
              >
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/40 text-foreground">
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <span>{t(`home.features.${key}.title`)}</span>
              </h3>
              <p
                className={
                  english
                    ? "mt-3 text-sm leading-[1.65] tracking-[0em] text-muted-foreground"
                    : "mt-3 text-sm leading-[1.82] tracking-[0.01em] text-muted-foreground"
                }
              >
                {t(`home.features.${key}.description`)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
