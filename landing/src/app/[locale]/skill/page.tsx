"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast-provider";
import { resolveClientPublicSiteUrl } from "@/lib/site";
import styles from "@/app/page.module.css";

export default function SkillPage() {
  const { t, i18n } = useTranslation();
  const english = i18n.language.startsWith("en");
  const { showError, showSuccess } = useToast();
  const [clientOrigin, setClientOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setClientOrigin(window.location.origin);
  }, []);

  const skillUrl = useMemo(() => {
    const origin = resolveClientPublicSiteUrl(clientOrigin);
    return `${origin}/skill.md`;
  }, [clientOrigin]);

  const prompt = useMemo(() => t("skill.prompt", { url: skillUrl }), [skillUrl, t]);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      showSuccess(t("skill.copied"));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showError(t("skill.copyFailed"));
    }
  }

  return (
    <div className="page-wrap relative">
      <div className="site-container page-content page-content--with-bottom relative z-[1]">
        <h1
          className={
            english
              ? "text-3xl font-medium leading-[1.18] tracking-[-0.02em] text-foreground sm:text-4xl"
              : "text-3xl font-medium leading-[1.32] tracking-[0.015em] text-foreground sm:text-4xl"
          }
        >
          {t("skill.title")}
        </h1>
        <p
          className={
            english
              ? "mt-3 max-w-2xl text-base leading-[1.68] tracking-[-0.005em] text-muted-foreground"
              : "mt-3 max-w-2xl text-base leading-[1.85] tracking-[0.015em] text-muted-foreground"
          }
        >
          {t("skill.subtitle")}
        </p>

        <div className={`${styles.terminalCard} mt-8 max-w-3xl`}>
          <div className={styles.terminalHeader}>
            <span className="text-xs text-muted-foreground">{t("skill.promptLabel")}</span>
            <button
              type="button"
              className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border/70 bg-background px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              onClick={() => void copyPrompt()}
            >
              {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              <span>{copied ? t("skill.copied") : t("skill.copy")}</span>
            </button>
          </div>
          <p className="p-4 font-mono text-sm leading-relaxed text-foreground sm:p-5 sm:text-[0.92rem]">
            {prompt}
          </p>
        </div>
      </div>
    </div>
  );
}
