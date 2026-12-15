"use client";

import { useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ImagePlus,
  Quote,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { BotSettings, StickerJob, TimingByCommand } from "./types";
import { Badge, ToggleSwitch } from "./ui";
import { FIT_LABELS, formatBytes, formatDateTime, formatMs } from "@/lib/format";

const SAMPLES = [
  { key: "cat", label: "Gato", img: "/images/sample-sticker-cat.png" },
  { key: "capybara", label: "Capivara", img: "/images/sample-sticker-capybara.png" },
  { key: "coffee", label: "Café", img: "/images/sample-sticker-coffee.png" },
  { key: "rocket", label: "Foguete", img: "/images/sample-sticker-rocket.png" },
];

export function StickersView({
  settings,
  stickers,
  timingByCommand,
  onRefresh,
  onUpdateSettings,
  onToast,
}: {
  settings: BotSettings;
  stickers: StickerJob[];
  timingByCommand: TimingByCommand[];
  onRefresh: () => Promise<void>;
  onUpdateSettings: (patch: Partial<BotSettings>) => Promise<void>;
  onToast: (kind: "success" | "error" | "info", message: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [studioMode, setStudioMode] = useState<"image" | "quote">("image");
  const [sample, setSample] = useState("cat");
  const [file, setFile] = useState<File | null>(null);
  const [aspect, setAspect] = useState<"original" | "wide" | "tall">("wide");
  const [fit, setFit] = useState<"contain" | "cover" | "blur" | "fill" | "circle">(settings.stickerFit || "contain");
  const [quality, setQuality] = useState(settings.stickerQuality || 72);
  const [memeTop, setMemeTop] = useState("");
  const [memeBottom, setMemeBottom] = useState("");
  const [quoteText, setQuoteText] = useState("Bmax 2.0 v3.0: figurinha 512×512 na velocidade da luz!");
  const [quoteAuthor, setQuoteAuthor] = useState(settings.author || "Andrey");
  const [converting, setConverting] = useState(false);
  const [latestJob, setLatestJob] = useState<StickerJob | null>(stickers[0] ?? null);

  // Global settings form
  const [cfgFit, setCfgFit] = useState(settings.stickerFit);
  const [cfgQuality, setCfgQuality] = useState(settings.stickerQuality);
  const [cfgShowTime, setCfgShowTime] = useState(settings.stickerShowTime);
  const [cfgPack, setCfgPack] = useState(settings.stickerPackName);
  const [cfgAuthor, setCfgAuthor] = useState(settings.stickerAuthor);
  const [cfgMaxFps, setCfgMaxFps] = useState(settings.stickerMaxFps);
  const [cfgOverlay, setCfgOverlay] = useState(settings.stickerTextOverlay);
  const [savingCfg, setSavingCfg] = useState(false);

  // Filter
  const [cmdFilter, setCmdFilter] = useState("all");
  const [query, setQuery] = useState("");

  const activePreview = latestJob ?? stickers[0] ?? null;

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setConverting(true);
    try {
      const fd = new FormData();
      fd.set("mode", studioMode);
      fd.set("fit", fit);
      fd.set("quality", String(quality));
      fd.set("aspect", aspect);
      if (studioMode === "quote") {
        fd.set("quoteText", quoteText);
        fd.set("quoteAuthor", quoteAuthor);
      } else {
        if (file) fd.set("file", file);
        else fd.set("sample", sample);
        if (memeTop.trim()) fd.set("memeTop", memeTop.trim());
        if (memeBottom.trim()) fd.set("memeBottom", memeBottom.trim());
      }
      const res = await fetch("/api/stickers/convert", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao converter figurinha.");
      setLatestJob(json.job);
      onToast(
        "success",
        `Figurinha 512×512 pronta em ${formatMs(json.job.durationMs)} (${formatBytes(json.job.outputBytes)})!`
      );
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao gerar figurinha.");
    } finally {
      setConverting(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      await onUpdateSettings({
        stickerFit: cfgFit,
        stickerQuality: cfgQuality,
        stickerShowTime: cfgShowTime,
        stickerPackName: cfgPack,
        stickerAuthor: cfgAuthor,
        stickerMaxFps: cfgMaxFps,
        stickerTextOverlay: cfgOverlay,
        stickerForceStandard: true,
      });
      onToast("success", "Padrão global 512×512 e exibição de tempo salvos.");
    } finally {
      setSavingCfg(false);
    }
  };

  const handleDelete = async (id: number) => {
    const res = await fetch(`/api/stickers/${id}`, { method: "DELETE" });
    if (!res.ok) {
      onToast("error", "Não foi possível remover a figurinha.");
      return;
    }
    if (latestJob?.id === id) setLatestJob(null);
    onToast("info", "Registro de figurinha removido.");
    await onRefresh();
  };

  const filtered = stickers.filter((s) => {
    if (cmdFilter !== "all" && s.command !== cmdFilter) return false;
    if (query.trim() && !`${s.title} ${s.command} ${s.requestedBy} ${s.groupName}`.toLowerCase().includes(query.toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="animate-view space-y-6">
      {/* Studio + Live Result */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form onSubmit={handleConvert} className="card-surface space-y-4 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Estúdio &amp; Cronômetro 512×512 (Sharp real)
              </h2>
              <p className="text-xs text-slate-500">
                Testa o mesmo motor de <code className="font-mono text-slate-700">media.mjs</code> e{" "}
                <code className="font-mono text-slate-700">extras.mjs</code> com EXIF + VP8X
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setStudioMode("image")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                  studioMode === "image" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                Imagem / Meme
              </button>
              <button
                type="button"
                onClick={() => setStudioMode("quote")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                  studioMode === "quote" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <Quote className="h-3.5 w-3.5" />
                Citação (!fqc)
              </button>
            </div>
          </div>

          {studioMode === "image" ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Escolha uma amostra ou envie sua própria foto (PNG, JPG, WebP até 8 MB)
                </label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {SAMPLES.map((s) => {
                    const selected = !file && sample === s.key;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => {
                          setFile(null);
                          setSample(s.key);
                        }}
                        className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2 transition ${
                          selected
                            ? "border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-600/20"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <img src={s.img} alt={s.label} className="h-12 w-12 rounded-lg object-cover" />
                        <span className="text-[11px] font-medium text-slate-700">{s.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed p-2 text-center transition ${
                      file
                        ? "border-emerald-600 bg-emerald-50/60 text-emerald-800"
                        : "border-slate-300 bg-slate-50 text-slate-600 hover:border-emerald-500 hover:text-emerald-700"
                    }`}
                  >
                    <Upload className="h-5 w-5" />
                    <span className="line-clamp-1 max-w-full text-[11px] font-medium">
                      {file ? file.name : "Enviar foto"}
                    </span>
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Enquadramento</label>
                  <select
                    value={fit}
                    onChange={(e) => setFit(e.target.value as typeof fit)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    {Object.entries(FIT_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Simular proporção</label>
                  <select
                    value={aspect}
                    onChange={(e) => setAspect(e.target.value as typeof aspect)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="original">Original</option>
                    <option value="wide">Paisagem 16:9 (960×540)</option>
                    <option value="tall">Retrato 9:16 (540×960)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>Qualidade inicial</span>
                    <span className="font-mono tabular-nums text-emerald-700">{quality}%</span>
                  </label>
                  <input
                    type="range"
                    min={25}
                    max={90}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="mt-2 w-full accent-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Texto topo <span className="text-slate-400">(opcional · !fmeme)</span>
                  </label>
                  <input
                    type="text"
                    value={memeTop}
                    onChange={(e) => setMemeTop(e.target.value)}
                    placeholder="Ex.: QUANDO O BOT"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Texto base <span className="text-slate-400">(opcional · !fmeme)</span>
                  </label>
                  <input
                    type="text"
                    value={memeBottom}
                    onChange={(e) => setMemeBottom(e.target.value)}
                    placeholder="Ex.: ATUALIZA SEM CAIR"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Autor da mensagem</label>
                <input
                  type="text"
                  value={quoteAuthor}
                  onChange={(e) => setQuoteAuthor(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Frase da figurinha (!fqc)</label>
                <textarea
                  rows={3}
                  value={quoteText}
                  onChange={(e) => setQuoteText(e.target.value)}
                  maxLength={180}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              Saída travada em <strong className="text-slate-800">512×512 px WebP</strong> · teto{" "}
              <strong className="text-slate-800">{settings.stickerMaxStaticKb} KB</strong>
            </p>
            <button
              type="submit"
              disabled={converting}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {converting ? "Gerando e medindo..." : "Gerar figurinha 512×512"}
            </button>
          </div>
        </form>

        {/* Live Output Inspector */}
        <section className="card-surface flex flex-col justify-between p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">Resultado &amp; Inspeção WebP</h2>
              <p className="text-xs text-slate-500">Fundo xadrez evidencia transparência real</p>
            </div>
            {activePreview && (
              <Badge tone={activePreview.isStandard ? "emerald" : "amber"}>
                <CheckCircle2 className="h-3 w-3" />
                {activePreview.outputWidth}×{activePreview.outputHeight}
              </Badge>
            )}
          </div>

          {activePreview ? (
            <div className="my-4 space-y-3.5">
              <div className="flex items-center gap-4">
                <div className="bg-checker h-32 w-32 shrink-0 overflow-hidden rounded-2xl ring-1 ring-slate-200">
                  <img
                    src={activePreview.previewUrl}
                    alt={activePreview.title}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="truncate text-sm font-semibold text-slate-900">{activePreview.title}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-emerald-50/70 p-2.5 ring-1 ring-emerald-600/15">
                      <span className="block text-[10px] font-medium uppercase tracking-wide text-emerald-800">Tempo</span>
                      <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-900">
                        {formatMs(activePreview.durationMs)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                      <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">Peso</span>
                      <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                        {formatBytes(activePreview.outputBytes)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <dl className="space-y-1.5 rounded-xl bg-slate-50/70 p-3 text-xs text-slate-600 ring-1 ring-slate-200/60">
                <div className="flex items-center justify-between gap-2">
                  <dt>Entrada → Saída</dt>
                  <dd className="whitespace-nowrap font-mono tabular-nums text-slate-900">
                    {activePreview.inputWidth}×{activePreview.inputHeight} → {activePreview.outputWidth}×{activePreview.outputHeight}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Preparo / Encode</dt>
                  <dd className="whitespace-nowrap font-mono tabular-nums text-slate-900">
                    {formatMs(activePreview.prepMs)} / {formatMs(activePreview.encodeMs)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt>Qualidade / Chunks</dt>
                  <dd className="whitespace-nowrap font-mono text-slate-900">
                    Q{activePreview.qualityUsed} · {activePreview.hasVp8x ? "VP8X" : "—"} · {activePreview.hasExif ? "EXIF" : "—"}
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}

          {activePreview && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs ring-1 ring-slate-200/80">
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-mono text-[11px] text-slate-600">
                <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span className="truncate">
                  Pronta em {formatMs(activePreview.durationMs)} · 512×512 · {formatBytes(activePreview.outputBytes)}
                </span>
              </span>
              <a
                href={`${activePreview.previewUrl}?download=1`}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-emerald-700 hover:text-emerald-800"
              >
                <Download className="h-3.5 w-3.5" />
                .webp
              </a>
            </div>
          )}
        </section>
      </div>

      {/* Per-command timing cards + Global 512x512 Settings */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="card-surface p-5 lg:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-700" />
            <h3 className="text-[15px] font-semibold text-slate-900">Tempo médio por comando (!tempos)</h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {timingByCommand.map((t) => (
              <div key={t.command} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-emerald-700">{t.command}</span>
                    <span className="text-[11px] tabular-nums text-slate-400">({t.count}x)</span>
                  </div>
                  <p className="truncate text-[10.5px] tabular-nums text-slate-500">
                    {formatMs(t.minMs)} – {formatMs(t.maxMs)}
                  </p>
                </div>
                <p className="shrink-0 font-mono text-sm font-bold tabular-nums text-slate-900">{formatMs(t.avgMs)}</p>
              </div>
            ))}
          </div>
        </section>

        <form onSubmit={handleSaveSettings} className="card-surface space-y-3.5 p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">Padrão global do bot</h3>
              <p className="text-xs text-slate-500">Aplicado a !f, !fs, !fsa, !fsw, !fst, !a e novos comandos</p>
            </div>
            <Badge tone="emerald">512×512 fixo</Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Enquadramento padrão</label>
              <select
                value={cfgFit}
                onChange={(e) => setCfgFit(e.target.value as BotSettings["stickerFit"])}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="contain">Inteira · transparente (contain)</option>
                <option value="cover">Cheia · sem bordas (cover)</option>
                <option value="blur">Fundo desfocado (blur)</option>
                <option value="fill">Esticada (fill)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Exibir tempo no WhatsApp</label>
              <select
                value={cfgShowTime}
                onChange={(e) => setCfgShowTime(e.target.value as BotSettings["stickerShowTime"])}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="always">Em toda figurinha gerada</option>
                <option value="ping">Somente em !tempos e !ping</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Nome do pacote (EXIF)</label>
              <input
                type="text"
                value={cfgPack}
                onChange={(e) => setCfgPack(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Autoria (EXIF)</label>
              <input
                type="text"
                value={cfgAuthor}
                onChange={(e) => setCfgAuthor(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Qualidade WebP ({cfgQuality}%)</label>
              <input
                type="range"
                min={30}
                max={90}
                value={cfgQuality}
                onChange={(e) => setCfgQuality(Number(e.target.value))}
                className="w-full accent-emerald-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">FPS máx. animada ({cfgMaxFps} fps)</label>
              <input
                type="range"
                min={6}
                max={15}
                value={cfgMaxFps}
                onChange={(e) => setCfgMaxFps(Number(e.target.value))}
                className="w-full accent-emerald-700"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <label className="flex items-center gap-2.5 text-xs text-slate-700">
              <ToggleSwitch checked={cfgOverlay} onChange={setCfgOverlay} label="Texto sobre a figurinha" />
              Escrever legenda por cima no !f e !fst
            </label>
            <button
              type="submit"
              disabled={savingCfg}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {savingCfg ? "Salvando..." : "Salvar padrão"}
            </button>
          </div>
        </form>
      </div>

      {/* History Table */}
      <section className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">Histórico de figurinhas ({filtered.length})</h3>
            <p className="text-xs text-slate-500">Clique em uma linha para inspecionar no quadro acima</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar figurinha..."
                className="w-48 rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <select
              value={cmdFilter}
              onChange={(e) => setCmdFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              <option value="all">Todos comandos</option>
              {timingByCommand.map((t) => (
                <option key={t.command} value={t.command}>
                  {t.command} ({t.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="thin-scroll overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Figurinha</th>
                <th className="px-3 py-3">Comando</th>
                <th className="px-3 py-3">Dimensão</th>
                <th className="px-3 py-3">Modo</th>
                <th className="px-3 py-3">Peso</th>
                <th className="px-3 py-3">Tempo</th>
                <th className="px-3 py-3">Quando</th>
                <th className="px-5 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((job) => (
                <tr
                  key={job.id}
                  onClick={() => setLatestJob(job)}
                  className="cursor-pointer transition hover:bg-slate-50/80"
                >
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={job.previewUrl}
                        alt={job.title}
                        className="bg-checker h-9 w-9 shrink-0 rounded-lg object-contain ring-1 ring-slate-200"
                      />
                      <div className="min-w-0">
                        <p className="max-w-[220px] truncate font-medium text-slate-900">{job.title}</p>
                        <p className="truncate text-[11px] text-slate-400">{job.requestedBy} · {job.groupName}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-emerald-700">{job.command}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-slate-700">
                    {job.inputWidth}×{job.inputHeight} → <strong>{job.outputWidth}×{job.outputHeight}</strong>
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone="neutral">{job.fitMode}</Badge>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-slate-700">
                    {formatBytes(job.outputBytes)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold tabular-nums text-slate-900">
                    {formatMs(job.durationMs)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">{formatDateTime(job.createdAt)}</td>
                  <td className="px-5 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex items-center gap-1">
                      <a
                        href={`${job.previewUrl}?download=1`}
                        title="Baixar .webp"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDelete(job.id)}
                        title="Remover registro"
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                    Nenhuma figurinha encontrada com este filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
