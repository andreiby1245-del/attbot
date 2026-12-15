export function formatMs(ms: number | null | undefined): string {
  const n = Number(ms ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1000) return `${(n / 1000).toFixed(2).replace(".", ",")}s`;
  return `${Math.round(n)} ms`;
}

export function formatBytes(bytes: number | null | undefined): string {
  const n = Number(bytes ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0 KB";
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatTimeOnly(iso: string | Date | null | undefined): string {
  if (!iso) return "--:--";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function compareSemver(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .replace(/^[^0-9]*/, "")
      .split("-")[0]
      .split(".")
      .slice(0, 3)
      .map((p) => Number.parseInt(p, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  const aPre = a.includes("-");
  const bPre = b.includes("-");
  if (aPre && !bPre) return -1;
  if (!aPre && bPre) return 1;
  return 0;
}

export const MODULE_LABELS: Record<string, string> = {
  multimedia: "Figurinhas & Som",
  games: "Jogos & Ranking",
  ai: "Inteligência Artificial",
  download: "Downloads",
  search: "Pesquisa",
  utilities: "Utilitários",
  replies: "Respostas",
  core: "Sistema",
};

export const FIT_LABELS: Record<string, { label: string; desc: string }> = {
  contain: { label: "Inteira (contain)", desc: "512×512 sem cortar, borda transparente" },
  cover: { label: "Cheia (cover)", desc: "Preenche 512×512 com foco inteligente" },
  blur: { label: "Fundo desfocado", desc: "Imagem inteira sobre fundo 512×512 em blur" },
  fill: { label: "Esticada (fill)", desc: "Ajusta as 4 bordas exatamente em 512×512" },
  circle: { label: "Circular (!fcirc)", desc: "Recorte redondo 512×512 com borda suave" },
};
