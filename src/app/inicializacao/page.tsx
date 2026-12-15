"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  Loader2,
  Play,
  SkipForward,
  Trash2,
  XCircle,
  Download,
} from "lucide-react";
import type { BootRunRow, ReminderRow, StartupRoutineRow } from "@/db/schema";
import { Switch, WhatsAppText, fmtMs } from "@/components/ui-helpers";

const CAT_BADGE: Record<string, string> = {
  sistema: "bg-sky-500/12 text-sky-300",
  seguranca: "bg-amber-500/12 text-amber-300",
  midia: "bg-[#B6ED85]/12 text-[#B6ED85]",
  whatsapp: "bg-emerald-500/12 text-emerald-300",
};

function StatusIcon({ status }: { status: string }) {
  if (status === "ok") return <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />;
  if (status === "warn") return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />;
  if (status === "fail") return <XCircle className="h-4 w-4 shrink-0 text-red-400" />;
  return <SkipForward className="h-4 w-4 shrink-0 text-[#6E7D74]" />;
}

export default function InicializacaoPage() {
  const [routines, setRoutines] = useState<StartupRoutineRow[]>([]);
  const [runs, setRuns] = useState<BootRunRow[]>([]);
  const [selectedRun, setSelectedRun] = useState<BootRunRow | null>(null);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/startup", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        setRoutines(json.routines || []);
        setRuns(json.runs || []);
        setReminders(json.reminders || []);
        if (json.runs?.length) setSelectedRun((prev) => prev || json.runs[0]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const patchRoutine = async (id: number, body: Record<string, unknown>) => {
    const res = await fetch(`/api/startup/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const { routine } = await res.json();
      setRoutines((prev) => prev.map((r) => (r.id === id ? routine : r)).sort((a, b) => a.sortOrder - b.sortOrder));
    }
  };

  const moveRoutine = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= routines.length) return;
    const a = routines[idx];
    const b = routines[targetIdx];
    await Promise.all([
      patchRoutine(a.id, { sortOrder: b.sortOrder }),
      patchRoutine(b.id, { sortOrder: a.sortOrder }),
    ]);
  };

  const runBoot = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/startup/run", { method: "POST" });
      const json = await res.json();
      if (res.ok) {
        setRoutines(json.routines || []);
        setSelectedRun(json.run);
        setRuns((prev) => [json.run, ...prev].slice(0, 10));
      }
    } finally {
      setRunning(false);
    }
  };

  const removeReminder = async (id: number) => {
    const res = await fetch(`/api/reminders/${id}`, { method: "DELETE" });
    if (res.ok) setReminders((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F2F6F3]">Inicialização inteligente (Boot)</h1>
          <p className="mt-1 text-sm text-[#9BA8A0]">
            O que o <span className="font-mono text-[#C8D3CC]">startup.mjs</span> faz automaticamente toda vez que você abre o <span className="font-mono">INICIAR-WINDOWS.bat</span> ou <span className="font-mono">iniciar.sh</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/update/config-export"
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#121815] px-3.5 py-2 text-xs font-medium text-[#F2F6F3] hover:bg-white/[0.07]"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar config
          </a>
          <button
            type="button"
            onClick={runBoot}
            disabled={running}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#B6ED85] px-4 py-2 text-sm font-semibold text-[#0B120C] transition-colors hover:bg-[#9BE35E] disabled:opacity-60"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? "Executando boot..." : "Executar diagnóstico real"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Routines list */}
        <div className="space-y-2.5 xl:col-span-7">
          {loading ? (
            <div className="h-96 animate-pulse rounded-2xl bg-[#121815]" />
          ) : (
            routines.map((r, idx) => (
              <div
                key={r.id}
                className={`rounded-xl border bg-[#121815] p-4 transition-colors ${
                  r.enabled ? "border-white/[0.08]" : "border-white/[0.04] opacity-60"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-0.5 flex flex-col items-center gap-0.5">
                      <span className="font-mono text-[10px] font-bold text-[#6E7D74]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <StatusIcon status={r.enabled ? r.lastStatus : "skipped"} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[#F2F6F3]">{r.title}</h3>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${CAT_BADGE[r.category] || "bg-white/10 text-white"}`}>
                          {r.category}
                        </span>
                        {r.enabled && r.lastDurationMs > 0 && (
                          <span className="font-mono text-[10px] tabular-nums text-[#7D8C83]">{fmtMs(r.lastDurationMs)}</span>
                        )}
                      </div>
                      <p className="text-xs text-[#9BA8A0]">{r.description}</p>
                      <p className="font-mono text-[11px] text-[#7D8C83]">{r.lastMessage}</p>

                      {/* Inline routine-specific controls */}
                      {r.key === "cleanTemp" && r.enabled && (
                        <div className="flex items-center gap-2 pt-1.5 text-xs text-[#C8D3CC]">
                          <span>Remover pastas com mais de</span>
                          <input
                            type="number"
                            min={5}
                            max={1440}
                            defaultValue={Number(r.configJson?.tempMaxAgeMin ?? 30)}
                            onBlur={(e) => void patchRoutine(r.id, { configJson: { tempMaxAgeMin: Math.max(5, Number(e.target.value) || 30) } })}
                            className="w-16 rounded border border-white/10 bg-[#0A0E0C] px-2 py-0.5 font-mono text-xs text-[#F2F6F3]"
                          />
                          <span>min</span>
                        </div>
                      )}
                      {r.key === "dailyBackup" && r.enabled && (
                        <div className="flex items-center gap-2 pt-1.5 text-xs text-[#C8D3CC]">
                          <span>Manter últimos</span>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            defaultValue={Number(r.configJson?.keepBackups ?? 5)}
                            onBlur={(e) => void patchRoutine(r.id, { configJson: { keepBackups: Math.max(1, Math.min(30, Number(e.target.value) || 5)) } })}
                            className="w-14 rounded border border-white/10 bg-[#0A0E0C] px-2 py-0.5 font-mono text-xs text-[#F2F6F3]"
                          />
                          <span>backups diários</span>
                        </div>
                      )}
                      {r.key === "notifyOwner" && r.enabled && (
                        <label className="inline-flex cursor-pointer items-center gap-2 pt-1.5 text-xs text-[#C8D3CC]">
                          <input
                            type="checkbox"
                            checked={Boolean(r.configJson?.notifyPrimaryGroup)}
                            onChange={(e) => void patchRoutine(r.id, { configJson: { notifyPrimaryGroup: e.target.checked } })}
                            className="accent-[#B6ED85]"
                          />
                          Também avisar no grupo principal (cuidado com spam)
                        </label>
                      )}
                      {r.key === "updateBio" && r.enabled && (
                        <div className="pt-1.5">
                          <input
                            type="text"
                            maxLength={130}
                            defaultValue={String(r.configJson?.template || "🤖 {{bot}} v{{versao}} · online desde {{hora}}")}
                            onBlur={(e) => void patchRoutine(r.id, { configJson: { template: e.target.value } })}
                            className="w-full rounded border border-white/10 bg-[#0A0E0C] px-2.5 py-1 font-mono text-[11px] text-[#F2F6F3]"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void moveRoutine(idx, -1)}
                      aria-label="Subir"
                      className="cursor-pointer rounded p-1 text-[#7D8C83] hover:bg-white/10 hover:text-white disabled:opacity-25"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === routines.length - 1}
                      onClick={() => void moveRoutine(idx, 1)}
                      aria-label="Descer"
                      className="cursor-pointer rounded p-1 text-[#7D8C83] hover:bg-white/10 hover:text-white disabled:opacity-25"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <Switch checked={r.enabled} onChange={(v) => void patchRoutine(r.id, { enabled: v })} label={r.title} />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right: Terminal + WhatsApp Owner Preview + Reminders */}
        <div className="space-y-5 xl:col-span-5">
          {/* Terminal */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-[#080C0A]">
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#111714] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
                <span className="ml-1 font-mono text-xs text-[#9BA8A0]">startup.mjs · console</span>
              </div>
              {selectedRun && (
                <span className="font-mono text-[11px] tabular-nums text-[#B6ED85]">
                  {fmtMs(selectedRun.totalMs)} · {selectedRun.okCount} OK
                  {selectedRun.warnCount ? ` · ${selectedRun.warnCount} aviso` : ""}
                </span>
              )}
            </div>
            <div className="max-h-[320px] space-y-1.5 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed">
              <div className="text-[#B6ED85]">$ node --env-file-if-exists=.env main.mjs</div>
              {selectedRun?.stepsJson.map((s) => (
                <div key={s.key} className="flex items-start gap-2">
                  <span
                    className={`shrink-0 font-bold ${
                      s.status === "ok"
                        ? "text-[#22C55E]"
                        : s.status === "warn"
                          ? "text-amber-400"
                          : s.status === "fail"
                            ? "text-red-400"
                            : "text-[#5C6B62]"
                    }`}
                  >
                    [{s.status.toUpperCase().padEnd(4)}]
                  </span>
                  <span className="text-[#C8D3CC]">
                    {s.title}: <span className="text-[#8A9990]">{s.message}</span>{" "}
                    {s.ms > 0 && <span className="text-[#6E7D74]">({s.ms}ms)</span>}
                  </span>
                </div>
              ))}
            </div>
            {runs.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.06] bg-[#0E1411] px-3 py-2">
                <span className="text-[10px] text-[#6E7D74]">Execuções:</span>
                {runs.slice(0, 6).map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedRun(run)}
                    className={`shrink-0 cursor-pointer rounded px-2 py-0.5 font-mono text-[10px] ${
                      selectedRun?.id === run.id ? "bg-[#B6ED85] font-semibold text-[#0B120C]" : "bg-white/[0.05] text-[#9BA8A0]"
                    }`}
                  >
                    #{run.id} · {fmtMs(run.totalMs)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Owner WhatsApp Message Preview */}
          {selectedRun?.ownerMessage && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#121815] p-4">
              <p className="mb-2.5 text-xs font-semibold text-[#F2F6F3]">
                Prévia da mensagem enviada ao seu WhatsApp ao ligar
              </p>
              <div className="rounded-2xl rounded-tl-sm border border-[#22C55E]/20 bg-[#17281F] p-3.5 text-xs leading-relaxed text-[#E4EFE8]">
                <WhatsAppText text={selectedRun.ownerMessage} />
              </div>
            </div>
          )}

          {/* Pending Reminders */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#121815] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-semibold text-[#F2F6F3]">
                <Bell className="h-3.5 w-3.5 text-[#B6ED85]" />
                Lembretes restaurados no boot ({reminders.length})
              </h3>
              <span className="font-mono text-[10px] text-[#7D8C83]">!lembrar</span>
            </div>
            {reminders.length === 0 ? (
              <p className="text-xs text-[#7D8C83]">Nenhum lembrete pendente. Crie um em Comandos com <code className="font-mono">!lembrar 10m texto</code>.</p>
            ) : (
              <div className="space-y-2">
                {reminders.map((rem) => (
                  <div key={rem.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0A0E0C] px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate text-[#F2F6F3]">{rem.message}</p>
                      <p className="font-mono text-[10px] text-[#7D8C83]">prazo: {rem.delayLabel}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeReminder(rem.id)}
                      className="cursor-pointer rounded p-1 text-[#7D8C83] hover:bg-red-500/15 hover:text-red-300"
                      title="Remover"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
