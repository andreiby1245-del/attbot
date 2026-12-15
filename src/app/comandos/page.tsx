"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Search,
  Send,
  Trash2,
  Pencil,
  X,
  Loader2,
  Play,
  Shield,
} from "lucide-react";
import type { BotCommandRow } from "@/db/schema";
import { MODULE_LABELS } from "@/lib/command-catalog";
import { Switch, WhatsAppText, fmtMs } from "@/components/ui-helpers";

interface ChatMsg {
  id: string;
  from: "user" | "bot";
  text: string;
  imageDataUrl?: string | null;
  isSticker?: boolean;
  poll?: { name: string; values: string[] } | null;
  elapsedMs?: number;
  time: string;
}

const QUICK_TESTS = [
  "!tempos",
  "!status",
  "!dado 2d20+3",
  "!calc (15 + 5) * 3",
  "!escolher pizza | sushi | lanche",
  "!ft neon | Bmax v2.9!",
  "!qc Agora tudo sai 512×512!",
  "!enquete Melhor modo? | Inteira | Cheia | Redonda",
  "!qr https://github.com/andreiby1245-del/attbot",
  "!clima São Paulo",
  "!moeda USD",
  "!lembrar 20m testar no grupo",
  "!novidades",
];

function nowTime() {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export default function ComandosPage() {
  const [commands, setCommands] = useState<BotCommandRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "new" | "orig" | "custom">("all");
  const [modFilter, setModFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BotCommandRow | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    module: "replies",
    description: "",
    usage: "",
    response: "",
    cooldownSec: 0,
  });

  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      from: "bot",
      text: "🤖 *Bmax 2.0 v2.9.0* pronto no simulador!\nClique em um atalho abaixo ou digite qualquer comando (ex.: `!tempos`, `!ft neon | Olá!`, `!dado 2d20`, `!clima Curitiba`).",
      time: "agora",
    },
  ]);
  const [votedPolls, setVotedPolls] = useState<Record<string, number>>({});
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/commands", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setCommands(json.commands || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/commands", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) setCommands(json.commands || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return commands.filter((c) => {
      if (scope === "new" && !c.isNew) return false;
      if (scope === "orig" && (c.isNew || c.isCustom)) return false;
      if (scope === "custom" && !c.isCustom) return false;
      if (modFilter !== "all" && c.module !== modFilter) return false;
      if (!q) return true;
      return (
        c.name.includes(q) ||
        c.description.toLowerCase().includes(q) ||
        (c.aliases || []).some((a) => a.includes(q))
      );
    });
  }, [commands, query, scope, modFilter]);

  const toggleCommand = async (cmd: BotCommandRow, enabled: boolean) => {
    setCommands((prev) => prev.map((c) => (c.id === cmd.id ? { ...c, enabled } : c)));
    const res = await fetch(`/api/commands/${cmd.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) {
      setCommands((prev) => prev.map((c) => (c.id === cmd.id ? { ...c, enabled: !enabled } : c)));
    }
  };

  const openCreate = () => {
    setEditing(null);
    setFormErr(null);
    setForm({ name: "", module: "replies", description: "", usage: "", response: "", cooldownSec: 0 });
    setModalOpen(true);
  };

  const openEdit = (cmd: BotCommandRow) => {
    setEditing(cmd);
    setFormErr(null);
    setForm({
      name: cmd.name,
      module: cmd.module,
      description: cmd.description,
      usage: cmd.usage,
      response: cmd.response,
      cooldownSec: cmd.cooldownSec,
    });
    setModalOpen(true);
  };

  const saveCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const url = editing ? `/api/commands/${editing.id}` : "/api/commands";
    const method = editing ? "PATCH" : "POST";
    const payload = editing
      ? { module: form.module, description: form.description, usage: form.usage, response: form.response, cooldownSec: Number(form.cooldownSec) || 0 }
      : { ...form, name: form.name.replace(/^!+/, "").trim().toLowerCase(), cooldownSec: Number(form.cooldownSec) || 0 };
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setFormErr(json.error || "Erro ao salvar.");
      return;
    }
    setModalOpen(false);
    await load();
  };

  const deleteCommand = async (cmd: BotCommandRow) => {
    const res = await fetch(`/api/commands/${cmd.id}`, { method: "DELETE" });
    if (res.ok) setCommands((prev) => prev.filter((c) => c.id !== cmd.id));
  };

  const runSimulate = async (rawText?: string) => {
    const input = (rawText ?? chatInput).trim();
    if (!input || sending) return;
    if (!rawText) setChatInput("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, from: "user", text: input, time: nowTime() }]);
    setSending(true);
    try {
      const res = await fetch("/api/commands/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input }),
      });
      const json = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          from: "bot",
          text: json.reply || json.error || "Sem resposta.",
          imageDataUrl: json.imageDataUrl,
          isSticker: json.isSticker,
          poll: json.poll,
          elapsedMs: json.elapsedMs,
          time: nowTime(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const newCount = commands.filter((c) => c.isNew).length;
  const activeCount = commands.filter((c) => c.enabled).length;
  const customCount = commands.filter((c) => c.isCustom).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F2F6F3]">Comandos & Simulador</h1>
          <p className="mt-1 text-sm text-[#9BA8A0]">
            {activeCount} de {commands.length} ativos · <span className="text-[#B6ED85]">{newCount} novos na v2.9.0</span> (migrados automaticamente sem apagar seu <span className="font-mono">config.json</span>).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#B6ED85] px-4 py-2 text-sm font-semibold text-[#0B120C] transition-colors hover:bg-[#9BE35E]"
        >
          <Plus className="h-4 w-4" />
          Novo comando
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Catalog */}
        <div className="space-y-4 xl:col-span-7">
          <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#121815] p-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7D74]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar comando, atalho ou função..."
                  className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] py-2 pl-9 pr-3 text-sm text-[#F2F6F3] placeholder:text-[#5C6B62] focus:border-[#B6ED85]/60 focus:outline-none"
                />
              </div>
              <select
                value={modFilter}
                onChange={(e) => setModFilter(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3]"
              >
                <option value="all">Todos os módulos</option>
                {Object.entries(MODULE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v.emoji} {v.label}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all", label: `Todos (${commands.length})` },
                { id: "new", label: `Novos v2.9 (${newCount})` },
                { id: "orig", label: `Originais (${commands.length - newCount - customCount})` },
                { id: "custom", label: `Próprios (${customCount})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setScope(t.id as typeof scope)}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    scope === t.id ? "bg-[#B6ED85] text-[#0B120C] font-semibold" : "bg-white/[0.05] text-[#9BA8A0] hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {loading ? (
              <div className="h-64 animate-pulse rounded-2xl bg-[#121815]" />
            ) : filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-sm text-[#7D8C83]">
                Nenhum comando encontrado com esse filtro.
              </div>
            ) : (
              filtered.map((cmd) => {
                const mod = MODULE_LABELS[cmd.module];
                return (
                  <div
                    key={cmd.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border bg-[#121815] p-3.5 transition-colors ${
                      cmd.enabled ? "border-white/[0.08]" : "border-white/[0.04] opacity-55"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#F2F6F3]">!{cmd.name}</span>
                        {cmd.isNew && (
                          <span className="rounded bg-[#B6ED85]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B6ED85]">
                            NOVO 2.9
                          </span>
                        )}
                        {cmd.isCustom && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                            PRÓPRIO
                          </span>
                        )}
                        {cmd.adminOnly && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            <Shield className="h-2.5 w-2.5" /> Admin
                          </span>
                        )}
                        <span className="text-[11px] text-[#6E7D74]">{mod?.label || cmd.module}</span>
                        {cmd.cooldownSec > 0 && (
                          <span className="font-mono text-[10px] text-[#6E7D74]">· {cmd.cooldownSec}s</span>
                        )}
                      </div>
                      <p className="text-xs text-[#B4C0B8]">{cmd.description}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-[#7D8C83]">
                        {cmd.usage && <code className="rounded bg-[#0A0E0C] px-1.5 py-0.5 font-mono text-[10px] text-[#9BA8A0]">{cmd.usage}</code>}
                        {cmd.aliases?.length > 0 && (
                          <span className="font-mono text-[10px]">
                            atalhos: {cmd.aliases.map((a) => `!${a}`).join(", ")}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        title="Testar no simulador"
                        onClick={() => void runSimulate(cmd.usage.startsWith("!") && !cmd.usage.includes("(") && !cmd.usage.includes("[") && !cmd.usage.includes("<") ? cmd.usage : `!${cmd.name}`)}
                        className="cursor-pointer rounded-md p-1.5 text-[#9BA8A0] hover:bg-[#B6ED85]/15 hover:text-[#B6ED85]"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Editar"
                        onClick={() => openEdit(cmd)}
                        className="cursor-pointer rounded-md p-1.5 text-[#9BA8A0] hover:bg-white/10 hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {cmd.isCustom && (
                        <button
                          type="button"
                          title="Excluir"
                          onClick={() => void deleteCommand(cmd)}
                          className="cursor-pointer rounded-md p-1.5 text-[#9BA8A0] hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <Switch checked={cmd.enabled} onChange={(v) => void toggleCommand(cmd, v)} label={`Ativar !${cmd.name}`} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Sticky WhatsApp Simulator */}
        <div className="xl:col-span-5">
          <div className="sticky top-6 flex h-[640px] flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B120E]">
            <div className="flex items-center gap-3 border-b border-white/[0.08] bg-[#141E18] px-4 py-3">
              <img src="/samples/bmax-mini-180.png" alt="Bmax" className="h-9 w-9 rounded-full border border-[#B6ED85]/30 object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#F2F6F3]">Bmax 2.0 (Simulador ao vivo)</p>
                <p className="text-[11px] text-[#22C55E]">● executa no servidor · gera WebP/QR/clima reais</p>
              </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#0F1713] px-3 py-2">
              {QUICK_TESTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void runSimulate(q)}
                  className="shrink-0 cursor-pointer rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] text-[#C8D3CC] transition-colors hover:border-[#B6ED85]/40 hover:text-[#B6ED85]"
                >
                  {q.length > 22 ? q.slice(0, 22) + "…" : q}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.from === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[88%] space-y-2 rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.from === "user"
                        ? "rounded-tr-sm bg-[#1F4A32] text-[#F2F6F3]"
                        : "rounded-tl-sm border border-white/[0.07] bg-[#16201A] text-[#DCE6DF]"
                    }`}
                  >
                    {m.imageDataUrl && (
                      <div className={`overflow-hidden rounded-xl ${m.isSticker ? "checkerboard h-44 w-44 p-1" : "bg-white p-1.5 w-44"}`}>
                        <img src={m.imageDataUrl} alt="Resposta" className="h-full w-full object-contain" />
                      </div>
                    )}
                    {m.poll && (
                      <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#0E1511] p-3">
                        <p className="font-semibold text-[#F2F6F3]">{m.poll.name}</p>
                        <p className="text-[10px] text-[#7D8C83]">Selecione uma opção</p>
                        {m.poll.values.map((opt, idx) => {
                          const picked = votedPolls[m.id] === idx;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setVotedPolls((p) => ({ ...p, [m.id]: idx }))}
                              className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] ${
                                picked ? "border-[#B6ED85] bg-[#B6ED85]/15 text-[#F2F6F3]" : "border-white/10 text-[#C8D3CC]"
                              }`}
                            >
                              <span>{opt}</span>
                              <span className="font-mono text-[10px]">{picked ? "1" : "0"}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <WhatsAppText text={m.text} />
                    <div className="flex items-center justify-end gap-2 font-mono text-[10px] text-[#7D8C83]">
                      {m.elapsedMs !== undefined && <span className="text-[#B6ED85]">{fmtMs(m.elapsedMs)}</span>}
                      <span>{m.time}</span>
                    </div>
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 text-xs text-[#7D8C83]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B6ED85]" /> digitando…
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runSimulate();
              }}
              className="flex items-center gap-2 border-t border-white/[0.08] bg-[#141E18] p-3"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Digite um comando (ex.: !tempos, !ft Olá!)"
                className="flex-1 rounded-xl border border-white/10 bg-[#0A0E0C] px-3.5 py-2 text-sm text-[#F2F6F3] placeholder:text-[#5C6B62] focus:border-[#B6ED85]/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !chatInput.trim()}
                aria-label="Enviar comando"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#B6ED85] text-[#0B120C] transition-colors hover:bg-[#9BE35E] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={saveCommand} className="w-full max-w-md space-y-4 rounded-2xl border border-white/12 bg-[#121815] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F2F6F3]">
                {editing ? `Editar !${editing.name}` : "Novo comando personalizado"}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer p-1 text-[#9BA8A0] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            {formErr && <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-200">{formErr}</p>}
            {!editing && (
              <div className="space-y-1">
                <label className="text-xs text-[#C8D3CC]">Nome (sem !)</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="ex.: regras, pix, salve"
                  className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 font-mono text-sm text-[#F2F6F3]"
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#C8D3CC]">Módulo</label>
                <select
                  value={form.module}
                  onChange={(e) => setForm({ ...form, module: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3]"
                >
                  {Object.entries(MODULE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#C8D3CC]">Intervalo (s)</label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={form.cooldownSec}
                  onChange={(e) => setForm({ ...form, cooldownSec: Number(e.target.value) })}
                  className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 font-mono text-sm text-[#F2F6F3]"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#C8D3CC]">Descrição (aparece no !menu)</label>
              <input
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Ex.: Mostra as regras do grupo"
                className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#C8D3CC]">Resposta (aceita {"{{bot}}"}, {"{{autor}}"}, {"{{hora}}"}, {"{{data}}"})</label>
              <textarea
                required
                rows={3}
                value={form.response}
                onChange={(e) => setForm({ ...form, response: e.target.value })}
                placeholder="Ex.: 📌 Regras: respeito e zero spam!"
                className="w-full rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-sm text-[#F2F6F3]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer rounded-lg border border-white/10 px-3.5 py-2 text-xs text-[#C8D3CC]">
                Cancelar
              </button>
              <button type="submit" className="cursor-pointer rounded-lg bg-[#B6ED85] px-4 py-2 text-xs font-semibold text-[#0B120C]">
                Salvar comando
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
