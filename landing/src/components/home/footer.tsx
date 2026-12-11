"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, Globe } from "lucide-react";
import { FaGithub, FaNpm } from "react-icons/fa";
import type { AppLanguage } from "@/i18n/config";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

const NPM_PACKAGE_URL = "https://www.npmjs.com/package/@clovapi/cli";

const LANGUAGE_OPTIONS: ReadonlyArray<{ code: AppLanguage; label: string }> = [
  { code: "zh-CN", label: "简体中文" },
  { code: "en", label: "English" },
];

export function HomeFooter() {
  const pathname = usePathname();
  const language: AppLanguage = pathname.startsWith("/en") ? "en" : "zh-CN";
  const english = language === "en";
  const home = localizedPath("/", language);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!langMenuOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!langMenuRef.current?.contains(event.target as Node)) {
        setLangMenuOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLangMenuOpen(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [langMenuOpen]);

  function pathForLanguage(target: AppLanguage) {
    if (/^\/(?:zh-CN|en)(?=\/|$)/.test(pathname)) {
      return pathname.replace(/^\/(?:zh-CN|en)(?=\/|$)/, `/${target}`);
    }
    return `/${target}`;
  }

  const activeLanguageLabel =
    LANGUAGE_OPTIONS.find((item) => item.code === language)?.label ?? "简体中文";

  const productLinks = [
    { label: english ? "Home" : "首页", href: home },
    { label: english ? "Architecture" : "工作原理", href: `${home}#architecture` },
    { label: english ? "Download" : "下载客户端", href: `${home}#download` },
    { label: english ? "FAQ" : "常见问题", href: `${home}#faq` },
  ];

  const resourceLinks = [
    { label: english ? "Articles" : "博客", href: localizedPath("/blog", language) },
    { label: "Skill", href: localizedPath("/skill", language) },
    { label: english ? "About" : "关于", href: localizedPath("/about", language) },
    { label: english ? "Privacy" : "隐私说明", href: localizedPath("/privacy", language) },
  ];

  const developerLinks = [
    { label: "GitHub", href: GITHUB_REPO_URL },
    { label: "@clovapi/cli", href: NPM_PACKAGE_URL },
    { label: english ? "Releases" : "版本发布", href: `${GITHUB_REPO_URL}/releases` },
    { label: english ? "Issues" : "问题反馈", href: `${GITHUB_REPO_URL}/issues` },
  ];

  return (
    <footer className="relative z-[1] border-t border-border bg-background px-5 pt-18 pb-12 sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-6xl">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Brand column */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-5">
            <div>
              <Link
                href={home}
                className="inline-flex items-center gap-2 text-foreground transition-opacity hover:opacity-80"
                aria-label={english ? "clovapi home" : "clovapi 首页"}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/clover-light.svg"
                  alt=""
                  width={20}
                  height={20}
                  className="size-5 shrink-0 dark:invert"
                />
                <span className="text-base font-semibold tracking-[-0.02em]">clovapi</span>
              </Link>

              <p
                className={
                  english
                    ? "mt-3 max-w-xs text-sm leading-[1.65] text-muted-foreground"
                    : "mt-3 max-w-xs text-sm leading-[1.8] tracking-[0.01em] text-muted-foreground"
                }
              >
                {english
                  ? "The simplest way to manage multiple APIs and subscriptions."
                  : "管理多个 API 与订阅的最简单方式。"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub"
                className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
              >
                <FaGithub className="size-4" aria-hidden />
              </a>
              <a
                href={NPM_PACKAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="npm"
                className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
              >
                <FaNpm className="size-4" aria-hidden />
              </a>
            </div>
          </div>

          {/* Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            <div>
              <h3 className="text-xs font-medium tracking-[0.04em] text-foreground">
                {english ? "Product" : "产品"}
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {productLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-medium tracking-[0.04em] text-foreground">
                {english ? "Resources" : "资源"}
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {resourceLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h3 className="text-xs font-medium tracking-[0.04em] text-foreground">
                {english ? "Developers" : "开发者"}
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {developerLinks.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <span>{item.label}</span>
                      <ArrowUpRight
                        className="size-3.5 text-muted-foreground/60 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
                        aria-hidden
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom meta bar */}
        <div className="mt-12 flex flex-col gap-3 border-t border-border/65 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>© 2026 clovapi</span>
            <span className="text-border" aria-hidden>
              ·
            </span>
            <span>{english ? "Local-first & open source" : "本地优先 · 开源免费"}</span>
          </div>

          <div ref={langMenuRef} className="relative inline-flex self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setLangMenuOpen((open) => !open)}
              aria-expanded={langMenuOpen}
              aria-haspopup="menu"
              aria-label={english ? "Select language" : "选择语言"}
              className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
            >
              <Globe className="size-3.5 shrink-0" aria-hidden />
              <span>{activeLanguageLabel}</span>
              <ChevronDown
                className={cn(
                  "size-3.5 shrink-0 transition-transform duration-200",
                  langMenuOpen && "rotate-180",
                )}
                aria-hidden
              />
            </button>

            {langMenuOpen ? (
              <div
                role="menu"
                aria-label={english ? "Language options" : "语言列表"}
                className="absolute right-0 bottom-[calc(100%+0.4rem)] z-30 min-w-[8.5rem] rounded-none border border-border bg-card p-1 shadow-xl"
              >
                {LANGUAGE_OPTIONS.map((option) => {
                  const active = option.code === language;
                  return (
                    <Link
                      key={option.code}
                      role="menuitemradio"
                      aria-checked={active}
                      href={pathForLanguage(option.code)}
                      hrefLang={option.code}
                      onClick={() => setLangMenuOpen(false)}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-sm px-2.5 py-1.5 text-xs transition-colors hover:bg-muted/70",
                        active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{option.label}</span>
                      {active ? <Check className="size-3.5 shrink-0 text-foreground" aria-hidden /> : null}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
