import type { Metadata } from "next";
import type { AppLanguage } from "@/i18n/config";
import {
  hreflangUrl,
  pathnameForPage,
  resolvePageCopy,
  type SeoPageKey,
} from "@/lib/seo-data";
import { normalizePath, PUBLIC_SITE_URL, SITE_NAME } from "@/lib/site";

export type { FaqItem, SeoPageKey } from "@/lib/seo-data";
export {
  buildBaseJsonLdGraph,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  FAQ_ITEMS,
} from "@/lib/seo-data";

export function buildPageMetadata(page: SeoPageKey, language: AppLanguage): Metadata {
  const siteUrl = PUBLIC_SITE_URL;
  const pathname = pathnameForPage(page);
  const { title, description, keywords, ogImage } = resolvePageCopy(page, language);
  const hasSharingImage = page === "home" || page === "about" || page === "blog";

  const canonical = hreflangUrl(siteUrl, normalizePath(pathname), language);
  return {
    metadataBase: new URL(siteUrl),
    title,
    description,
    keywords,
    applicationName: SITE_NAME,
    authors: [{ name: SITE_NAME, url: siteUrl }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    category: "developer tools",
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-snippet": -1,
        "max-image-preview": "large",
        "max-video-preview": -1,
      },
    },
    alternates: {
      canonical,
      languages: {
        "zh-CN": hreflangUrl(siteUrl, pathname, "zh-CN"),
        en: hreflangUrl(siteUrl, pathname, "en"),
        "x-default": hreflangUrl(siteUrl, pathname, "zh-CN"),
      },
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      url: canonical,
      locale: language === "zh-CN" ? "zh_CN" : "en_US",
      alternateLocale: language === "zh-CN" ? ["en_US"] : ["zh_CN"],
      images: [
        {
          url: `${siteUrl}${ogImage}`,
          width: hasSharingImage ? 1200 : 720,
          height: hasSharingImage ? 630 : 760,
          alt: title,
        },
      ],
    },
    twitter: {
      card: hasSharingImage ? "summary_large_image" : "summary",
      title,
      description,
      images: [`${siteUrl}${ogImage}`],
    },
  };
}
