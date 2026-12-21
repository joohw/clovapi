"use client";

import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Reveal } from "@/components/home/reveal";
import { FAQ_ITEMS } from "@/lib/seo-data";

export function HomeFaq() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage?.startsWith("en") ? "en" : "zh-CN";
  const english = language === "en";
  const items = FAQ_ITEMS[language];

  return (
    <section id="faq" className="relative z-10 px-5 sm:px-6">
      <div className="mx-auto max-w-6xl border-t border-border py-20 sm:py-32">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
            <h2
              className={
                english
                  ? "text-3xl font-bold leading-[1.15] tracking-[-0.025em] text-foreground sm:text-[2.25rem]"
                  : "text-3xl font-bold leading-[1.28] tracking-[0.01em] text-foreground sm:text-[2.25rem]"
              }
            >
              {english ? "Frequently asked questions" : "常见问题"}
            </h2>
            <p
              className={
                english
                  ? "mt-3 text-sm leading-[1.7] text-muted-foreground sm:text-base"
                  : "mt-3 text-sm leading-[1.85] tracking-[0.01em] text-muted-foreground sm:text-base"
              }
            >
              {english
                ? "Gateway routes, failover, and local storage."
                : "网关地址、故障转移与本地存储。"}
            </p>
          </div>
        </Reveal>

        <Reveal delay={90} className="mx-auto mt-12 max-w-3xl sm:mt-14">
          <div className="divide-y divide-border border-y border-border">
            {items.map((item, index) => (
              <details key={item.question} open={index === 0} className="group">
                <summary
                  className={
                    english
                      ? "flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-sm font-medium leading-[1.5] text-foreground transition-colors hover:text-muted-foreground sm:text-[0.95rem] [&::-webkit-details-marker]:hidden"
                      : "flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-sm font-medium leading-[1.6] tracking-[0.01em] text-foreground transition-colors hover:text-muted-foreground sm:text-[0.95rem] [&::-webkit-details-marker]:hidden"
                  }
                >
                  <span>{item.question}</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <p
                  className={
                    english
                      ? "pb-6 pr-8 text-sm leading-[1.75] text-muted-foreground"
                      : "pb-6 pr-8 text-sm leading-[1.9] tracking-[0.01em] text-muted-foreground"
                  }
                >
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
