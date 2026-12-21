import { notFound } from "next/navigation";
import { HomeArchitecture } from "@/components/home/architecture";
import { HomeCta } from "@/components/home/cta";
import { HomeDeveloperFirst } from "@/components/home/developer-first";
import { HomeFaq } from "@/components/home/faq";
import { HomeFeaturedGuides } from "@/components/home/featured-guides";
import { HomeFeatures } from "@/components/home/features";
import { HomeHero } from "@/components/home/hero";
import { LandingBackdrop } from "@/components/home/landing-backdrop";
import { StructuredData } from "@/components/structured-data";
import { isAppLanguage } from "@/i18n/config";
import { buildFaqJsonLd, buildPageMetadata } from "@/lib/seo";
import { PUBLIC_SITE_URL } from "@/lib/site";

type HomePageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: HomePageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) return {};
  return buildPageMetadata("home", locale);
}

export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) notFound();
  const faqLd = buildFaqJsonLd({ siteUrl: PUBLIC_SITE_URL, language: locale });

  return (
    <div className="relative flex min-h-full flex-col">
      <StructuredData data={faqLd} />
      <LandingBackdrop />
      <HomeHero />
      <HomeArchitecture />
      <HomeFeatures />
      <HomeDeveloperFirst />
      <HomeFeaturedGuides language={locale} />
      <HomeFaq />
      <HomeCta />
    </div>
  );
}
