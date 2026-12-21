import { HomeFooter } from "@/components/home/footer";
import { SiteHeader } from "@/components/site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 pt-[var(--app-header-height)]">{children}</main>
      <HomeFooter />
    </>
  );
}
