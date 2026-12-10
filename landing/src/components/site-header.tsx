"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Moon, Sun } from "lucide-react";
import type { AppLanguage } from "@/i18n/config";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";
import { applyThemeMode, persistThemeMode } from "@/lib/theme";
import styles from "./site-header.module.css";

export function SiteHeader() {
  const pathname = usePathname();
  const language: AppLanguage = pathname.startsWith("/en") ? "en" : "zh-CN";
  const english = language === "en";
  const home = localizedPath("/", language);
  const alternate = pathname.replace(/^\/(?:zh-CN|en)(?=\/|$)/, english ? "/zh-CN" : "/en");

  function toggleTheme() {
    const next = document.documentElement.classList.contains("dark") ? "light" : "dark";
    applyThemeMode(next);
    persistThemeMode(next);
  }

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href={home} className={styles.brand} aria-label={english ? "clovapi home" : "clovapi 首页"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/clover-light.svg" alt="" width={18} height={18} />
          <span>CLOVAPI</span>
        </Link>
        <nav className={styles.actions} aria-label={english ? "Primary navigation" : "主导航"}>
          <Link
            href={localizedPath("/blog", language)}
            className={styles.modelsLink}
            aria-current={pathname.startsWith(localizedPath("/blog", language)) ? "page" : undefined}
          >
            {english ? "Articles" : "博客"}
          </Link>
          <Link
            href={localizedPath("/about", language)}
            className={styles.modelsLink}
            aria-current={pathname === localizedPath("/about", language) ? "page" : undefined}
          >
            {english ? "About" : "关于"}
          </Link>
          <Link
            href={alternate}
            hrefLang={english ? "zh-CN" : "en"}
            className={styles.language}
            aria-label={english ? "切换到中文" : "Switch to English"}
          >
            {english ? "中" : "EN"}
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className={styles.themeButton}
            aria-label={english ? "Toggle color theme" : "切换明暗主题"}
          >
            <Sun size={16} className={styles.sun} />
            <Moon size={15} className={styles.moon} />
          </button>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.consoleLink}
          >
            GitHub
            <ArrowUpRight size={14} aria-hidden />
          </a>
        </nav>
      </div>
    </header>
  );
}
