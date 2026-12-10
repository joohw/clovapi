"use client";

import { Blocks, Database, GitBranch, Waypoints } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Reveal } from "@/components/home/reveal";

const FEATURE_ITEMS = [
  { key: "gateway", Icon: Waypoints },
  { key: "presets", Icon: Blocks },
  { key: "failover", Icon: GitBranch },
  { key: "localControl", Icon: Database },
] as const;

export function HomeFeatures() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  return (
    <section id="features" className="relative z-[1] px-5 py-16 sm:px-6 md:py-24">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <h2
            className={
              english
                ? "text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-foreground sm:text-[2rem]"
                : "text-2xl font-medium leading-[1.35] tracking-[0.015em] text-foreground sm:text-[2rem]"
            }
          >
            {t("home.featuresTitle")}
          </h2>
          <p
            className={
              english
                ? "mt-3 max-w-2xl text-base font-normal leading-[1.68] tracking-[-0.005em] text-muted-foreground"
                : "mt-3 max-w-2xl text-base font-normal leading-[1.85] tracking-[0.015em] text-muted-foreground"
            }
          >
            {t("home.featuresSubtitle")}
          </p>
        </Reveal>

        <div className="relative mt-12 grid grid-cols-1 gap-px border border-border/75 bg-border/75 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURE_ITEMS.map(({ key, Icon }, index) => (
            <div
              key={key}
              className="group bg-background p-6 transition-colors duration-200 hover:bg-muted/25 sm:p-7"
            >
              <Reveal delay={index * 80}>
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
                  <span>{t(`home.features.${key}.title`)}</span>
                </h3>
                <p
                  className={
                    english
                      ? "mt-3.5 text-sm font-normal leading-[1.65] text-muted-foreground"
                      : "mt-3.5 text-sm font-normal leading-[1.8] tracking-[0.01em] text-muted-foreground"
                  }
                >
                  {t(`home.features.${key}.description`)}
                </p>
              </Reveal>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
