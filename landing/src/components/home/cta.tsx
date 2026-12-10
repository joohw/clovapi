"use client";

import { useTranslation } from "react-i18next";
import { ClientDownloadButtons } from "@/components/home/client-download-buttons";
import { Reveal } from "@/components/home/reveal";

export function HomeCta() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  return (
    <section id="download" className="relative z-20 px-5 py-16 sm:px-6 md:py-24">
      <Reveal>
        <div className="relative mx-auto max-w-6xl border border-border/75 bg-card px-6 py-14 text-center sm:px-12 sm:py-16">
          <h2
            className={
              english
                ? "mx-auto max-w-2xl text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-foreground sm:text-[2rem]"
                : "mx-auto max-w-2xl text-2xl font-medium leading-[1.35] tracking-[0.015em] text-foreground sm:text-[2rem]"
            }
          >
            {t("home.ctaTitle")}
          </h2>
          <p
            className={
              english
                ? "mx-auto mt-3 max-w-xl text-base font-normal leading-[1.68] tracking-[-0.005em] text-muted-foreground"
                : "mx-auto mt-3 max-w-xl text-base font-normal leading-[1.85] tracking-[0.015em] text-muted-foreground"
            }
          >
            {t("home.ctaSubtitle")}
          </p>

          <div className="mt-8 flex justify-center">
            <ClientDownloadButtons align="center" />
          </div>
        </div>
      </Reveal>
    </section>
  );
}
