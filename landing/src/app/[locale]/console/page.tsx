import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlatformConsole } from "@/components/platform/platform-console";
import { isAppLanguage } from "@/i18n/config";

type ConsolePageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: ConsolePageProps): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "en" ? "Local Web UI & Desktop · clovapi" : "本地控制台与桌面端 · clovapi",
    description: locale === "en"
      ? "Launch the embedded clovapi Web UI with clovapi serve (http://127.0.0.1:27484) or download the Clov API Proxy desktop app."
      : "使用 clovapi serve 打开本地内置 Web UI（http://127.0.0.1:27484），或下载 Clov API代理 Electron 桌面应用。",
  };
}

export default async function ConsolePage({ params }: ConsolePageProps) {
  const { locale } = await params;
  if (!isAppLanguage(locale)) notFound();
  return <PlatformConsole language={locale} />;
}
