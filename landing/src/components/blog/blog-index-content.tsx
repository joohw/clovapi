import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { LandingBackdrop } from "@/components/home/landing-backdrop";
import type { AppLanguage } from "@/i18n/config";
import { blogPathname, type BlogPostMeta } from "@/lib/blog-data";
import { localizedPath } from "@/lib/seo-data";

type BlogIndexContentProps = {
  posts: BlogPostMeta[];
  language: AppLanguage;
};

export function BlogIndexContent({ posts, language }: BlogIndexContentProps) {
  const english = language === "en";

  return (
    <div className="page-wrap relative">
      <LandingBackdrop />
      <div className="site-container page-content page-content--with-bottom relative z-[1]">
        <h1
          className={
            english
              ? "text-balance text-3xl font-medium leading-[1.18] tracking-[-0.02em] text-foreground sm:text-[2.5rem]"
              : "text-balance text-3xl font-medium leading-[1.3] tracking-[0.015em] text-foreground sm:text-[2.5rem]"
          }
        >
          {english ? "Articles" : "博客"}
        </h1>
        <p
          className={
            english
              ? "mt-3 max-w-2xl text-base font-normal leading-[1.68] tracking-[-0.005em] text-muted-foreground"
              : "mt-3 max-w-2xl text-base font-normal leading-[1.85] tracking-[0.015em] text-muted-foreground"
          }
        >
          {english
            ? "Local unified gateway, OAuth subscriptions, and SQLite call debugging."
            : "本地统一网关、OAuth 订阅接入与 SQLite 日志调试。"}
        </p>

        <div className="mt-12 divide-y divide-border/75 border-y border-border/75">
          {posts.map((post) => (
            <Link
              key={post.slug}
              href={localizedPath(blogPathname(post.slug), language)}
              className="group -mx-3 grid grid-cols-1 items-baseline gap-2 px-3 py-7 transition-colors duration-200 hover:bg-muted/25 sm:grid-cols-4 sm:gap-8"
            >
              <div className="sm:col-span-1">
                <time
                  dateTime={post.date || undefined}
                  className="font-mono text-xs text-muted-foreground"
                >
                  {post.date || (post.kind === "guide" ? (english ? "Tutorial" : "教程") : (english ? "Article" : "文章"))}
                </time>
              </div>

              <div className="sm:col-span-3">
                <h2 className="flex items-center justify-between gap-4 text-base font-medium text-foreground">
                  <span>{post.title}</span>
                  <ArrowUpRight
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                    aria-hidden
                  />
                </h2>
                <p
                  className={
                    english
                      ? "mt-2 max-w-2xl text-sm font-normal leading-[1.68] text-muted-foreground"
                      : "mt-2 max-w-2xl text-sm font-normal leading-[1.82] tracking-[0.01em] text-muted-foreground"
                  }
                >
                  {post.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
