import Link from "next/link";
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
      <div className="site-container page-content page-content--with-bottom relative z-[1]">
        <h1
          className={
            english
              ? "text-balance text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-foreground sm:text-3xl"
              : "text-balance text-2xl font-medium leading-[1.38] tracking-[0.015em] text-foreground sm:text-3xl"
          }
        >
          {english ? "Articles" : "博客"}
        </h1>
        <p
          className={
            english
              ? "mt-3 max-w-2xl text-base leading-[1.68] tracking-[-0.005em] text-muted-foreground"
              : "mt-3 max-w-2xl text-base leading-[1.85] tracking-[0.015em] text-muted-foreground"
          }
        >
          {english
            ? "Tutorials and posts on the local unified AI API gateway, subscription access, protocol transcoding, and debugging."
            : "教程和博客都在这里：本地统一 AI API 网关、订阅接入、协议转换与调用调试。"}
        </p>

        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {posts.map((post) => (
            <Link
              key={post.slug}
              href={localizedPath(blogPathname(post.slug), language)}
              className="group rounded-lg border border-border/60 bg-background p-5 transition-colors hover:border-border hover:bg-muted/20"
            >
              <span className="text-xs font-medium text-muted-foreground">
                {post.date || (post.kind === "guide" ? (english ? "Tutorial" : "教程") : (english ? "Blog" : "博客"))}
              </span>
              <h2 className="mt-2 font-semibold text-foreground group-hover:underline">{post.title}</h2>
              <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{post.description}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
