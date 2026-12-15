"use client";

import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import type { ToastItem } from "./types";

export function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0F0D] disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "bg-emerald-700" : "bg-slate-200"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-[#F2F7F3] shadow-sm transition-transform duration-150 ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: "emerald" | "amber" | "sky" | "rose" | "neutral" | "dark";
  children: React.ReactNode;
  className?: string;
}) {
  const styles = {
    emerald: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/25",
    amber: "bg-amber-400/10 text-amber-300 ring-amber-400/25",
    sky: "bg-sky-400/10 text-sky-300 ring-sky-400/25",
    rose: "bg-rose-400/10 text-rose-300 ring-rose-400/25",
    neutral: "bg-white/5 text-slate-300 ring-white/10",
    dark: "bg-black/40 text-emerald-300 ring-emerald-400/20",
  }[tone];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${styles} ${className}`}
    >
      {children}
    </span>
  );
}

export function ToastHost({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2">
      {toasts.map((t) => {
        const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? AlertCircle : Info;
        const tone =
          t.kind === "success"
            ? "border-emerald-400/30 bg-[#121A16] text-slate-900"
            : t.kind === "error"
              ? "border-rose-400/30 bg-[#121A16] text-slate-900"
              : "border-[#2B3B32] bg-[#121A16] text-slate-900";
        const iconTone =
          t.kind === "success" ? "text-emerald-400" : t.kind === "error" ? "text-rose-400" : "text-sky-400";
        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-lg shadow-slate-900/10 ${tone}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} />
            <p className="flex-1 leading-snug text-slate-800">{t.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Fechar aviso"
              className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
