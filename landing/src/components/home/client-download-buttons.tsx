"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ChevronDown } from "lucide-react";
import { FaApple, FaLinux, FaWindows } from "react-icons/fa";
import { useTranslation } from "react-i18next";
import { getDesktopDownloadUrls, RELEASE_TAG } from "@/lib/downloads";
import { cn } from "@/lib/utils";

type OsKey = "macos" | "windows" | "linux";

type ClientDownloadButtonsProps = {
  align?: "start" | "center";
  variant?: "default" | "onDark";
  className?: string;
};

function detectOs(): OsKey {
  if (typeof navigator === "undefined") return "macos";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) return "windows";
  if (ua.includes("linux") && !ua.includes("android")) return "linux";
  return "macos";
}

export function ClientDownloadButtons({
  align = "start",
  variant = "default",
  className = "",
}: ClientDownloadButtonsProps) {
  const { i18n } = useTranslation();
  const english = i18n.language.startsWith("en");
  const { macArm64, macAmd64, windowsAmd64, windowsArm64, installScript } =
    getDesktopDownloadUrls();
  const [open, setOpen] = useState(false);
  const [osKey, setOsKey] = useState<OsKey>("macos");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOsKey(detectOs());
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const items = [
    {
      id: "macos-arm64" as const,
      label: "macOS (Apple Silicon)",
      meta: `arm64 · ${RELEASE_TAG} · .tar.gz`,
      href: macArm64,
      download: true as const,
      Icon: FaApple,
    },
    {
      id: "macos-amd64" as const,
      label: "macOS (Intel)",
      meta: `amd64 · ${RELEASE_TAG} · .tar.gz`,
      href: macAmd64,
      download: true as const,
      Icon: FaApple,
    },
    {
      id: "windows-amd64" as const,
      label: "Windows (x64)",
      meta: `amd64 · CLI + Tray · .zip`,
      href: windowsAmd64,
      download: true as const,
      Icon: FaWindows,
    },
    {
      id: "windows-arm64" as const,
      label: "Windows (ARM64)",
      meta: `arm64 · CLI + Tray · .zip`,
      href: windowsArm64,
      download: true as const,
      Icon: FaWindows,
    },
    {
      id: "linux" as const,
      label: "Linux",
      meta: "amd64 / arm64 · install.sh",
      href: installScript,
      download: "install.sh" as const,
      Icon: FaLinux,
    },
  ];

  const ActiveOsIcon =
    osKey === "windows" ? FaWindows : osKey === "linux" ? FaLinux : FaApple;

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative inline-flex",
        align === "center" ? "justify-center" : "justify-start",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "inline-flex h-10 min-h-10 cursor-pointer items-center justify-center gap-2.5 rounded-full px-5 text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45 sm:px-6",
          variant === "onDark"
            ? "bg-[#fafafa] text-[#0c0c0c] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] hover:bg-white/90"
            : "bg-foreground text-background hover:bg-foreground/86",
        )}
      >
        <ActiveOsIcon className="size-4 shrink-0" aria-hidden />
        <span>{english ? "Download" : "下载客户端"}</span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={english ? "Download options" : "选择下载平台"}
          className={cn(
            "absolute top-[calc(100%+0.5rem)] z-30 w-72 rounded-none border border-border bg-card p-1 shadow-xl",
            align === "center" ? "left-1/2 -translate-x-1/2" : "left-0",
          )}
        >
          {items.map(({ id, label, meta, href, download, Icon }) => (
            <a
              key={id}
              role="menuitem"
              href={href}
              download={download}
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="group flex items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none"
            >
              <span className="flex items-center gap-2.5">
                <Icon className="size-4 shrink-0 text-foreground" aria-hidden />
                <span>
                  <span className="block text-sm font-medium text-foreground">{label}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{meta}</span>
                </span>
              </span>
              <ArrowDownToLine
                className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-y-0.5 group-hover:text-foreground"
                aria-hidden
              />
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
