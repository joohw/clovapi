"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { SiteHeader } from "@/components/site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const isDocs = segment === "docs";

  return (
    <>
      <SiteHeader />
      <main className={isDocs ? undefined : "pt-[var(--app-header-height)]"}>{children}</main>
    </>
  );
}
