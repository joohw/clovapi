"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, Sun } from "lucide-react";
import { FaGithub } from "react-icons/fa";
import type { AppLanguage } from "@/i18n/config";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";
import { applyThemeMode, persistThemeMode, type ThemeMode } from "@/lib/theme";
import styles from "./site-header.module.css";

export function SiteHeader() {
  const pathname = usePathname();
  const language: AppLanguage = pathname.startsWith("/en") ? "en" : "zh-CN";
  const english = language === "en";
  const home = localizedPath("/", language);
  const alternate = pathname.replace(/^\/(?:zh-CN|en)(?=\/|$)/, english ? "/zh-CN" : "/en");

  function selectTheme(mode: ThemeMode) {
    applyThemeMode(mode);
    persistThemeMode(mode);
  }

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href={home} className={styles.brand} aria-label={english ? "clovapi home" : "clovapi 首页"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/clover-light.svg" alt="" width={22} height={22} />
          <span>clovapi</span>
        </Link>

        <nav className={styles.actions} aria-label={english ? "Primary navigation" : "主导航"}>
          <Link
            href={localizedPath("/blog", language)}
            className={styles.navLink}
            aria-current={pathname.startsWith(localizedPath("/blog", language)) ? "page" : undefined}
          >
            {english ? "Articles" : "博客"}
          </Link>
          <Link
            href={localizedPath("/about", language)}
            className={styles.navLink}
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
            {english ? "中文" : "EN"}
          </Link>

          <div
            className={styles.themeSegmented}
            role="group"
            aria-label={english ? "Color theme" : "主题切换"}
          >
            <button
              type="button"
              onClick={() => selectTheme("light")}
              className={`${styles.themeSegBtn} ${styles.themeSegLight}`}
              aria-label={english ? "Light theme" : "浅色模式"}
              title={english ? "Light" : "浅色"}
            >
              <Sun size={13} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => selectTheme("dark")}
              className={`${styles.themeSegBtn} ${styles.themeSegDark}`}
              aria-label={english ? "Dark theme" : "深色模式"}
              title={english ? "Dark" : "深色"}
            >
              <Moon size={13} aria-hidden />
            </button>
          </div>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.githubButton}
          >
            <FaGithub size={14} aria-hidden />
            <span>GitHub</span>
          </a>
        </nav>
      </div>
    </header>
  );
}
