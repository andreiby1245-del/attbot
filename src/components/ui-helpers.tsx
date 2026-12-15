"use client";

import React from "react";

export function fmtMs(ms: number): string {
  const n = Math.max(0, Number(ms) || 0);
  if (n >= 1000) return `${(n / 1000).toFixed(2).replace(".", ",")} s`;
  if (n < 10 && n % 1 !== 0) return `${n.toFixed(1).replace(".", ",")} ms`;
  return `${Math.round(n)} ms`;
}

export function fmtBytes(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${n} B`;
}

export const FIT_META: Record<string, { label: string; short: string; desc: string }> = {
  contain: { label: "Inteira", short: "contain", desc: "Completa, sobras transparentes" },
  cover: { label: "Cheia", short: "cover", desc: "Preenche 512×512 sem bordas" },
  rounded: { label: "Arredondada", short: "rounded", desc: "Cheia com cantos suaves" },
  circle: { label: "Redonda", short: "circle", desc: "Máscara circular transparente" },
  fill: { label: "Esticada", short: "fill", desc: "512×512 sem corte (meme)" },
};

export const TIME_MODE_META: Record<string, { label: string; desc: string }> = {
  always: { label: "Sempre (resumido)", desc: "Mostra tempo, 512×512 e KB após cada figurinha" },
  detailed: { label: "Detalhado (etapas)", desc: "Inclui baixar, converter, áudio/IA e enviar" },
  slow: { label: "Só acima de 2 s", desc: "Avisa no chat apenas quando demorar > 2 s" },
  off: { label: "Silencioso no chat", desc: "Salva em !tempos e !ping sem mandar texto" },
};

/** Renderiza formatação básica do WhatsApp (*negrito*, _itálico_, `código`) com segurança. */
export function WhatsAppText({ text }: { text: string }) {
  const lines = String(text || "").split("\n");
  return (
    <span className="whitespace-pre-wrap break-words">
      {lines.map((line, li) => (
        <React.Fragment key={li}>
          {renderInline(line)}
          {li < lines.length - 1 ? "\n" : null}
        </React.Fragment>
      ))}
    </span>
  );
}

function renderInline(line: string): React.ReactNode[] {
  const parts = line.split(/(\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`)/g);
  return parts.map((part, i) => {
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) {
      return (
        <strong key={i} className="font-semibold text-[#F2F6F3]">
          {part.slice(1, -1)}
        </strong>
      );
    }
    if (part.length > 2 && part.startsWith("_") && part.endsWith("_")) {
      return (
        <em key={i} className="italic text-[#B9C6BE]">
          {renderInline(part.slice(1, -1))}
        </em>
      );
    }
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-black/35 px-1 py-0.5 font-mono text-[0.9em] text-[#B6ED85]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function Switch({
  checked,
  onChange,
  disabled,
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
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B6ED85] disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "border-[#B6ED85] bg-[#B6ED85]" : "border-white/15 bg-white/10"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
          checked ? "translate-x-4 bg-[#0B120C]" : "translate-x-0.5 bg-[#C5D0C9]"
        }`}
      />
    </button>
  );
}
