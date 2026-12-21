"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy, Terminal } from "lucide-react";
import { FaNodeJs, FaWindows } from "react-icons/fa";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

type CliMethodId = "curl" | "powershell" | "npm";

type CliInstallItem = {
  id: CliMethodId;
  label: string;
  meta: string;
  command: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
};

const CLI_ITEMS: CliInstallItem[] = [
  {
    id: "powershell",
    label: "PowerShell",
    meta: "Windows",
    command: "irm https://clovapi.com/install.ps1 | iex",
    Icon: FaWindows,
  },
  {
    id: "curl",
    label: "curl",
    meta: "macOS / Linux",
    command: "curl -fsSL https://clovapi.com/install.sh | sh",
    Icon: Terminal,
  },
  {
    id: "npm",
    label: "npm",
    meta: "Node.js",
    command: "npm i -g @clovapi/cli",
    Icon: FaNodeJs,
  },
];

function detectDefaultCliMethod(): CliMethodId {
  if (typeof navigator === "undefined") return "curl";
  if (navigator.userAgent.toLowerCase().includes("win")) return "powershell";
  return "curl";
}

export function CliInstallButton({ className = "" }: { className?: string }) {
  const { i18n } = useTranslation();
  const english = i18n.language.startsWith("en");
  const [selectedId, setSelectedId] = useState<CliMethodId>("curl");
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedId(detectDefaultCliMethod());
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

  const activeItem =
    CLI_ITEMS.find((item) => item.id === selectedId) ?? CLI_ITEMS[0];
  const ActiveIcon = activeItem.Icon;

  async function copyCommand(command: string) {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div ref={containerRef} className={cn("relative inline-flex", className)}>
      <div className="inline-flex h-10 items-center rounded-full border border-border bg-card/80 font-mono text-xs text-foreground transition-colors hover:border-foreground/35">
        <button
          type="button"
          onClick={() => void copyCommand(activeItem.command)}
          aria-label={
            english
              ? `Copy CLI install command: ${activeItem.command}`
              : `复制 CLI 安装命令: ${activeItem.command}`
          }
          className="inline-flex h-full cursor-pointer items-center gap-2.5 rounded-l-full pl-4 pr-3 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
        >
          <ActiveIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="max-w-[260px] truncate sm:max-w-none">{activeItem.command}</span>
          {copied ? (
            <Check className="size-3.5 shrink-0 text-foreground" aria-hidden />
          ) : (
            <Copy className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          )}
        </button>

        <span className="h-4 w-px bg-border" aria-hidden />

        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={english ? "Switch CLI install method" : "切换命令行安装方式"}
          className="inline-flex h-full cursor-pointer items-center justify-center rounded-r-full pl-2.5 pr-3 text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
        >
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </button>
      </div>

      {open ? (
        <div
          role="menu"
          aria-label={english ? "CLI install methods" : "选择命令行安装方式"}
          className="absolute left-1/2 top-[calc(100%+0.5rem)] z-30 w-80 -translate-x-1/2 rounded-none border border-border bg-card p-1 text-left shadow-xl sm:left-0 sm:translate-x-0"
        >
          {CLI_ITEMS.map((item) => {
            const ItemIcon = item.Icon;
            const isActive = item.id === activeItem.id;
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setSelectedId(item.id);
                  setOpen(false);
                  void copyCommand(item.command);
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none",
                  isActive && "bg-muted/50",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <ItemIcon className="size-4 shrink-0 text-foreground" aria-hidden />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <span>{item.label}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        {item.meta}
                      </span>
                    </span>
                    <span className="block truncate font-mono text-[11px] text-muted-foreground">
                      {item.command}
                    </span>
                  </span>
                </span>
                {isActive ? (
                  <Check className="size-3.5 shrink-0 text-foreground" aria-hidden />
                ) : (
                  <Copy className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
