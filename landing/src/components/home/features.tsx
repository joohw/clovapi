"use client";

import { useTranslation } from "react-i18next";
import { Reveal } from "@/components/home/reveal";

const FEATURE_KEYS = ["gateway", "presets", "failover", "localControl"] as const;

export function HomeFeatures() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  return (
    <section id="features" className="relative z-[1] px-5 sm:px-6">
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
              {t("home.featuresTitle")}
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
                {t("home.featuresSubtitle")}
              </p>
            </Reveal>

            <div className="mt-12 grid grid-cols-1 border-t border-l border-border sm:mt-14 sm:grid-cols-2">
              {FEATURE_KEYS.map((key, index) => (
                <Reveal
                  key={key}
                  delay={index * 60}
                  className="border-r border-b border-border bg-gradient-to-b from-muted/25 to-background p-7 transition-colors hover:from-muted/45 sm:p-8"
                >
                  <h3 className="text-base font-semibold text-foreground">
                    {t(`home.features.${key}.title`)}
                  </h3>
                  <p
                    className={
                      english
                        ? "mt-2.5 text-sm leading-[1.72] text-muted-foreground"
                        : "mt-2.5 text-sm leading-[1.85] tracking-[0.01em] text-muted-foreground"
                    }
                  >
                    {t(`home.features.${key}.description`)}
                  </p>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
