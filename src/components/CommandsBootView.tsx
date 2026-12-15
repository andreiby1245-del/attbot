"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Play,
  Plus,
  Search,
  Shield,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { BotCommand, StartupRoutine } from "./types";
import { Badge, ToggleSwitch } from "./ui";
import { MODULE_LABELS, formatMs } from "@/lib/format";

const ROUTINE_CAT: Record<string, { label: string; tone: "emerald" | "sky" | "amber" | "neutral" }> = {
  seguranca: { label: "Segurança", tone: "emerald" },
  midia: { label: "Mídia 512×512", tone: "sky" },
  sistema: { label: "Sistema", tone: "neutral" },
  atualizacao: { label: "Atualização", tone: "amber" },
  notificacao: { label: "Notificação", tone: "emerald" },
};

export function CommandsBootView({
  commands,
  routines,
  prefix,
  version,
  onRefresh,
  onToast,
}: {
  commands: BotCommand[];
  routines: StartupRoutine[];
  prefix: string;
  version: string;
  onRefresh: () => Promise<void>;
  onToast: (kind: "success" | "error" | "info", message: string) => void;
}) {
  const [subTab, setSubTab] = useState<"commands" | "startup">("commands");
  const [query, setQuery] = useState("");
  const [modFilter, setModFilter] = useState("all");
  const [onlyNew, setOnlyNew] = useState(false);
  const [showNewCmd, setShowNewCmd] = useState(false);
  const [showNewRoutine, setShowNewRoutine] = useState(false);
  const [runningBoot, setRunningBoot] = useState(false);

  // New command form
  const [cmdName, setCmdName] = useState("");
  const [cmdModule, setCmdModule] = useState("replies");
  const [cmdDesc, setCmdDesc] = useState("");
  const [cmdResp, setCmdResp] = useState("");
  const [cmdAdmin, setCmdAdmin] = useState(false);
  const [savingCmd, setSavingCmd] = useState(false);

  // New routine form
  const [rtName, setRtName] = useState("");
  const [rtDesc, setRtDesc] = useState("");
  const [rtCat, setRtCat] = useState("sistema");

  const filtered = commands.filter((c) => {
    if (onlyNew && !c.isNew) return false;
    if (modFilter !== "all" && c.module !== modFilter) return false;
    if (query.trim() && !`${c.name} ${c.description} ${c.aliases}`.toLowerCase().includes(query.toLowerCase())) {
      return false;
    }
    return true;
  });

  const toggleCmd = async (cmd: BotCommand, enabled: boolean) => {
    const res = await fetch(`/api/commands/${cmd.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) {
      onToast("error", "Falha ao alterar comando.");
      return;
    }
    onToast("info", `${prefix}${cmd.name} ${enabled ? "ativado" : "pausado"}.`);
    await onRefresh();
  };

  const createCmd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCmd(true);
    try {
      const res = await fetch("/api/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cmdName,
          module: cmdModule,
          description: cmdDesc,
          response: cmdResp,
          adminOnly: cmdAdmin,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao criar comando.");
      setCmdName("");
      setCmdDesc("");
      setCmdResp("");
      setCmdAdmin(false);
      setShowNewCmd(false);
      onToast("success", `Comando ${prefix}${json.command.name} criado!`);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao criar comando.");
    } finally {
      setSavingCmd(false);
    }
  };

  const deleteCmd = async (cmd: BotCommand) => {
    const res = await fetch(`/api/commands/${cmd.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      onToast("error", json.error || "Erro ao remover comando.");
      return;
    }
    onToast("info", `Comando ${prefix}${cmd.name} removido.`);
    await onRefresh();
  };

  const patchRoutine = async (id: number, body: { enabled?: boolean; move?: "up" | "down" }) => {
    const res = await fetch(`/api/startup/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) await onRefresh();
  };

  const runBoot = async () => {
    setRunningBoot(true);
    try {
      const res = await fetch("/api/startup/run", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro no diagnóstico.");
      onToast("success", `Diagnóstico de inicialização concluído em ${formatMs(json.totalMs)}!`);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao rodar boot.");
    } finally {
      setRunningBoot(false);
    }
  };

  const createRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/startup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: rtName, description: rtDesc, category: rtCat }),
    });
    const json = await res.json();
    if (!res.ok) {
      onToast("error", json.error || "Erro ao adicionar rotina.");
      return;
    }
    setRtName("");
    setRtDesc("");
    setShowNewRoutine(false);
    onToast("success", `Rotina "${json.routine.name}" adicionada.`);
    await onRefresh();
  };

  const deleteRoutine = async (id: number) => {
    const res = await fetch(`/api/startup/${id}`, { method: "DELETE" });
    if (res.ok) {
      onToast("info", "Rotina removida.");
      await onRefresh();
    }
  };

  const totalBootMs = routines.filter((r) => r.enabled).reduce((a, r) => a + r.lastDurationMs, 0);

  return (
    <div className="animate-view space-y-5">
      {/* Top Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs">
          <button
            type="button"
            onClick={() => setSubTab("commands")}
            className={`cursor-pointer rounded-lg px-4 py-2 transition ${
              subTab === "commands" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Comandos ({commands.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("startup")}
            className={`cursor-pointer rounded-lg px-4 py-2 transition ${
              subTab === "startup" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Rotinas de Inicialização ({routines.length})
          </button>
        </div>

        {subTab === "commands" ? (
          <button
            type="button"
            onClick={() => setShowNewCmd((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            {showNewCmd ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showNewCmd ? "Fechar" : "Novo comando"}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewRoutine((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova rotina
            </button>
            <button
              type="button"
              disabled={runningBoot}
              onClick={() => void runBoot()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {runningBoot ? "Executando boot..." : "Executar diagnóstico de boot"}
            </button>
          </div>
        )}
      </div>

      {subTab === "commands" ? (
        <>
          {showNewCmd && (
            <form onSubmit={createCmd} className="card-surface space-y-3 border-emerald-200 p-5">
              <h3 className="text-sm font-semibold text-slate-900">Criar comando personalizado</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Nome (sem {prefix})</label>
                  <input
                    required
                    value={cmdName}
                    onChange={(e) => setCmdName(e.target.value)}
                    placeholder="ex.: regras"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Módulo</label>
                  <select
                    value={cmdModule}
                    onChange={(e) => setCmdModule(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    {Object.entries(MODULE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Descrição curta</label>
                  <input
                    required
                    value={cmdDesc}
                    onChange={(e) => setCmdDesc(e.target.value)}
                    placeholder="Mostra as regras do grupo"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Resposta do bot</label>
                <textarea
                  required
                  rows={2}
                  value={cmdResp}
                  onChange={(e) => setCmdResp(e.target.value)}
                  placeholder="1. Sem spam · 2. Respeite todos · 3. Use !menu para figurinhas!"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <ToggleSwitch checked={cmdAdmin} onChange={setCmdAdmin} label="Somente admins" />
                  Apenas administradores
                </label>
                <button
                  type="submit"
                  disabled={savingCmd}
                  className="cursor-pointer rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {savingCmd ? "Salvando..." : "Salvar comando"}
                </button>
              </div>
            </form>
          )}

          <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar comando, apelido ou função..."
                className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-8 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyNew((v) => !v)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  onlyNew
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Novos da v{version} ({commands.filter((c) => c.isNew).length})
              </button>
              <select
                value={modFilter}
                onChange={(e) => setModFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
              >
                <option value="all">Todos os módulos</option>
                {Object.entries(MODULE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((cmd) => (
              <div
                key={cmd.id}
                className={`card-surface flex flex-col justify-between p-4 transition ${
                  !cmd.enabled ? "opacity-60" : ""
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {prefix}
                        {cmd.name}
                      </span>
                      {cmd.isNew && <Badge tone="emerald">novo</Badge>}
                      {cmd.isCustom && <Badge tone="sky">Próprio</Badge>}
                      {cmd.adminOnly && (
                        <Badge tone="amber">
                          <Shield className="h-2.5 w-2.5" />
                          Admin
                        </Badge>
                      )}
                    </div>
                    <ToggleSwitch
                      checked={cmd.enabled}
                      onChange={(v) => void toggleCmd(cmd, v)}
                      label={`Ativar ${prefix}${cmd.name}`}
                    />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{cmd.description}</p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                  <code className="truncate rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                    {cmd.usage}
                  </code>
                  <div className="flex shrink-0 items-center gap-2">
                    {cmd.hotReloadable && (
                      <span className="inline-flex items-center gap-0.5 text-emerald-700" title="Recarregável sem reiniciar o bot">
                        <Zap className="h-3 w-3" />
                        live
                      </span>
                    )}
                    <span className="tabular-nums">{MODULE_LABELS[cmd.module] || cmd.module}</span>
                    {cmd.isCustom && (
                      <button
                        type="button"
                        onClick={() => void deleteCmd(cmd)}
                        aria-label={`Remover ${cmd.name}`}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-4">
          {showNewRoutine && (
            <form onSubmit={createRoutine} className="card-surface grid grid-cols-1 gap-3 p-5 sm:grid-cols-12">
              <input
                required
                value={rtName}
                onChange={(e) => setRtName(e.target.value)}
                placeholder="Nome da rotina (ex.: Enviar resumo ao dono)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:col-span-4"
              />
              <input
                required
                value={rtDesc}
                onChange={(e) => setRtDesc(e.target.value)}
                placeholder="O que o bot executa ao iniciar..."
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:col-span-5"
              />
              <select
                value={rtCat}
                onChange={(e) => setRtCat(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-2"
              >
                {Object.entries(ROUTINE_CAT).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white sm:col-span-1"
              >
                Salvar
              </button>
            </form>
          )}

          <div className="card-surface overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Sequência de inicialização (<code className="font-mono text-xs">startup.mjs</code>)
                </h3>
                <p className="text-xs text-slate-500">
                  Executada automaticamente ao ligar o núcleo sem bloquear a reconexão do WhatsApp
                </p>
              </div>
              <Badge tone="emerald">
                <CheckCircle2 className="h-3 w-3" />
                Total: {formatMs(totalBootMs)}
              </Badge>
            </div>

            <div className="divide-y divide-slate-100">
              {routines.map((r, idx) => {
                const cat = ROUTINE_CAT[r.category] ?? { label: r.category, tone: "neutral" as const };
                return (
                  <div
                    key={r.id}
                    className={`flex flex-wrap items-center gap-4 px-5 py-3.5 ${!r.enabled ? "opacity-55" : ""}`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold tabular-nums text-slate-700">
                      {idx + 1}
                    </span>
                    <div className="min-w-[220px] flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">{r.name}</p>
                        <Badge tone={cat.tone}>{cat.label}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{r.description}</p>
                      {r.lastDetail && (
                        <p className="mt-1 font-mono text-[11px] text-emerald-800">{r.lastDetail}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        <p className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                          {r.enabled ? formatMs(r.lastDurationMs) : "—"}
                        </p>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">
                          {r.lastStatus === "ok" ? "OK" : r.lastStatus === "warn" ? "Aviso" : r.lastStatus === "skipped" ? "Pausada" : "Pronta"}
                        </p>
                      </div>
                      <div className="flex flex-col">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void patchRoutine(r.id, { move: "up" })}
                          aria-label="Subir rotina"
                          className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === routines.length - 1}
                          onClick={() => void patchRoutine(r.id, { move: "down" })}
                          aria-label="Descer rotina"
                          className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <ToggleSwitch
                        checked={r.enabled}
                        onChange={(v) => void patchRoutine(r.id, { enabled: v })}
                        label={`Ativar ${r.name}`}
                      />
                      {r.key.startsWith("custom-") && (
                        <button
                          type="button"
                          onClick={() => void deleteRoutine(r.id)}
                          aria-label="Remover rotina"
                          className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
