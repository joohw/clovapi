import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { AppLanguage } from "@/i18n/config";
import { blogPathname } from "@/lib/blog-data";
import { getBlogPost } from "@/lib/blog-data.server";

const FEATURED_SLUGS = [
  "connect-claude-code-to-clovapi",
  "codex-subscription-to-local-api",
  "provider-model-routing-and-failover",
  "fix-404-v1-v1-and-protocol-mismatch-errors",
] as const;

type HomeFeaturedGuidesProps = {
  language: AppLanguage;
};

export function HomeFeaturedGuides({ language }: HomeFeaturedGuidesProps) {
  const english = language === "en";
  const posts = FEATURED_SLUGS.map((slug) => getBlogPost(slug, language)).filter(
    (post): post is NonNullable<typeof post> => post !== undefined,
  );

  if (posts.length === 0) return null;

  return (
    <section id="guides" className="relative z-[1] px-5 sm:px-6">
      <div className="mx-auto max-w-6xl border-t border-border py-20 sm:py-28">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-14">
          <div>
            <h2
              className={
                english
                  ? "text-2xl font-bold leading-[1.15] tracking-[-0.025em] text-foreground sm:text-[1.75rem]"
                  : "text-2xl font-bold leading-[1.28] tracking-[0.005em] text-foreground sm:text-[1.75rem]"
              }
            >
              {english ? "Guides & recipes" : "接入指南"}
            </h2>
            <p
              className={
                english
                  ? "mt-3 text-sm leading-[1.7] text-muted-foreground"
                  : "mt-3 text-sm leading-[1.85] tracking-[0.01em] text-muted-foreground"
              }
            >
              {english
                ? "Step-by-step setups for coding agents, OAuth routing, and protocol debugging."
                : "常见编程工具接入、OAuth 订阅转接与协议排错实战。"}
            </p>
            <Link
              href={`/${language}/blog`}
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-foreground transition-colors hover:text-muted-foreground"
            >
              <span>{english ? "Browse all posts" : "查看全部文章"}</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          <ul className="grid grid-cols-1 border-t border-l border-border sm:grid-cols-2">
            {posts.map((post) => (
              <li key={post.slug} className="border-r border-b border-border bg-background">
                <Link
                  href={`/${language}${blogPathname(post.slug)}`}
                  className="group flex h-full flex-col justify-between gap-4 p-5 transition-colors hover:bg-muted/50 sm:p-6"
                >
                  <div>
                    <h3
                      className={
                        english
                          ? "text-sm font-semibold leading-[1.45] text-foreground sm:text-[0.95rem]"
                          : "text-sm font-semibold leading-[1.55] tracking-[0.01em] text-foreground sm:text-[0.95rem]"
                      }
                    >
                      {post.title}
                    </h3>
                    <p
                      className={
                        english
                          ? "mt-2 line-clamp-2 text-xs leading-[1.65] text-muted-foreground"
                          : "mt-2 line-clamp-2 text-xs leading-[1.75] text-muted-foreground"
                      }
                    >
                      {post.description}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[0.7rem] text-muted-foreground transition-colors group-hover:text-foreground">
                    <span>{english ? "Read guide" : "阅读全文"}</span>
                    <ArrowRight
                      className="size-3 transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
