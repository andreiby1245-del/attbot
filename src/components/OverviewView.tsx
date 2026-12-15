"use client";

import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Download,
  GitBranch,
  Maximize2,
  Megaphone,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { useState } from "react";
import type { NavTab, OverviewData } from "./types";
import { Badge } from "./ui";
import { StickerLatencyChart } from "./StickerLatencyChart";
import { formatBytes, formatDateTime, formatMs, formatTimeOnly } from "@/lib/format";

export function OverviewView({
  data,
  onNavigate,
  onQuickSync,
  syncing,
  onToast,
}: {
  data: OverviewData;
  onNavigate: (tab: NavTab) => void;
  onQuickSync: () => Promise<void>;
  syncing: boolean;
  onToast: (kind: "success" | "error" | "info", message: string) => void;
}) {
  const { settings, kpis, timingByCommand, stickers, logs, changelog } = data;
  const [copied, setCopied] = useState(false);

  const copyUpdateUrl = async () => {
    const url = `${window.location.origin}/api/update`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onToast("success", "URL /api/update copiada para colar no painel local do bot.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast("info", `Copie manualmente: ${url}`);
    }
  };

  return (
    <div className="animate-view space-y-6">
      {/* Ribbon de novidades da versão */}
      <div className="card-surface flex flex-wrap items-center gap-3 !border-emerald-400/25 px-4 py-3">
        <Badge tone="emerald">
          <Sparkles className="h-3 w-3" />
          NOVO · v{changelog.version}
        </Badge>
        <p className="min-w-0 flex-1 truncate text-xs text-slate-600">{changelog.title}</p>
        <button
          type="button"
          onClick={() => onNavigate("commands")}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/25 transition hover:bg-emerald-400/20"
        >
          +{changelog.newCommands.length} comandos
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate("stickers")}
          className="card-surface group cursor-pointer p-5 text-left transition hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Tempo médio · Estática</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
              {formatMs(kpis.avgStaticMs)}
            </span>
            <span className="text-xs tabular-nums text-slate-500">
              geral {formatMs(kpis.avgStickerMs)}
            </span>
          </div>
          <p className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>{kpis.totalStickers} figurinhas medidas</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-700" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("stickers")}
          className="card-surface group cursor-pointer p-5 text-left transition hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Padrão 512×512</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Maximize2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
              {kpis.standardPct}%
            </span>
            <Badge tone="emerald">EXIF + VP8X</Badge>
          </div>
          <p className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Modo: {settings.stickerFit} · RGBA</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-700" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("extensions")}
          className="card-surface group cursor-pointer p-5 text-left transition hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Extensões &amp; Pacotes</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <PackageCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
              {kpis.extensionsUpgradedInV3} npm
            </span>
            <Badge tone={kpis.extensionsAvailable > 0 ? "amber" : "emerald"}>
              {kpis.extensionsAvailable > 0 ? `${kpis.extensionsAvailable} pendentes` : "Em dia"}
            </Badge>
          </div>
          <p className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>baileys 7.2.2 · sharp 0.35.6</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-700" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("commands")}
          className="card-surface group cursor-pointer p-5 text-left transition hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Comandos &amp; Boot</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Sparkles className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
              {kpis.commandsEnabled}/{kpis.commandsTotal}
            </span>
            <Badge tone="sky">+{kpis.commandsNew} novos</Badge>
          </div>
          <p className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>{kpis.routinesEnabled} rotinas · boot {formatMs(kpis.bootTotalMs)}</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-700" />
          </p>
        </button>
      </div>

      {/* Main Bento Row: Chart (8 cols) + GitHub Auto-Import Card (4 cols) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="card-surface min-w-0 p-5 lg:col-span-7 xl:col-span-8">
          <StickerLatencyChart byCommand={timingByCommand} stickers={stickers} />
        </section>

        <section className="card-surface flex min-w-0 flex-col justify-between p-5 lg:col-span-5 xl:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-emerald-400">
                  <GitBranch className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">
                    Auto-importação GitHub
                  </h2>
                  <p className="text-[11px] text-slate-500">Sem perder a conexão</p>
                </div>
              </div>
              <Badge tone={settings.autoImport ? "emerald" : "neutral"}>
                {settings.autoImport ? `Auto · ${settings.checkIntervalMin}m` : "Manual"}
              </Badge>
            </div>

            <div className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5 text-xs ring-1 ring-slate-200/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Repositório</span>
                <span className="truncate font-mono font-medium text-slate-900">{settings.repoSlug}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Versão</span>
                <span className="font-mono tabular-nums text-slate-900">
                  <span className="text-slate-400">v{settings.repoVersion}</span> →{" "}
                  <strong className="text-emerald-700">v{settings.currentVersion}</strong>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Último commit</span>
                <span className="truncate font-mono text-slate-700">
                  {settings.lastCommitSha} · {settings.lastCommitMessage}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Sessão</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {settings.sessionDir} intacta
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 text-slate-500">Avisos</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-slate-800">
                  <Megaphone className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  {kpis.groupsNotify} grupos · {kpis.mentionableMembers} @todos
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void onQuickSync()}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Sincronizando..." : "Sincronizar & notificar grupos"}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copyUpdateUrl()}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
                {copied ? "Copiado" : "Copiar URL"}
              </button>
              <a
                href="/api/update/zip?layout=root"
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                ZIP p/ GitHub
              </a>
            </div>
            <p className="text-center text-[11px] text-slate-400">
              Última checagem: {formatDateTime(settings.lastCheckedAt)} · {kpis.packageFilesCount} arquivos
            </p>
          </div>
        </section>
      </div>

      {/* Second Row: Recent Stickers (7 cols) + Supervisor Console & v3 highlights (5 cols) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="card-surface min-w-0 p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">
                Últimas figurinhas padronizadas
              </h2>
              <p className="text-xs text-slate-500">
                Cada geração registra resolução de entrada → 512×512, peso e tempo exato
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("stickers")}
              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Abrir estúdio
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {stickers.slice(0, 5).map((job) => (
              <div key={job.id} className="flex items-center gap-3.5 py-2.5 first:pt-0 last:pb-0">
                <div className="bg-checker h-12 w-12 shrink-0 overflow-hidden rounded-xl ring-1 ring-slate-200">
                  <img
                    src={job.previewUrl}
                    alt={job.title}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-emerald-700">{job.command}</span>
                    <p className="truncate text-sm font-medium text-slate-900">{job.title}</p>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                    {job.inputWidth}×{job.inputHeight} → {job.outputWidth}×{job.outputHeight} · {formatBytes(job.outputBytes)} · {job.fitMode}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatMs(job.durationMs)}
                  </p>
                  <p className="text-[11px] text-emerald-700">512×512 OK</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0C1211] text-slate-200 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">Supervisor &amp; Atividade</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              main.mjs · v{changelog.version}
            </span>
          </div>
          <div className="thin-scroll max-h-[340px] flex-1 space-y-2.5 overflow-y-auto p-4 font-mono text-[11.5px] leading-relaxed">
            {logs.slice(0, 12).map((log) => {
              const color =
                log.level === "OK"
                  ? "text-emerald-400"
                  : log.level === "WARN"
                    ? "text-amber-300"
                    : log.level === "SYNC"
                      ? "text-sky-300"
                      : log.level === "BOT"
                        ? "text-teal-300"
                        : "text-slate-400";
              return (
                <div key={log.id} className="flex items-start gap-2">
                  <span className="shrink-0 tabular-nums text-slate-500">{formatTimeOnly(log.createdAt)}</span>
                  <span className={`w-10 shrink-0 font-semibold ${color}`}>[{log.level}]</span>
                  <span className="min-w-0 break-words text-slate-200">{log.message}</span>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-white/10 bg-white/[0.02] px-4 py-2.5 text-[11px] text-slate-400">
            <span>Protegidos: sessao-whatsapp/, config.json, dados/</span>
            <button
              type="button"
              onClick={() => onNavigate("github")}
              className="cursor-pointer font-medium text-emerald-400 hover:text-emerald-300"
            >
              Ver diff →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
