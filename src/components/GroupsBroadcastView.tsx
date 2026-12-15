"use client";

import { useState } from "react";
import {
  CheckCheck,
  Megaphone,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import type { BotChangelog, BotSettings, ChangelogBroadcast, WhatsappGroup } from "./types";
import { Badge, ToggleSwitch } from "./ui";
import { formatDateTime } from "@/lib/format";

function buildDefaultMessage(changelog: BotChangelog, settings: BotSettings, mentionAll: boolean) {
  return [
    `🆙 *${settings.botName} foi atualizado!* (v${changelog.previousVersion} → v${changelog.version})`,
    `_15 arquivos importados de ${settings.repoSlug} — sem perder a conexão do WhatsApp._`,
    mentionAll ? `📣 _Aviso para todos os participantes do grupo (@todos)._` : "",
    "",
    "📌 *O que chegou de novo:*",
    ...changelog.highlights.slice(0, 5).map((h) => `• ${h}`),
    "",
    `✨ *Novos comandos:* ${changelog.newCommands.join(", ")}`,
    `Digite *${settings.prefix}menu* ou *${settings.prefix}novidades* para testar!`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function GroupsBroadcastView({
  settings,
  groups,
  broadcasts,
  changelog,
  onRefresh,
  onUpdateSettings,
  onToast,
}: {
  settings: BotSettings;
  groups: WhatsappGroup[];
  broadcasts: ChangelogBroadcast[];
  changelog: BotChangelog;
  onRefresh: () => Promise<void>;
  onUpdateSettings: (patch: Partial<BotSettings>) => Promise<void>;
  onToast: (kind: "success" | "error" | "info", message: string) => void;
}) {
  const [title, setTitle] = useState(`Novidades do Bmax 2.0 v${changelog.version}`);
  const [mentionAll, setMentionAll] = useState(settings.mentionAllOnUpdate);
  const [message, setMessage] = useState(() => buildDefaultMessage(changelog, settings, settings.mentionAllOnUpdate));
  const [sending, setSending] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [gName, setGName] = useState("");
  const [gJid, setGJid] = useState("");
  const [gMembers, setGMembers] = useState(40);

  const activeGroups = groups.filter((g) => g.notifyOnUpdate);
  const totalMentions = mentionAll
    ? activeGroups.reduce((acc, g) => acc + (g.mentionAll ? g.memberCount : 0), 0)
    : 0;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch("/api/broadcasts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: settings.currentVersion,
          title,
          message,
          mentionAll,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao disparar aviso.");
      onToast(
        "success",
        `Aviso enviado para ${json.broadcast.groupsCount} grupo(s) (${json.broadcast.membersMentioned} menções @todos)!`
      );
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao enviar aviso.");
    } finally {
      setSending(false);
    }
  };

  const patchGroup = async (id: number, patch: Partial<WhatsappGroup>) => {
    const res = await fetch(`/api/groups/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) await onRefresh();
  };

  const addGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: gName,
        jid: gJid,
        memberCount: Number(gMembers) || 10,
        notifyOnUpdate: true,
        mentionAll: true,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      onToast("error", json.error || "Erro ao cadastrar grupo.");
      return;
    }
    setGName("");
    setGJid("");
    setShowAdd(false);
    onToast("success", `Grupo "${json.group.name}" adicionado!`);
    await onRefresh();
  };

  const deleteGroup = async (g: WhatsappGroup) => {
    const res = await fetch(`/api/groups/${g.id}`, { method: "DELETE" });
    if (res.ok) {
      onToast("info", `Grupo "${g.name}" removido.`);
      await onRefresh();
    }
  };

  return (
    <div className="animate-view space-y-6">
      {/* Composer + Live WhatsApp Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form onSubmit={handleSend} className="card-surface space-y-4 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Notificar novidades para todos do grupo
              </h2>
              <p className="text-xs text-slate-500">
                Usa <code className="font-mono">mentions</code> (hidetag limpo): todo mundo recebe notificação sem poluir o chat com números
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMessage(buildDefaultMessage(changelog, settings, mentionAll))}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
              Carregar novidades.json
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Título interno do aviso</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Mensagem formatada para WhatsApp</span>
              <span className="font-mono text-[11px] text-slate-400">{message.length}/3800</span>
            </label>
            <textarea
              required
              rows={9}
              maxLength={3800}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-sans text-xs leading-relaxed focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <ToggleSwitch
                  checked={mentionAll}
                  onChange={(v) => {
                    setMentionAll(v);
                    void onUpdateSettings({ mentionAllOnUpdate: v });
                  }}
                  label="Mencionar todos (@todos)"
                />
                Mencionar todos (<strong className="tabular-nums">{totalMentions}</strong> pessoas)
              </label>
            </div>
            <button
              type="submit"
              disabled={sending || activeGroups.length === 0}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? "Disparando..." : `Notificar ${activeGroups.length} grupo(s)`}
            </button>
          </div>
        </form>

        {/* Authentic WhatsApp Preview */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
          <div className="flex items-center gap-3 bg-[#075E54] px-4 py-3 text-white">
            <img
              src="/images/bmax-avatar.png"
              alt="Bmax 2.0"
              className="h-9 w-9 rounded-full object-cover ring-1 ring-white/25"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {activeGroups[0]?.name || "Grupo Principal · Bmax 2.0"}
              </p>
              <p className="truncate text-[11px] text-emerald-100/90">
                Prévia real · pausa anti-spam {settings.notifyDelayMs} ms
              </p>
            </div>
            {mentionAll && (
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">
                @todos
              </span>
            )}
          </div>
          <div className="bg-wa-chat thin-scroll max-h-[410px] flex-1 overflow-y-auto p-4">
            <div className="max-w-[96%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-800 shadow-xs">
              <p className="mb-1 text-[11px] font-bold text-emerald-700">
                {settings.botName} · Bot oficial
              </p>
              <div className="whitespace-pre-wrap break-words">
                {message.replace(/\*(.*?)\*/g, "$1").replace(/_(.*?)_/g, "$1")}
              </div>
              <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-slate-400">
                {mentionAll && <span className="mr-auto font-medium text-emerald-700">hidetag: {totalMentions} menções</span>}
                <span>agora</span>
                <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200/80 bg-[#F0F2F5] px-4 py-2 text-[11px] text-slate-600">
            <span>{mentionAll ? "Notifica todos sem expor números no texto" : "Envio normal sem menção"}</span>
            <span className="font-mono text-[10.5px] text-emerald-800">{activeGroups.length} grupo(s)</span>
          </div>
        </section>
      </div>

      {/* Groups Table */}
      <section className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-700" />
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">Grupos do WhatsApp ({groups.length})</h3>
              <p className="text-xs text-slate-500">
                Inclui o <code className="font-mono">primaryGroupJid</code> configurado no seu repositório
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar grupo
          </button>
        </div>

        {showAdd && (
          <form onSubmit={addGroup} className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50 p-4 sm:grid-cols-12">
            <input
              required
              value={gName}
              onChange={(e) => setGName(e.target.value)}
              placeholder="Nome do grupo"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-4"
            />
            <input
              required
              value={gJid}
              onChange={(e) => setGJid(e.target.value)}
              placeholder="120363413798618299@g.us"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs sm:col-span-4"
            />
            <input
              type="number"
              min={1}
              max={2048}
              value={gMembers}
              onChange={(e) => setGMembers(Number(e.target.value))}
              placeholder="Membros"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-2"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white sm:col-span-2"
            >
              Cadastrar
            </button>
          </form>
        )}

        <div className="thin-scroll overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Grupo</th>
                <th className="px-3 py-3">Membros</th>
                <th className="px-3 py-3">Avisar updates</th>
                <th className="px-3 py-3">Marcar @todos</th>
                <th className="px-3 py-3">Boas-vindas</th>
                <th className="px-3 py-3">Último aviso</th>
                <th className="px-5 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groups.map((g) => (
                <tr key={g.id}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{g.name}</span>
                      {g.isPrimary && <Badge tone="emerald">Principal</Badge>}
                    </div>
                    <p className="font-mono text-[11px] text-slate-400">{g.jid}</p>
                  </td>
                  <td className="px-3 py-3 font-mono tabular-nums text-slate-700">{g.memberCount}</td>
                  <td className="px-3 py-3">
                    <ToggleSwitch
                      checked={g.notifyOnUpdate}
                      onChange={(v) => void patchGroup(g.id, { notifyOnUpdate: v })}
                      label={`Avisar ${g.name}`}
                    />
                  </td>
                  <td className="px-3 py-3">
                    <ToggleSwitch
                      checked={g.mentionAll}
                      disabled={!g.notifyOnUpdate}
                      onChange={(v) => void patchGroup(g.id, { mentionAll: v })}
                      label={`Marcar todos em ${g.name}`}
                    />
                  </td>
                  <td className="px-3 py-3">
                    <ToggleSwitch
                      checked={g.welcomeEnabled}
                      onChange={(v) => void patchGroup(g.id, { welcomeEnabled: v })}
                      label={`Boas-vindas em ${g.name}`}
                    />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-500">{formatDateTime(g.lastNotifiedAt)}</td>
                  <td className="px-5 py-3 text-right">
                    {!g.isPrimary ? (
                      <button
                        type="button"
                        onClick={() => void deleteGroup(g)}
                        aria-label={`Remover ${g.name}`}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">config.json</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Broadcast History */}
      <section className="card-surface p-5">
        <div className="mb-3 flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-emerald-700" />
          <h3 className="text-[15px] font-semibold text-slate-900">Histórico de avisos ({broadcasts.length})</h3>
        </div>
        <div className="space-y-2.5">
          {broadcasts.map((b) => (
            <div
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3 text-xs"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-emerald-700">v{b.version}</span>
                  <span className="font-semibold text-slate-900">{b.title}</span>
                  <Badge tone={b.status === "sent" ? "emerald" : "amber"}>
                    {b.status === "sent" ? "Enviado" : "Na fila pós-update"}
                  </Badge>
                  {b.mentionAll && <Badge tone="sky">@todos · {b.membersMentioned}</Badge>}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {b.groupsCount} grupo(s) · origem: {b.trigger === "auto_sync" ? "automática" : "manual"}
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-slate-400">{formatDateTime(b.createdAt)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
