"use client";

import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FAQ_ITEMS } from "@/lib/seo-data";

export function HomeFaq() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage?.startsWith("en") ? "en" : "zh-CN";
  const items = FAQ_ITEMS[language];

  return (
    <section id="faq" className="relative z-[1] border-t border-border/60 px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1fr_2fr] lg:gap-12">
        <div>
          <h2 className="text-2xl font-medium leading-[1.4] tracking-[0.01em] text-foreground sm:text-3xl">
            {language === "en" ? "Questions & answers" : "常见问题"}
          </h2>
          <p className="mt-3 text-sm leading-[1.85] tracking-[0.015em] text-muted-foreground sm:text-base">
            {language === "en"
              ? "Architecture, endpoints, protocol transcoding, and local storage details."
              : "关于统一本地网关地址、路由规则、协议转换与本地存储的常见问题。"}
          </p>
        </div>

        <div className="divide-y divide-border/70 border-y border-border/70">
          {items.map((item) => (
            <details key={item.question} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-base font-medium leading-[1.6] text-foreground [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="pb-5 pr-8 text-sm leading-[1.85] tracking-[0.01em] text-muted-foreground">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
