"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AppLanguage } from "@/i18n/config";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";

export function HomeFooter() {
  const pathname = usePathname();
  const language: AppLanguage = pathname.startsWith("/en") ? "en" : "zh-CN";
  const english = language === "en";

  return (
    <footer className="relative z-[1] border-t border-border/60 px-5 py-8 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <Link
            href={localizedPath("/", language)}
            className="font-semibold tracking-[0.1em] text-foreground transition-colors hover:text-muted-foreground"
          >
            CLOVAPI
          </Link>
          <span>{english ? "Local unified AI API gateway" : "本地统一 AI API 网关"}</span>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link href={localizedPath("/docs", language)} className="text-muted-foreground hover:text-foreground">
            {english ? "Docs" : "文档"}
          </Link>
          <Link href={localizedPath("/models", language)} className="text-muted-foreground hover:text-foreground">
            {english ? "Presets" : "预设与模型"}
          </Link>
          <Link href={localizedPath("/blog", language)} className="text-muted-foreground hover:text-foreground">
            {english ? "Blog" : "博客"}
          </Link>
          <Link href={localizedPath("/about", language)} className="text-muted-foreground hover:text-foreground">
            {english ? "About" : "关于"}
          </Link>
          <Link href={localizedPath("/privacy", language)} className="text-muted-foreground hover:text-foreground">
            {english ? "Privacy" : "隐私"}
          </Link>
          <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground">
            GitHub
          </a>
          <a
            href="https://www.npmjs.com/package/@clovapi/cli"
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground"
          >
            npm
          </a>
        </div>
      </div>
    </footer>
  );
}
