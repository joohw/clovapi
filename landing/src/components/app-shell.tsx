"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { HomeFooter } from "@/components/home/footer";
import { SiteHeader } from "@/components/site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const isDocs = segment === "docs";

  return (
    <>
      <SiteHeader />
      <main className={isDocs ? undefined : "flex-1 pt-[var(--app-header-height)]"}>{children}</main>
      {isDocs ? null : <HomeFooter />}
    </>
  );
}
