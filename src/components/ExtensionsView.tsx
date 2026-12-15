"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  Terminal,
} from "lucide-react";
import type { ExtensionItem } from "./types";
import { Badge } from "./ui";
import { formatDateTime } from "@/lib/format";

export function ExtensionsView({
  extensions,
  onRefresh,
  onToast,
}: {
  extensions: ExtensionItem[];
  onRefresh: () => Promise<void>;
  onToast: (kind: "success" | "error" | "info", message: string) => void;
}) {
  const [checking, setChecking] = useState(false);
  const [updatingAll, setUpdatingAll] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | "npm" | "system">("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const availableCount = extensions.filter((e) => e.status === "available").length;
  const cautionCount = extensions.filter((e) => e.status === "caution").length;
  const updatedCount = extensions.filter((e) => e.status === "updated").length;

  const handleCheckNpm = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/extensions/check", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao consultar npm.");
      onToast("success", `Registro npm consultado: ${json.liveChecked} pacote(s) verificado(s) ao vivo.`);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao verificar extensões.");
    } finally {
      setChecking(false);
    }
  };

  const handleUpdateAll = async () => {
    setUpdatingAll(true);
    try {
      const res = await fetch("/api/extensions", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao atualizar.");
      onToast(
        "success",
        json.updatedCount
          ? `${json.updatedCount} extensão(ões) segura(s) atualizada(s)!`
          : "Todas as extensões seguras já estão em dia."
      );
      await onRefresh();
    } finally {
      setUpdatingAll(false);
    }
  };

  const handleUpdateOne = async (ext: ExtensionItem, target: "recommended" | "latest") => {
    setBusyId(ext.id);
    try {
      const res = await fetch(`/api/extensions/${ext.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao atualizar.");
      onToast("success", `${ext.name} atualizado para ${json.extension.currentVersion}.`);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao atualizar extensão.");
    } finally {
      setBusyId(null);
    }
  };

  const copyCmd = async (ext: ExtensionItem) => {
    try {
      await navigator.clipboard.writeText(ext.installCmd);
      setCopiedId(ext.id);
      onToast("info", `Comando copiado: ${ext.installCmd}`);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {}
  };

  const list = extensions.filter((e) => (filter === "all" ? true : e.category === filter));

  return (
    <div className="animate-view space-y-6">
      <div className="card-surface flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs text-slate-500">Atualizadas no v3.0</p>
            <p className="text-2xl font-bold tabular-nums text-emerald-700">{updatedCount}</p>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div>
            <p className="text-xs text-slate-500">Atualizações seguras</p>
            <p className="text-2xl font-bold tabular-nums text-amber-700">{availableCount}</p>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div>
            <p className="text-xs text-slate-500">Major (revisar)</p>
            <p className="text-2xl font-bold tabular-nums text-slate-800">{cautionCount}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
            {(["all", "npm", "system"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 ${
                  filter === k ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                {k === "all" ? "Todas" : k === "npm" ? "Pacotes npm" : "Sistema (PC)"}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckNpm()}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            {checking ? "Consultando npm..." : "Buscar no npm"}
          </button>
          <button
            type="button"
            disabled={updatingAll || availableCount === 0}
            onClick={() => void handleUpdateAll()}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
            Atualizar seguras ({availableCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {list.map((ext) => {
          const upgradedFromRepo = ext.repoVersion !== ext.currentVersion;
          return (
            <article key={ext.id} className="card-surface flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-mono text-base font-bold text-slate-900">{ext.name}</h3>
                      <Badge tone="neutral">{ext.category === "npm" ? "npm" : "PC / CLI"}</Badge>
                      {upgradedFromRepo && ext.category === "npm" && (
                        <Badge tone="emerald">Subiu no v3.0</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{ext.description}</p>
                  </div>
                  {ext.status === "updated" ? (
                    <Badge tone="emerald">
                      <CheckCircle2 className="h-3 w-3" />
                      Em dia
                    </Badge>
                  ) : ext.status === "caution" ? (
                    <Badge tone="amber">
                      <AlertTriangle className="h-3 w-3" />
                      Major
                    </Badge>
                  ) : (
                    <Badge tone="sky">Disponível</Badge>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs ring-1 ring-slate-200/70">
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                      GitHub (2.8.1)
                    </span>
                    <p className="mt-0.5 font-mono font-medium tabular-nums text-slate-600">{ext.repoVersion}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                      Atual (v3.0)
                    </span>
                    <p className="mt-0.5 font-mono font-bold tabular-nums text-emerald-700">{ext.currentVersion}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                      Última
                    </span>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">{ext.latestVersion}</p>
                  </div>
                </div>

                <p className="mt-3 text-[11.5px] leading-relaxed text-slate-500">{ext.compatNote}</p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => void copyCmd(ext)}
                  className="inline-flex max-w-[260px] cursor-pointer items-center gap-1.5 truncate rounded-lg bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 hover:bg-slate-200/80"
                  title={ext.installCmd}
                >
                  {copiedId === ext.id ? (
                    <Check className="h-3 w-3 shrink-0 text-emerald-700" />
                  ) : (
                    <Terminal className="h-3 w-3 shrink-0 text-slate-500" />
                  )}
                  <span className="truncate">{ext.installCmd}</span>
                  <Copy className="h-3 w-3 shrink-0 text-slate-400" />
                </button>

                <div className="flex items-center gap-2">
                  {ext.status === "available" && (
                    <button
                      type="button"
                      disabled={busyId === ext.id}
                      onClick={() => void handleUpdateOne(ext, "recommended")}
                      className="cursor-pointer rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {busyId === ext.id ? "Aplicando..." : `Atualizar → ${ext.recommendedVersion}`}
                    </button>
                  )}
                  {ext.status === "caution" && (
                    <button
                      type="button"
                      disabled={busyId === ext.id}
                      onClick={() => void handleUpdateOne(ext, "latest")}
                      className="cursor-pointer rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                    >
                      {busyId === ext.id ? "Aplicando..." : `Forçar ${ext.latestVersion}`}
                    </button>
                  )}
                  {ext.status === "updated" && (
                    <span className="text-[11px] text-slate-400">
                      Checado {formatDateTime(ext.lastCheckedAt)}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
