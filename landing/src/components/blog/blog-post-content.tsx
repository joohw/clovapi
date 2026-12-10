import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { LandingBackdrop } from "@/components/home/landing-backdrop";
import type { AppLanguage } from "@/i18n/config";
import { blogPathname, type BlogPostMeta } from "@/lib/blog-data";
import { localizedPath } from "@/lib/seo-data";
import { GITHUB_REPO_URL } from "@/lib/site";

type LocalizedBlogPost = {
  meta: BlogPostMeta;
  html: string;
};

type BlogPostContentProps = {
  post: LocalizedBlogPost;
  related: BlogPostMeta[];
  language: AppLanguage;
};

export function BlogPostContent({ post, related, language }: BlogPostContentProps) {
  const english = language === "en";

  return (
    <div className="page-wrap relative">
      <LandingBackdrop />
      <article className="site-container page-content page-content--with-bottom relative z-[1]">
        <nav className="text-xs text-muted-foreground">
          <Link href={localizedPath("/blog", language)} className="hover:text-foreground">
            {english ? "Articles" : "博客"}
          </Link>
          <span className="mx-2">/</span>
          <span className="text-foreground">{post.meta.title}</span>
        </nav>

        <header className="mt-6 max-w-3xl">
          <h1
            className={
              english
                ? "text-3xl font-medium leading-[1.18] tracking-[-0.02em] text-foreground sm:text-4xl"
                : "text-3xl font-medium leading-[1.32] tracking-[0.015em] text-foreground sm:text-4xl"
            }
          >
            {post.meta.title}
          </h1>
          {post.meta.date ? (
            <time dateTime={post.meta.date} className="mt-3 block font-mono text-xs text-muted-foreground">
              {post.meta.date}
            </time>
          ) : null}
          <p
            className={
              english
                ? "mt-4 text-base font-normal leading-[1.68] text-muted-foreground"
                : "mt-4 text-base font-normal leading-[1.85] tracking-[0.015em] text-muted-foreground"
            }
          >
            {post.meta.description}
          </p>
        </header>

        <div className="blog-prose mt-10 max-w-3xl" dangerouslySetInnerHTML={{ __html: post.html }} />

        <aside className="mt-14 max-w-3xl border-t border-border/75 pt-8">
          <p className="text-sm font-normal leading-relaxed text-muted-foreground">
            {english ? "Published and maintained by " : "发布与维护："}
            <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className="text-foreground hover:underline">
              clovapi contributors
            </a>
            {english ? ". Source and change history are public." : "。源代码与变更记录公开可查。"}
          </p>

          {related.length ? (
            <div className="mt-8">
              <h2 className="text-base font-medium text-foreground">
                {english ? "Related articles" : "相关文章"}
              </h2>
              <ul className="mt-3 divide-y divide-border/65 border-y border-border/65">
                {related.map((item) => (
                  <li key={item.slug}>
                    <Link
                      href={localizedPath(blogPathname(item.slug), language)}
                      className="group flex items-center justify-between gap-4 py-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <span>{item.title}</span>
                      <ArrowUpRight className="size-3.5 shrink-0 opacity-60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>

        <footer className="mt-10 max-w-3xl pt-4">
          <Link href={localizedPath("/blog", language)} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
            {english ? "Back to articles" : "返回博客"}
          </Link>
          <span className="mx-3 text-muted-foreground">·</span>
          <Link href={localizedPath("/skill", language)} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
            {english ? "View Skill" : "查看 Skill"}
          </Link>
        </footer>
      </article>
    </div>
  );
}
