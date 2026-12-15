"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Gauge,
  Image as ImageIcon,
  MessageSquareQuote,
  SmilePlus,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Loader2,
  AlertCircle,
} from "lucide-react";
import type { BotSettingsRow, StickerJobRow } from "@/db/schema";
import type { CommandTimingSummary } from "@/lib/timing-stats";
import { TimingChart } from "@/components/TimingChart";
import { FIT_META, TIME_MODE_META, Switch, WhatsAppText, fmtBytes, fmtMs } from "@/components/ui-helpers";

const SAMPLES = [
  { id: "capivara-16x9", label: "Capivara", dims: "1280×720 (16:9)", url: "/samples/capivara-16x9.jpg" },
  { id: "gato-9x16", label: "Gato", dims: "540×960 (9:16)", url: "/samples/gato-9x16.jpg" },
  { id: "bmax-mini-180", label: "Mini", dims: "180×180 (peq.)", url: "/samples/bmax-mini-180.png" },
  { id: "bmax-mascot", label: "Mascote HD", dims: "1254×1254", url: "/samples/bmax-mascot.png" },
];

const THEMES = [
  { id: "bmax", label: "Bmax", color: "#B6ED85" },
  { id: "neon", label: "Neon", color: "#38BDF8" },
  { id: "claro", label: "Claro", color: "#F3F4F6" },
  { id: "fogo", label: "Fogo", color: "#FB923C" },
  { id: "roxo", label: "Roxo", color: "#C084FC" },
];

interface StatsPayload {
  totalCount: number;
  standardCount: number;
  compliancePct: number;
  overallAvgMs: number;
  fastestMs: number;
  avgOutputBytes: number;
  byCommand: CommandTimingSummary[];
}

function buildWaPreview(job: StickerJobRow, mode: string): string | null {
  if (mode === "off") return null;
  if (mode === "slow" && job.totalMs < 2000) return "_(Silencioso: levou menos de 2 s; salvo em !tempos)_";
  const kb = `${Math.max(1, Math.round(job.outputBytes / 1024))} KB`;
  const base = [`⏱️ *${fmtMs(job.totalMs)}*`, `${job.outputWidth}×${job.outputHeight}`, kb, job.fitMode !== "contain" ? job.fitMode : null, job.command]
    .filter(Boolean)
    .join(" · ");
  if (mode !== "detailed") return `_${base}_`;
  const parts = [
    `ler ${fmtMs(job.decodeMs)}`,
    `resize ${fmtMs(job.resizeMs)}`,
    job.overlayMs > 0 ? `máscara ${fmtMs(job.overlayMs)}` : null,
    `webp ${fmtMs(job.encodeMs)}`,
    `exif ${fmtMs(job.exifMs)}`,
  ].filter(Boolean);
  return `${base}\n_${parts.join(" · ")}_`;
}

export default function EstudioPage() {
  const [mode, setMode] = useState<"image" | "meme" | "text" | "quote">("image");
  const [sampleId, setSampleId] = useState("capivara-16x9");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [fit, setFit] = useState("contain");
  const [safeMargin, setSafeMargin] = useState(false);
  const [maxQuality, setMaxQuality] = useState(78);
  const [caption, setCaption] = useState("");
  const [memeTop, setMemeTop] = useState("QUANDO O BOT");
  const [memeBottom, setMemeBottom] = useState("MANDA EM 512×512");
  const [textInput, setTextInput] = useState("Bom dia galera! Bora de figurinha!");
  const [theme, setTheme] = useState("bmax");
  const [quoteAuthor, setQuoteAuthor] = useState("Andrey");
  const [packName, setPackName] = useState("Bmax 2.0");
  const [author, setAuthor] = useState("Andrey");
  const [timeMode, setTimeMode] = useState("always");

  const [jobs, setJobs] = useState<StickerJobRow[]>([]);
  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [activeJob, setActiveJob] = useState<StickerJobRow | null>(null);
  const [filterCmd, setFilterCmd] = useState("all");
  const [processing, setProcessing] = useState(false);
  const [benchmarking, setBenchmarking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async (keepActive = false) => {
    const [sRes, jRes] = await Promise.all([
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/stickers", { cache: "no-store" }),
    ]);
    if (sRes.ok) {
      const { settings } = (await sRes.json()) as { settings: BotSettingsRow };
      if (settings && !keepActive) {
        setFit(settings.stickerFit);
        setSafeMargin(settings.stickerSafeMargin);
        setPackName(settings.botName);
        setAuthor(settings.author);
        setQuoteAuthor(settings.author);
        setTimeMode(settings.showStickerTime);
      }
    }
    if (jRes.ok) {
      const json = await jRes.json();
      setJobs(json.jobs || []);
      setStats(json.stats || null);
      if (!keepActive && json.jobs?.length) {
        setActiveJob(json.jobs[0]);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/stickers", { cache: "no-store" }),
    ]).then(async ([sRes, jRes]) => {
      if (!active) return;
      if (sRes.ok) {
        const { settings } = (await sRes.json()) as { settings: BotSettingsRow };
        if (settings && active) {
          setFit(settings.stickerFit);
          setSafeMargin(settings.stickerSafeMargin);
          setPackName(settings.botName);
          setAuthor(settings.author);
          setQuoteAuthor(settings.author);
          setTimeMode(settings.showStickerTime);
        }
      }
      if (jRes.ok) {
        const json = await jRes.json();
        if (active) {
          setJobs(json.jobs || []);
          setStats(json.stats || null);
          if (json.jobs?.length) setActiveJob(json.jobs[0]);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    if (!f) return;
    setUploadFile(f);
    if (uploadPreview) URL.revokeObjectURL(uploadPreview);
    setUploadPreview(URL.createObjectURL(f));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    setError(null);
    setBanner(null);
    try {
      const form = new FormData();
      form.set("mode", mode);
      form.set("fit", fit);
      form.set("safeMargin", String(safeMargin));
      form.set("packName", packName);
      form.set("author", author);
      form.set("maxQuality", String(maxQuality));
      form.set("caption", caption);
      form.set("memeTop", memeTop);
      form.set("memeBottom", memeBottom);
      form.set("text", textInput);
      form.set("theme", theme);
      form.set("quoteAuthor", quoteAuthor);
      form.set("sampleId", sampleId);
      if (uploadFile && (mode === "image" || mode === "meme")) {
        form.set("file", uploadFile);
      }
      const res = await fetch("/api/stickers/process", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao gerar figurinha.");
      setActiveJob(json.job);
      setBanner(`Gerada em ${fmtMs(json.job.totalMs)} · ${json.job.outputWidth}×${json.job.outputHeight} · ${fmtBytes(json.job.outputBytes)}`);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar.");
    } finally {
      setProcessing(false);
    }
  };

  const handleBenchmark = async () => {
    setBenchmarking(true);
    setError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/stickers/benchmark", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha no benchmark.");
      setBanner(`Benchmark concluído: ${json.count} figurinhas 512×512 em ${fmtMs(json.totalMs)} (média ${fmtMs(json.avgMs)}).`);
      if (json.jobs?.length) setActiveJob(json.jobs[json.jobs.length - 1]);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro no benchmark.");
    } finally {
      setBenchmarking(false);
    }
  };

  const handleDelete = async (id: number) => {
    const res = await fetch(`/api/stickers/${id}`, { method: "DELETE" });
    if (res.ok) {
      setJobs((prev) => prev.filter((j) => j.id !== id));
      if (activeJob?.id === id) setActiveJob(null);
      await loadAll(true);
    }
  };

  const handleTimeModeChange = async (next: string) => {
    setTimeMode(next);
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showStickerTime: next }),
    });
  };

  const handleSaveDefaultFit = async () => {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stickerFit: fit, stickerSafeMargin: safeMargin }),
    });
    setBanner(`Padrão do bot atualizado para "${FIT_META[fit]?.label}"${safeMargin ? " + margem 16 px" : ""}.`);
  };

  const currentSourceUrl =
    uploadPreview && (mode === "image" || mode === "meme")
      ? uploadPreview
      : SAMPLES.find((s) => s.id === sampleId)?.url || SAMPLES[0].url;

  const visibleJobs = filterCmd === "all" ? jobs : jobs.filter((j) => j.command === filterCmd);
  const commandsInJobs = [...new Set(jobs.map((j) => j.command))];

  const stageTotal = activeJob
    ? Math.max(0.1, activeJob.decodeMs + activeJob.resizeMs + activeJob.overlayMs + activeJob.encodeMs + activeJob.exifMs)
    : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F2F6F3]">Estúdio 512×512 & Tempos</h1>
          <p className="mt-1 text-sm text-[#9BA8A0]">
            Mesmo pipeline <span className="font-mono text-[#C8D3CC]">media.mjs</span> da v2.9.0: converte qualquer proporção em WebP 512×512 real e cronometra cada etapa.
          </p>
        </div>
        <button
          type="button"
          onClick={handleBenchmark}
          disabled={benchmarking || processing}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#B6ED85]/35 bg-[#B6ED85]/10 px-4 py-2 text-sm font-semibold text-[#B6ED85] transition-colors hover:bg-[#B6ED85]/20 disabled:opacity-50"
        >
          {benchmarking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gauge className="h-4 w-4" />}
          {benchmarking ? "Rodando 8 testes..." : "Rodar benchmark (8 testes)"}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {banner && (
        <div className="flex items-center gap-2 rounded-xl border border-[#B6ED85]/30 bg-[#B6ED85]/10 px-4 py-3 text-sm text-[#D9F7B8]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#B6ED85]" /> {banner}
        </div>
      )}

      {/* Workbench */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Controls */}
        <form onSubmit={handleGenerate} className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#121815] p-5 xl:col-span-5">
          <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-white/[0.08] bg-[#0A0E0C] p-1">
            {[
              { id: "image", label: "Foto !f", icon: ImageIcon },
              { id: "meme", label: "Meme", icon: SmilePlus },
              { id: "text", label: "Texto !ft", icon: Type },
              { id: "quote", label: "Citação !qc", icon: MessageSquareQuote },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id as typeof mode)}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg px-2 py-2 text-[11px] font-medium transition-colors ${
                    active ? "bg-[#B6ED85] text-[#0B120C] font-semibold" : "text-[#9BA8A0] hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {(mode === "image" || mode === "meme") && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#C8D3CC]">Imagem de entrada (diferentes proporções)</span>
                  {uploadFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadFile(null);
                        setUploadPreview(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="cursor-pointer text-[11px] text-[#B6ED85] hover:underline"
                    >
                      Usar amostra
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {SAMPLES.map((s) => {
                    const selected = !uploadFile && sampleId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setUploadFile(null);
                          setUploadPreview(null);
                          setSampleId(s.id);
                        }}
                        className={`cursor-pointer overflow-hidden rounded-lg border text-left transition-all ${
                          selected ? "border-[#B6ED85] ring-1 ring-[#B6ED85]" : "border-white/10 opacity-80 hover:opacity-100"
                        }`}
                      >
                        <img src={s.url} alt={s.label} className="aspect-square w-full object-cover" />
                        <div className="bg-[#0A0E0C] px-1.5 py-1">
                          <p className="truncate text-[10px] font-semibold text-[#F2F6F3]">{s.label}</p>
                          <p className="truncate font-mono text-[9px] text-[#7D8C83]">{s.dims}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-white/15 bg-[#0A0E0C] px-3 py-2.5 text-xs text-[#C8D3CC] transition-colors hover:border-[#B6ED85]/50 hover:text-white"
                >
                  <Upload className="h-3.5 w-3.5 text-[#B6ED85]" />
                  {uploadFile ? `${uploadFile.name} (${fmtBytes(uploadFile.size)})` : "Ou envie sua própria foto (JPG, PNG, WebP até 8 MB)"}
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#C8D3CC]">Enquadramento 512×512</span>
                  <button
                    type="button"
                    onClick={() => void handleSaveDefaultFit()}
                    className="cursor-pointer text-[11px] text-[#B6ED85] hover:underline"
                  >
                    Definir como padrão do bot
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {Object.entries(FIT_META).map(([k, v]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFit(k)}
                      className={`cursor-pointer rounded-lg border px-2 py-2 text-center transition-colors ${
                        fit === k
                          ? "border-[#B6ED85] bg-[#B6ED85]/12 text-[#B6ED85]"
                          : "border-white/10 bg-[#0A0E0C] text-[#9BA8A0] hover:text-white"
                      }`}
                    >
                      <p className="text-[11px] font-semibold">{v.label}</p>
                      <p className="font-mono text-[9px] opacity-70">{k}</p>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#7D8C83]">{FIT_META[fit]?.desc}</p>
              </div>

              {mode === "image" ? (
                <>
                  <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0A0E0C] px-3 py-2.5">
                    <div>
                      <p className="text-xs font-medium text-[#F2F6F3]">Margem de segurança (16 px)</p>
                      <p className="text-[11px] text-[#7D8C83]">Mantém o conteúdo em 480×480 dentro de 512×512</p>
                    </div>
                    <Switch checked={safeMargin} onChange={setSafeMargin} label="Margem de segurança" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#C8D3CC]">Legenda opcional (vazio = figurinha limpa)</label>
                    <input
                      type="text"
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Ex.: Bom dia!"
                      maxLength={60}
                      className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] placeholder:text-[#5C6B62] focus:border-[#B6ED85]/60 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#C8D3CC]">Texto de cima</label>
                    <input
                      type="text"
                      value={memeTop}
                      onChange={(e) => setMemeTop(e.target.value)}
                      maxLength={40}
                      className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] focus:border-[#B6ED85]/60 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#C8D3CC]">Texto de baixo</label>
                    <input
                      type="text"
                      value={memeBottom}
                      onChange={(e) => setMemeBottom(e.target.value)}
                      maxLength={40}
                      className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] focus:border-[#B6ED85]/60 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#C8D3CC]">Qualidade inicial WebP (reduz sozinho se &gt; 100 KB)</span>
                  <span className="font-mono text-[#B6ED85]">{maxQuality}%</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={90}
                  value={maxQuality}
                  onChange={(e) => setMaxQuality(Number(e.target.value))}
                  className="w-full accent-[#B6ED85]"
                />
              </div>
            </>
          )}

          {mode === "text" && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#C8D3CC]">Frase da figurinha (!ft)</label>
                <textarea
                  rows={3}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] focus:border-[#B6ED85]/60 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#C8D3CC]">Tema visual</span>
                <div className="flex flex-wrap gap-2">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        theme === t.id ? "border-[#B6ED85] bg-[#B6ED85]/12 text-white" : "border-white/10 bg-[#0A0E0C] text-[#9BA8A0]"
                      }`}
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === "quote" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#C8D3CC]">Nome no balão</label>
                  <input
                    type="text"
                    value={quoteAuthor}
                    onChange={(e) => setQuoteAuthor(e.target.value)}
                    maxLength={24}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] focus:border-[#B6ED85]/60 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#C8D3CC]">Tema do balão</label>
                  <select
                    value={theme === "claro" ? "claro" : "dark"}
                    onChange={(e) => setTheme(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3]"
                  >
                    <option value="dark">Escuro (WhatsApp)</option>
                    <option value="claro">Claro</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#C8D3CC]">Mensagem citada (!qc)</label>
                <textarea
                  rows={3}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  maxLength={140}
                  className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] focus:border-[#B6ED85]/60 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-4">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#9BA8A0]">Pacote EXIF</label>
              <input
                type="text"
                value={packName}
                onChange={(e) => setPackName(e.target.value)}
                maxLength={40}
                className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-2.5 py-1.5 text-xs text-[#F2F6F3]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#9BA8A0]">Autor EXIF</label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={40}
                className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-2.5 py-1.5 text-xs text-[#F2F6F3]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={processing}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#B6ED85] px-4 py-3 text-sm font-bold text-[#0B120C] transition-colors hover:bg-[#9BE35E] disabled:opacity-60"
          >
            {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {processing ? "Convertendo para 512×512..." : "Gerar figurinha 512×512 e medir tempo"}
          </button>
        </form>

        {/* Preview & Telemetry */}
        <div className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#121815] p-5 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#F2F6F3]">
                {activeJob ? activeJob.label : "Resultado 512×512"}
              </h2>
              <p className="text-xs text-[#7D8C83]">
                {activeJob
                  ? `Entrada ${activeJob.inputWidth}×${activeJob.inputHeight} (${activeJob.inputFormat.toUpperCase()}, ${fmtBytes(activeJob.inputBytes)}) → Saída ${activeJob.outputWidth}×${activeJob.outputHeight} WebP`
                  : "Clique em gerar para inspecionar o binário WebP"}
              </p>
            </div>
            {activeJob && (
              <a
                href={`/api/stickers/${activeJob.id}?download=1`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#F2F6F3] hover:bg-white/[0.09]"
              >
                <Download className="h-3.5 w-3.5 text-[#B6ED85]" />
                Baixar .webp
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#9BA8A0]">
                <span>Original (proporção real)</span>
                <span className="font-mono">
                  {mode === "image" || mode === "meme"
                    ? uploadFile
                      ? "Upload"
                      : SAMPLES.find((s) => s.id === sampleId)?.dims
                    : "SVG vetorial"}
                </span>
              </div>
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0A0E0C] p-3">
                {mode === "image" || mode === "meme" ? (
                  <img src={currentSourceUrl} alt="Original" className="max-h-full max-w-full rounded object-contain" />
                ) : (
                  <div className="text-center text-xs text-[#7D8C83]">
                    <p className="font-mono text-[#B6ED85]">{mode === "text" ? "!ft" : "!qc"}</p>
                    <p className="mt-1">Renderizado direto em 512×512</p>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#9BA8A0]">
                <span>Saída WhatsApp (transparência real)</span>
                <span className="font-mono font-semibold text-[#B6ED85]">
                  {activeJob ? `${activeJob.outputWidth}×${activeJob.outputHeight}` : "512×512"}
                </span>
              </div>
              <div className="checkerboard relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-[#B6ED85]/30">
                {activeJob?.previewDataUrl ? (
                  <img src={activeJob.previewDataUrl} alt={activeJob.label} className="h-full w-full object-contain" />
                ) : (
                  <span className="text-xs text-[#7D8C83]">Aguardando geração</span>
                )}
                {activeJob && (
                  <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#B6ED85]">
                    {fmtMs(activeJob.totalMs)} · {fmtBytes(activeJob.outputBytes)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {activeJob && (
            <>
              {/* Binary Verification Badges */}
              <div className="flex flex-wrap gap-2">
                {[
                  { ok: activeJob.isStandard512, label: "Canvas 512×512" },
                  { ok: activeJob.hasVp8x, label: "Chunk VP8X" },
                  { ok: activeJob.hasExif, label: `EXIF (${activeJob.packName} · ${activeJob.author})` },
                  { ok: activeJob.withinLimit, label: `${fmtBytes(activeJob.outputBytes)} / 100 KB` },
                  { ok: true, label: activeJob.hasAlpha ? "Alpha: transparente" : "Alpha: opaco" },
                  { ok: true, label: `Qualidade ${activeJob.qualityUsed}%` },
                ].map((b) => (
                  <span
                    key={b.label}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] ${
                      b.ok
                        ? "border-[#22C55E]/25 bg-[#22C55E]/10 text-[#C8F5D6]"
                        : "border-red-500/30 bg-red-500/10 text-red-200"
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3 text-[#22C55E]" />
                    {b.label}
                  </span>
                ))}
              </div>

              {/* Stage Timing Breakdown */}
              <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#0D120F] p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#F2F6F3]">Tempo por etapa desta figurinha</span>
                  <span className="font-mono font-bold tabular-nums text-[#B6ED85]">
                    Total: {fmtMs(activeJob.totalMs)}
                  </span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  {[
                    { v: activeJob.decodeMs, c: "#38BDF8" },
                    { v: activeJob.resizeMs, c: "#B6ED85" },
                    { v: activeJob.overlayMs, c: "#C084FC" },
                    { v: activeJob.encodeMs, c: "#22C55E" },
                    { v: activeJob.exifMs, c: "#FBBF24" },
                  ].map((s, idx) => (
                    <div key={idx} style={{ width: `${(s.v / stageTotal) * 100}%`, backgroundColor: s.c }} />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px] tabular-nums sm:grid-cols-5">
                  <div><span className="text-[#38BDF8]">●</span> <span className="text-[#9BA8A0]">Ler</span> <strong className="block text-[#F2F6F3]">{fmtMs(activeJob.decodeMs)}</strong></div>
                  <div><span className="text-[#B6ED85]">●</span> <span className="text-[#9BA8A0]">Resize</span> <strong className="block text-[#F2F6F3]">{fmtMs(activeJob.resizeMs)}</strong></div>
                  <div><span className="text-[#C084FC]">●</span> <span className="text-[#9BA8A0]">Máscara</span> <strong className="block text-[#F2F6F3]">{fmtMs(activeJob.overlayMs)}</strong></div>
                  <div><span className="text-[#22C55E]">●</span> <span className="text-[#9BA8A0]">WebP</span> <strong className="block text-[#F2F6F3]">{fmtMs(activeJob.encodeMs)}</strong></div>
                  <div><span className="text-[#FBBF24]">●</span> <span className="text-[#9BA8A0]">EXIF</span> <strong className="block text-[#F2F6F3]">{fmtMs(activeJob.exifMs)}</strong></div>
                </div>
              </div>

              {/* WhatsApp reply preview */}
              <div className="rounded-xl border border-white/[0.07] bg-[#0B1410] p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#C8D3CC]">Como o bot responde no WhatsApp</span>
                  <select
                    value={timeMode}
                    onChange={(e) => void handleTimeModeChange(e.target.value)}
                    className="rounded-md border border-white/10 bg-[#121815] px-2 py-1 text-[11px] text-[#F2F6F3]"
                  >
                    {Object.entries(TIME_MODE_META).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>
                <div className="inline-block max-w-full rounded-xl rounded-tl-sm border border-[#22C55E]/20 bg-[#182920] px-3.5 py-2 text-xs text-[#E5EFE9]">
                  {buildWaPreview(activeJob, timeMode) ? (
                    <WhatsAppText text={buildWaPreview(activeJob, timeMode)!} />
                  ) : (
                    <span className="italic text-[#7D8C83]">Nenhuma mensagem extra no chat (registrado apenas em !tempos e !ping).</span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Chart */}
      {stats && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#121815] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#F2F6F3]">Comparativo de tempos por comando</h2>
              <p className="text-xs text-[#7D8C83]">
                Média geral: <span className="font-mono text-[#B6ED85]">{fmtMs(stats.overallAvgMs)}</span> · {stats.standardCount}/{stats.totalCount} em 512×512 padrão
              </p>
            </div>
          </div>
          <TimingChart data={stats.byCommand} height={220} />
        </section>
      )}

      {/* History Table */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#121815] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#F2F6F3]">Histórico de medições ({visibleJobs.length})</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterCmd("all")}
              className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium ${
                filterCmd === "all" ? "bg-[#B6ED85] text-[#0B120C]" : "bg-white/[0.05] text-[#9BA8A0] hover:text-white"
              }`}
            >
              Todos
            </button>
            {commandsInJobs.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => setFilterCmd(cmd)}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs ${
                  filterCmd === cmd ? "bg-[#B6ED85] font-semibold text-[#0B120C]" : "bg-white/[0.05] text-[#9BA8A0] hover:text-white"
                }`}
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#7D8C83]">
                <th className="pb-2.5 pr-3 font-medium">Figurinha</th>
                <th className="pb-2.5 pr-3 font-medium">Cmd</th>
                <th className="pb-2.5 pr-3 font-medium">Entrada → Saída</th>
                <th className="pb-2.5 pr-3 font-medium">Modo</th>
                <th className="pb-2.5 pr-3 font-medium">Tamanho</th>
                <th className="pb-2.5 pr-3 font-medium">Tempo total</th>
                <th className="pb-2.5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {visibleJobs.map((j) => (
                <tr
                  key={j.id}
                  onClick={() => setActiveJob(j)}
                  className={`cursor-pointer transition-colors hover:bg-white/[0.03] ${
                    activeJob?.id === j.id ? "bg-[#B6ED85]/[0.06]" : ""
                  }`}
                >
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2.5">
                      <div className="checkerboard h-9 w-9 shrink-0 overflow-hidden rounded-md border border-white/10">
                        {j.previewDataUrl && <img src={j.previewDataUrl} alt={j.label} className="h-full w-full object-contain" />}
                      </div>
                      <span className="max-w-[200px] truncate font-medium text-[#F2F6F3]">{j.label}</span>
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#B6ED85]">{j.command}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-[#C8D3CC]">
                    {j.inputWidth}×{j.inputHeight} → <span className="text-[#22C55E]">{j.outputWidth}×{j.outputHeight}</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[#9BA8A0]">{j.fitMode}{j.safeMargin ? " +16px" : ""}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-[#C8D3CC]">{fmtBytes(j.outputBytes)}</td>
                  <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums text-[#F2F6F3]">{fmtMs(j.totalMs)}</td>
                  <td className="py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex items-center gap-1">
                      <a
                        href={`/api/stickers/${j.id}?download=1`}
                        className="rounded p-1.5 text-[#9BA8A0] hover:bg-white/10 hover:text-white"
                        title="Baixar .webp"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDelete(j.id)}
                        className="cursor-pointer rounded p-1.5 text-[#9BA8A0] hover:bg-red-500/15 hover:text-red-300"
                        title="Excluir"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
