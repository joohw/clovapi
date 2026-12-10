"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

type ToastType = "success" | "error" | "info" | "warning";
type ToastItem = { type: ToastType; message: string } | null;

const ToastContext = createContext<{
  show: (type: ToastType, message: string) => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastItem>(null);
  const timerRef = useRef<number | null>(null);

  const show = useCallback((type: ToastType, message: string) => {
    setToast({ type, message });
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const ms = type === "error" ? 5000 : type === "warning" ? 4500 : 3200;
    timerRef.current = window.setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <div className="toast-host pointer-events-none fixed top-6 left-1/2 z-[100] -translate-x-1/2 px-4" role="status">
          <div className="pointer-events-auto flex max-w-md items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm text-foreground shadow-sm">
            <span
              className={
                toast.type === "success"
                  ? "size-1.5 shrink-0 rounded-full bg-emerald-500"
                  : toast.type === "error"
                    ? "size-1.5 shrink-0 rounded-full bg-red-500"
                    : toast.type === "warning"
                      ? "size-1.5 shrink-0 rounded-full bg-amber-500"
                      : "size-1.5 shrink-0 rounded-full bg-foreground/60"
              }
              aria-hidden
            />
            <span>{toast.message}</span>
          </div>
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used inside ToastProvider");
  }
  const showSuccess = useCallback(
    (message: string) => ctx.show("success", message),
    [ctx],
  );
  const showError = useCallback(
    (message: string) => ctx.show("error", message),
    [ctx],
  );
  const showInfo = useCallback(
    (message: string) => ctx.show("info", message),
    [ctx],
  );
  const showWarning = useCallback(
    (message: string) => ctx.show("warning", message),
    [ctx],
  );

  return useMemo(
    () => ({ showSuccess, showError, showInfo, showWarning }),
    [showSuccess, showError, showInfo, showWarning],
  );
}
