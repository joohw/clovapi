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
    <section id="faq" className="relative z-10 px-5 py-16 sm:px-6 md:py-24">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-4 lg:gap-12">
        <Reveal className="lg:col-span-1">
          <h2
            className={
              english
                ? "text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-foreground sm:text-[2rem]"
                : "text-2xl font-medium leading-[1.35] tracking-[0.015em] text-foreground sm:text-[2rem]"
            }
          >
            {english ? "FAQ" : "常见问题"}
          </h2>
          <p
            className={
              english
                ? "mt-3 text-base font-normal leading-[1.68] tracking-[-0.005em] text-muted-foreground"
                : "mt-3 text-base font-normal leading-[1.85] tracking-[0.015em] text-muted-foreground"
            }
          >
            {english
              ? "Gateway routes, failover, and local storage."
              : "网关地址、故障转移与本地存储。"}
          </p>
        </Reveal>

        <Reveal delay={100} className="lg:col-span-3">
          <div className="divide-y divide-border/75 border-y border-border/75">
            {items.map((item) => (
              <details key={item.question} className="group">
                <summary
                  className={
                    english
                      ? "flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-base font-medium leading-[1.5] tracking-[-0.01em] text-foreground transition-colors hover:text-muted-foreground [&::-webkit-details-marker]:hidden"
                      : "flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-base font-medium leading-[1.6] tracking-[0.01em] text-foreground transition-colors hover:text-muted-foreground [&::-webkit-details-marker]:hidden"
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
                      ? "pb-5 pr-8 text-sm font-normal leading-[1.68] text-muted-foreground"
                      : "pb-5 pr-8 text-sm font-normal leading-[1.85] tracking-[0.01em] text-muted-foreground"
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
