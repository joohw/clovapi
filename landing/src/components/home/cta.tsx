"use client";

import { useTranslation } from "react-i18next";
import { ClientDownloadButtons } from "@/components/home/client-download-buttons";
import { Reveal } from "@/components/home/reveal";

export function HomeCta() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");

  return (
    <section id="download" className="relative z-20 px-5 sm:px-6">
      <div className="mx-auto max-w-6xl border-t border-border py-20 sm:py-32">
        <Reveal>
          <div className="relative border border-[#262626] bg-[#0e0e0e] px-8 py-16 text-[#fafafa] sm:px-16 sm:py-22">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
              aria-hidden
            />
            <div
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{
                backgroundImage:
                  "radial-gradient(ellipse 70% 55% at 50% 0%, rgba(255,255,255,0.06), transparent 65%), radial-gradient(rgba(255,255,255,0.11) 1px, transparent 1px)",
                backgroundSize: "100% 100%, 16px 16px",
                backgroundPosition: "0 0, 0 100%",
              }}
              aria-hidden
            />
            <div className="relative z-[1] max-w-2xl">
              <h2
                className={
                  english
                    ? "text-3xl font-bold leading-[1.12] tracking-[-0.03em] text-[#fafafa] sm:text-[2.35rem]"
                    : "text-3xl font-bold leading-[1.24] tracking-[0.005em] text-[#fafafa] sm:text-[2.35rem]"
                }
              >
                {t("home.ctaTitle")}
              </h2>
              <p
                className={
                  english
                    ? "mt-4 text-sm leading-[1.7] text-white/65 sm:text-base"
                    : "mt-4 text-sm leading-[1.85] tracking-[0.01em] text-white/65 sm:text-base"
                }
              >
                {t("home.ctaSubtitle")}
              </p>

              <div className="mt-8">
                <ClientDownloadButtons align="start" variant="onDark" />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
