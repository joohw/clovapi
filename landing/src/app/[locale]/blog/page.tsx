import { notFound } from "next/navigation";
import { BlogIndexContent } from "@/components/blog/blog-index-content";
import { StructuredData } from "@/components/structured-data";
import { isAppLanguage } from "@/i18n/config";
import { blogPathname } from "@/lib/blog-data";
import { getAllBlogPosts } from "@/lib/blog-data.server";
import { buildPageMetadata } from "@/lib/seo";
import { buildBreadcrumbJsonLd, localizedPath } from "@/lib/seo-data";
import { PUBLIC_SITE_URL } from "@/lib/site";

type BlogIndexPageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: BlogIndexPageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) return {};
  return buildPageMetadata("blog", locale);
}

export default async function BlogIndexPage({ params }: BlogIndexPageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) notFound();
  const english = locale === "en";
  const posts = getAllBlogPosts(locale);
  const pageUrl = `${PUBLIC_SITE_URL}${localizedPath("/blog", locale)}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${pageUrl}#collection`,
        url: pageUrl,
        name: english ? "Articles · clovapi" : "技术博客 · clovapi",
        inLanguage: locale,
        mainEntity: {
          "@type": "ItemList",
          itemListElement: posts.map((post, index) => ({
            "@type": "ListItem",
            position: index + 1,
            url: `${PUBLIC_SITE_URL}${localizedPath(blogPathname(post.slug), locale)}`,
            name: post.title,
          })),
        },
      },
      buildBreadcrumbJsonLd({
        siteUrl: PUBLIC_SITE_URL,
        language: locale,
        items: [
          { name: english ? "Home" : "首页", pathname: "/" },
          { name: english ? "Articles" : "博客", pathname: "/blog" },
        ],
      }),
    ],
  };

  return (
    <>
      <StructuredData data={jsonLd} />
      <BlogIndexContent posts={posts} language={locale} />
    </>
  );
}
