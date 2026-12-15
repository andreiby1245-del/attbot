"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  GitBranch,
  Maximize2,
  Rocket,
  ShieldAlert,
  Sparkles,
  Terminal,
  RefreshCw,
} from "lucide-react";
import type { BotSettingsRow, BootRunRow, DependencyCheckRow, StickerJobRow } from "@/db/schema";
import type { CommandTimingSummary } from "@/lib/timing-stats";
import { REPO_AUDIT_FIXES } from "@/lib/command-catalog";
import { TimingChart } from "@/components/TimingChart";
import { FIT_META, TIME_MODE_META, Switch, fmtBytes, fmtMs } from "@/components/ui-helpers";

interface OverviewData {
  settings: BotSettingsRow;
  release: {
    repo: string;
    baseCommit: string;
    fromVersion: string;
    toVersion: string;
    totalFiles: number;
    otaFiles: number;
    modifiedFiles: number;
    newFiles: number;
  };
  timings: {
    totalCount: number;
    standardCount: number;
    compliancePct: number;
    overallAvgMs: number;
    fastestMs: number;
    avgOutputBytes: number;
    byCommand: CommandTimingSummary[];
  };
  recentStickers: StickerJobRow[];
  commandsSummary: { total: number; enabled: number; newCount: number; customCount: number };
  startupSummary: { total: number; enabled: number; latestBoot: BootRunRow | null; pendingReminders: number };
  dependenciesSummary: { total: number; updated: number; critical: number; items: DependencyCheckRow[] };
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/overview", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao carregar dados.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/overview", { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Falha ao carregar dados.");
        if (active) setData(json);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Erro ao carregar.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateSetting = async (patch: Partial<BotSettingsRow>, label: string) => {
    if (!data) return;
    setSavingKey(label);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao salvar.");
      setData((prev) => (prev ? { ...prev, settings: json.settings } : prev));
      setSavedNotice(`${label} salvo`);
      setTimeout(() => setSavedNotice(null), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-[#121815]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-white/[0.06] bg-[#121815]" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-[#121815]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
        <p className="font-semibold">Não foi possível carregar o painel.</p>
        <p className="mt-1 text-red-300/80">{error}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void load();
          }}
          className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Tentar novamente
        </button>
      </div>
    );
  }

  const { settings, release, timings, recentStickers, commandsSummary, startupSummary, dependenciesSummary } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-6 lg:flex-row lg:items-end">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B6ED85]/30 bg-[#B6ED85]/10 px-2.5 py-0.5 font-mono font-medium text-[#B6ED85]">
              v{release.fromVersion} → v{release.toVersion}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[#9BA8A0]">
              <GitBranch className="h-3.5 w-3.5" />
              {release.repo} ({release.baseCommit})
            </span>
            <span className="text-[#6E7D74]">·</span>
            <span className="text-[#9BA8A0]">
              {release.modifiedFiles} alterados, {release.newFiles} novos
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F2F6F3] sm:text-3xl">
            Atualização {settings.botName} pronta para importar
          </h1>
          <p className="max-w-2xl text-sm text-[#9BA8A0]">
            Tempo medido em cada figurinha, saída padronizada em <span className="font-mono text-[#F2F6F3]">512×512</span> (protobuf, VP8X e EXIF),
            20 comandos novos, rotinas de inicialização e atualização de segurança para o Baileys 7.2.2.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/estudio"
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#121815] px-4 py-2.5 text-sm font-medium text-[#F2F6F3] transition-colors hover:bg-[#1A231E]"
          >
            <Sparkles className="h-4 w-4 text-[#B6ED85]" />
            Testar 512×512
          </Link>
          <a
            href="/api/update/zip?layout=root&scripts=1"
            className="inline-flex items-center gap-2 rounded-lg bg-[#B6ED85] px-4 py-2.5 text-sm font-semibold text-[#0B120C] transition-colors hover:bg-[#9BE35E]"
          >
            <Download className="h-4 w-4" />
            Baixar pacote v2.9.0
          </a>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#121815] p-4">
          <div className="flex items-center justify-between text-xs text-[#9BA8A0]">
            <span>Tempo médio / figurinha</span>
            <Clock className="h-4 w-4 text-[#B6ED85]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-[#F2F6F3]">
              {fmtMs(timings.overallAvgMs)}
            </span>
            <span className="font-mono text-xs text-[#7D8C83]">mín {fmtMs(timings.fastestMs)}</span>
          </div>
          <p className="mt-1 text-xs text-[#7D8C83]">
            {timings.totalCount} medições reais · média {fmtBytes(timings.avgOutputBytes)}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#121815] p-4">
          <div className="flex items-center justify-between text-xs text-[#9BA8A0]">
            <span>Padrão 512×512 WebP</span>
            <Maximize2 className="h-4 w-4 text-[#22C55E]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-[#F2F6F3]">
              {timings.compliancePct}%
            </span>
            <span className="text-xs text-[#22C55E]">
              {timings.standardCount}/{timings.totalCount} válidas
            </span>
          </div>
          <p className="mt-1 text-xs text-[#7D8C83]">VP8X + EXIF + protobuf · ≤ 100 KB</p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#121815] p-4">
          <div className="flex items-center justify-between text-xs text-[#9BA8A0]">
            <span>Comandos ativos</span>
            <Terminal className="h-4 w-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-[#F2F6F3]">
              {commandsSummary.enabled}
            </span>
            <span className="rounded bg-[#B6ED85]/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#B6ED85]">
              +{commandsSummary.newCount} novos
            </span>
          </div>
          <p className="mt-1 text-xs text-[#7D8C83]">
            de {commandsSummary.total} cadastrados{commandsSummary.customCount ? ` · ${commandsSummary.customCount} próprio(s)` : ""}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#121815] p-4">
          <div className="flex items-center justify-between text-xs text-[#9BA8A0]">
            <span>Pacotes & Boot</span>
            <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-[#F2F6F3]">
              {dependenciesSummary.updated}/{dependenciesSummary.total}
            </span>
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-300">
              {dependenciesSummary.critical} crítica corrigida
            </span>
          </div>
          <p className="mt-1 text-xs text-[#7D8C83]">
            {startupSummary.enabled}/{startupSummary.total} rotinas de boot ativas
          </p>
        </div>
      </section>

      {/* Main Grid: Chart + Quick Bot Settings */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-white/[0.08] bg-[#121815] p-5 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#F2F6F3]">Tempo de geração por comando</h2>
              <p className="text-xs text-[#7D8C83]">
                Medido com <span className="font-mono">performance.now()</span> no motor sharp 512×512 (salvo no PostgreSQL)
              </p>
            </div>
            <Link
              href="/estudio"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B6ED85] hover:underline"
            >
              Abrir estúdio <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <TimingChart data={timings.byCommand} height={250} />
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#121815] p-5 xl:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#F2F6F3]">Padrão do bot (v2.9)</h2>
                <p className="text-xs text-[#7D8C83]">Salvo automaticamente e exportável</p>
              </div>
              {savedNotice && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#B6ED85]/15 px-2 py-0.5 text-[11px] font-medium text-[#B6ED85]">
                  <CheckCircle2 className="h-3 w-3" /> {savedNotice}
                </span>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="qs-fit" className="block text-xs font-medium text-[#C8D3CC]">
                Enquadramento padrão (512×512)
              </label>
              <select
                id="qs-fit"
                value={settings.stickerFit}
                disabled={savingKey !== null}
                onChange={(e) => void updateSetting({ stickerFit: e.target.value }, "Enquadramento")}
                className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] focus:border-[#B6ED85]/60 focus:outline-none"
              >
                {Object.entries(FIT_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label} ({k}) — {v.desc}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="qs-time" className="block text-xs font-medium text-[#C8D3CC]">
                Exibir tempo de cada figurinha no chat
              </label>
              <select
                id="qs-time"
                value={settings.showStickerTime}
                disabled={savingKey !== null}
                onChange={(e) => void updateSetting({ showStickerTime: e.target.value }, "Modo de tempo")}
                className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3] focus:border-[#B6ED85]/60 focus:outline-none"
              >
                {Object.entries(TIME_MODE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#7D8C83]">{TIME_MODE_META[settings.showStickerTime]?.desc}</p>
            </div>

            <div className="space-y-3 border-t border-white/[0.06] pt-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#F2F6F3]">Reagir com ⏳ → ✅</p>
                  <p className="text-[11px] text-[#7D8C83]">Feedback imediato enquanto gera</p>
                </div>
                <Switch
                  checked={settings.stickerReaction}
                  disabled={savingKey !== null}
                  label="Reagir com emoji"
                  onChange={(v) => void updateSetting({ stickerReaction: v }, "Reação")}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#F2F6F3]">Margem segura de 16 px</p>
                  <p className="text-[11px] text-[#7D8C83]">Borda transparente recomendada pelo WhatsApp</p>
                </div>
                <Switch
                  checked={settings.stickerSafeMargin}
                  disabled={savingKey !== null}
                  label="Margem segura 16px"
                  onChange={(v) => void updateSetting({ stickerSafeMargin: v }, "Margem")}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs">
            <a href="/api/update/config-export" className="font-medium text-[#B6ED85] hover:underline">
              Exportar config-patch.json
            </a>
            <Link href="/inicializacao" className="inline-flex items-center gap-1 text-[#9BA8A0] hover:text-white">
              <Rocket className="h-3.5 w-3.5" /> Boot ({startupSummary.latestBoot ? fmtMs(startupSummary.latestBoot.totalMs) : "—"})
            </Link>
          </div>
        </div>
      </section>

      {/* Recent Real 512×512 Stickers */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#121815] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#F2F6F3]">Últimas figurinhas 512×512 medidas</h2>
            <p className="text-xs text-[#7D8C83]">Arquivos WebP reais com VP8X, EXIF ({settings.botName} · {settings.author}) e tempo exato</p>
          </div>
          <Link href="/estudio" className="text-xs font-medium text-[#B6ED85] hover:underline">
            Ver histórico completo
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {recentStickers.map((job) => (
            <a
              key={job.id}
              href={`/api/stickers/${job.id}?download=1`}
              title={`Baixar ${job.label} (${job.outputWidth}×${job.outputHeight}, ${fmtBytes(job.outputBytes)})`}
              className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0D120F] transition-colors hover:border-[#B6ED85]/40"
            >
              <div className="checkerboard relative aspect-square w-full overflow-hidden p-1.5">
                {job.previewDataUrl && (
                  <img
                    src={job.previewDataUrl}
                    alt={job.label}
                    className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                  />
                )}
                <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B6ED85]">
                  {job.command}
                </span>
              </div>
              <div className="space-y-0.5 p-2">
                <p className="truncate text-[11px] font-medium text-[#F2F6F3]">{job.label}</p>
                <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#9BA8A0]">
                  <span className="text-[#B6ED85]">{fmtMs(job.totalMs)}</span>
                  <span>{Math.max(1, Math.round(job.outputBytes / 1024))} KB</span>
                </div>
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* Root-cause fixes found in attbot */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#F2F6F3]">Correções encontradas no seu repositório</h2>
            <p className="text-xs text-[#7D8C83]">Auditoria direta do código de {release.repo} (v2.8.1 → v2.9.0)</p>
          </div>
          <Link href="/atualizacoes" className="inline-flex items-center gap-1 text-xs font-medium text-[#B6ED85] hover:underline">
            Inspecionar arquivos e baixar <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {REPO_AUDIT_FIXES.map((fix) => (
            <div key={fix.id} className="rounded-xl border border-white/[0.08] bg-[#121815] p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="rounded bg-[#B6ED85]/12 px-2 py-0.5 text-[11px] font-semibold text-[#B6ED85]">
                  {fix.tag}
                </span>
                <span className="truncate font-mono text-[11px] text-[#7D8C83]">{fix.file}</span>
              </div>
              <h3 className="text-sm font-semibold text-[#F2F6F3]">{fix.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-[#8E9C93]">
                <span className="font-medium text-red-300/90">Antes: </span>
                {fix.before}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#C8D3CC]">
                <span className="font-medium text-[#B6ED85]">v2.9.0: </span>
                {fix.after}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
