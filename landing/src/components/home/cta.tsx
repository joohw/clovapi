"use client";

import Link from "next/link";
import { FaApple, FaWindows } from "react-icons/fa";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  actionButtonPrimaryClass,
  actionButtonSecondaryClass,
} from "@/components/home/client-download-buttons";
import { getDesktopDownloadUrls } from "@/lib/downloads";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";

export function HomeCta() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh-CN";
  const english = language === "en";
  const { mac, windows } = getDesktopDownloadUrls();

  return (
    <section id="download" className="relative z-[1] border-t border-border/60 px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-4xl rounded-xl border border-border/80 bg-card px-6 py-10 text-center sm:px-10 sm:py-14">
        <h2
          className={
            english
              ? "text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-foreground sm:text-[1.95rem]"
              : "text-2xl font-medium leading-[1.38] tracking-[0.015em] text-foreground sm:text-[1.95rem]"
          }
        >
          {t("home.ctaTitle")}
        </h2>
        <p
          className={
            english
              ? "mx-auto mt-3 max-w-2xl text-sm leading-[1.68] tracking-[-0.005em] text-muted-foreground sm:text-base"
              : "mx-auto mt-3 max-w-2xl text-sm leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-base"
          }
        >
          {t("home.ctaSubtitle")}
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a href={mac} className={actionButtonPrimaryClass} download rel="noopener noreferrer">
            <FaApple className="size-4 shrink-0" aria-hidden />
            {t("home.downloadMac")}
          </a>
          <a href={windows} className={actionButtonSecondaryClass} download rel="noopener noreferrer">
            <FaWindows className="size-4 shrink-0" aria-hidden />
            {t("home.downloadWindows")}
          </a>
          <Link href={localizedPath("/blog", language)} className={actionButtonSecondaryClass}>
            {english ? "Read Articles" : "技术文章"}
            <ArrowUpRight className="size-4 shrink-0" aria-hidden />
          </Link>
          <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className={actionButtonSecondaryClass}>
            {t("home.ctaGithub")}
            <ArrowUpRight className="size-4 shrink-0" aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}
