"use client";

import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type ScanHeadingProps = Omit<HTMLAttributes<HTMLHeadingElement>, "children"> & {
  text: string;
  as?: "h1" | "h2" | "h3";
};

type TextLine = { left: number; top: number; width: number; height: number };
type Layout = { width: number; lines: TextLine[] };

const DURATION = 780;
const STAGGER = 180;
const EASING = "cubic-bezier(.65,0,.35,1)";

// Monochrome three-band scan layers matching light & dark themes.
const COVER_CLASSES = [
  "bg-foreground/20",
  "bg-foreground/55",
  "bg-foreground",
] as const;

function HeadingText({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, index) => (
        <span className="block" key={index}>
          {line}
        </span>
      ))}
    </>
  );
}

function ScanHeadingContent({ as: Tag = "h1", text, className, ...props }: ScanHeadingProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const source = useRef<HTMLSpanElement>(null);
  const started = useRef(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [visible, setVisible] = useState(false);
  const [complete, setComplete] = useState(false);

  useLayoutEffect(() => {
    const element = heading.current;
    const textElement = source.current;
    if (!element || !textElement) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let alive = true;
    let measuredWidth = 0;

    const finish = () => {
      if (alive) setComplete(true);
    };

    const measure = () => {
      if (!alive) return;
      if (reduced.matches || typeof element.animate !== "function") {
        finish();
        return;
      }

      const bounds = element.getBoundingClientRect();
      if (!bounds.width) return;

      if (started.current) {
        if (Math.abs(bounds.width - measuredWidth) > 1) finish();
        return;
      }

      measuredWidth = bounds.width;
      const style = getComputedStyle(element);
      const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.25;
      const range = document.createRange();
      const walker = document.createTreeWalker(textElement, NodeFilter.SHOW_TEXT);
      const lines: TextLine[] = [];
      let node: Node | null;

      while ((node = walker.nextNode())) {
        range.selectNodeContents(node);
        for (const rect of Array.from(range.getClientRects())) {
          if (rect.width < 1) continue;
          const top = rect.top - bounds.top - (lineHeight - rect.height) / 2;
          const left = rect.left - bounds.left;
          const existing = lines.find((line) => Math.abs(line.top - top) < 2);
          if (existing) {
            const right = Math.max(existing.left + existing.width, left + rect.width);
            existing.left = Math.min(existing.left, left);
            existing.width = right - existing.left;
          } else {
            lines.push({ left, top, width: rect.width, height: lineHeight });
          }
        }
      }

      lines.sort((a, b) => a.top - b.top || a.left - b.left);
      if (!lines.length) {
        finish();
        return;
      }
      setLayout({ width: bounds.width, lines });
    };

    const resize = new ResizeObserver(() => {
      if (document.fonts.status === "loaded") measure();
    });
    resize.observe(element);

    const onMotionChange = () => {
      if (reduced.matches) finish();
    };
    reduced.addEventListener("change", onMotionChange);
    void document.fonts.ready.then(measure);

    return () => {
      alive = false;
      resize.disconnect();
      reduced.removeEventListener("change", onMotionChange);
    };
  }, []);

  useEffect(() => {
    if (!heading.current || complete) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(heading.current);
    return () => observer.disconnect();
  }, [complete]);

  useEffect(() => {
    const element = heading.current;
    if (!element || !layout || !visible || complete) return;

    started.current = true;
    let alive = true;
    const animations: Animation[] = [];

    element.querySelectorAll<HTMLElement>("[data-scan-row]").forEach((row, index) => {
      const copy = row.querySelector<HTMLElement>("[data-scan-copy]");
      if (!copy) return;

      const options: KeyframeAnimationOptions = {
        duration: DURATION,
        delay: 60 + index * STAGGER,
        fill: "both",
      };

      animations.push(
        copy.animate(
          [
            { opacity: 0, offset: 0 },
            { opacity: 0, offset: 0.5 },
            { opacity: 1, offset: 0.5 },
            { opacity: 1, offset: 1 },
          ],
          options,
        ),
      );

      row.querySelectorAll<HTMLElement>("[data-scan-cover]").forEach((cover, layer) => {
        animations.push(
          cover.animate(
            [
              { transform: "translateX(-101%)", offset: 0 },
              { transform: "translateX(-101%)", offset: layer * 0.08, easing: EASING },
              { transform: "translateX(0)", offset: 0.3 + layer * 0.08 },
              { transform: "translateX(0)", offset: 0.64 - layer * 0.08, easing: EASING },
              { transform: "translateX(101%)", offset: 1 - layer * 0.08 },
              { transform: "translateX(101%)", offset: 1 },
            ],
            options,
          ),
        );
      });
    });

    void Promise.all(animations.map((animation) => animation.finished))
      .then(() => {
        if (alive) setComplete(true);
      })
      .catch(() => {});

    return () => {
      alive = false;
      animations.forEach((animation) => animation.cancel());
    };
  }, [layout, visible, complete]);

  return (
    <Tag
      {...props}
      ref={heading}
      className={cn("relative", className)}
      aria-label={props["aria-label"] ?? text.replace(/\n/g, " ")}
      data-scan-heading
      data-scan-complete={complete}
    >
      <span ref={source} className={cn("block", !complete && "opacity-0 motion-reduce:opacity-100")}>
        <HeadingText text={text} />
      </span>
      {!complete && layout ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 motion-reduce:hidden">
          {layout.lines.map((line, index) => (
            <span key={index} data-scan-row className="absolute block overflow-hidden" style={line}>
              <span
                data-scan-copy
                className="absolute block opacity-0"
                style={{ left: -line.left, top: -line.top, width: layout.width }}
              >
                <HeadingText text={text} />
              </span>
              {COVER_CLASSES.map((color, layer) => (
                <span
                  key={layer}
                  data-scan-cover
                  data-scan-layer={layer}
                  className={cn("absolute inset-0 block", color)}
                  style={{ transform: "translateX(-101%)" }}
                />
              ))}
            </span>
          ))}
        </span>
      ) : null}
    </Tag>
  );
}

export function ScanHeading(props: ScanHeadingProps) {
  return <ScanHeadingContent key={props.text} {...props} />;
}
