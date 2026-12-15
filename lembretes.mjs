/**
 * Bmax 2.0 v3.1.0 — Motor de lembretes (!lembrete / !lembretes).
 *
 * Persiste em dados/lembretes.json (sobrevive a reinícios e atualizações),
 * dispara no chat certo usando o socket ATUAL (se reconectar, continua valendo)
 * e tem limites anti-spam por pessoa e por conversa.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const MAX_PER_USER = 5;
const MAX_TOTAL = 200;
const MAX_MINUTES = 7 * 24 * 60; // 7 dias
const MIN_SECONDS = 20;

export function parseReminderDelay(raw) {
  const value = String(raw || '').trim().toLowerCase();
  const match = value.match(/^(\d{1,4})\s*(s|seg|segundos?|m|min|minutos?|h|hora|horas?|d|dia|dias?)$/);
  if (!match) return null;
  const n = Number(match[1]);
  const unit = match[2][0];
  const seconds = unit === 's' ? n : unit === 'm' ? n * 60 : unit === 'h' ? n * 3600 : n * 86400;
  if (seconds < MIN_SECONDS || seconds > MAX_MINUTES * 60) return null;
  return seconds;
}

export function formatDelay(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}min`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(seconds % 3600 ? 1 : 0).replace('.', ',')}h`;
  return `${(seconds / 86400).toFixed(seconds % 86400 ? 1 : 0).replace('.', ',')}d`;
}

export function createReminderEngine({ file, getSocket, onLog = () => {} }) {
  let items = [];
  let timer = null;
  let loaded = false;
  let saveTimer = null;

  async function load() {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      if (Array.isArray(parsed)) {
        items = parsed
          .filter(r => r && typeof r.id === 'string' && typeof r.jid === 'string' && Number(r.dueAt) > 0)
          .slice(0, MAX_TOTAL);
      }
    } catch {}
    loaded = true;
    return items.length;
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void mkdir(dirname(file), { recursive: true })
        .then(() => writeFile(file, JSON.stringify(items, null, 2), 'utf8'))
        .catch(() => {});
    }, 800);
    if (saveTimer.unref) saveTimer.unref();
  }

  function add({ jid, userId, userName, text, seconds }) {
    if (!loaded) throw new Error('Lembretes ainda carregando. Tente de novo em instantes.');
    const mine = items.filter(r => r.userId === userId);
    if (mine.length >= MAX_PER_USER) throw new Error(`Você já tem ${MAX_PER_USER} lembretes ativos. Use !lembretes para ver ou cancelar.`);
    if (items.length >= MAX_TOTAL) throw new Error('O bot atingiu o limite global de lembretes. Tente mais tarde.');
    const item = {
      id: `rem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      jid,
      userId,
      userName: String(userName || '').slice(0, 32),
      text: String(text || '').slice(0, 240),
      dueAt: Date.now() + seconds * 1000,
      createdAt: Date.now(),
    };
    items.push(item);
    scheduleSave();
    return item;
  }

  function list(userId, jid) {
    return items
      .filter(r => r.userId === userId && (!jid || r.jid === jid))
      .sort((a, b) => a.dueAt - b.dueAt);
  }

  function cancel(userId, idOrIndex) {
    const mine = list(userId);
    let target = null;
    if (/^\d{1,2}$/.test(String(idOrIndex))) {
      target = mine[Number(idOrIndex) - 1] || null;
    } else {
      target = items.find(r => r.id === idOrIndex && r.userId === userId) || null;
    }
    if (!target) return null;
    items = items.filter(r => r.id !== target.id);
    scheduleSave();
    return target;
  }

  function cancelAll(userId) {
    const before = items.length;
    items = items.filter(r => r.userId !== userId);
    const removed = before - items.length;
    if (removed) scheduleSave();
    return removed;
  }

  async function tick() {
    if (!loaded || !items.length) return;
    const sock = getSocket();
    if (!sock) return;
    const now = Date.now();
    const due = items.filter(r => r.dueAt <= now);
    if (!due.length) return;
    items = items.filter(r => r.dueAt > now);
    scheduleSave();
    for (const r of due.slice(0, 10)) {
      try {
        const mention = /@g\.us$/i.test(r.jid) && r.userId ? [r.userId] : undefined;
        const tag = r.userId ? `@${String(r.userId).split('@')[0].split(':')[0]}` : r.userName || 'você';
        await sock.sendMessage(r.jid, {
          text: `⏰ *Lembrete!* ${mention ? tag : ''}\n\n${r.text}\n\n_(agendado há ${formatDelay(Math.round((now - r.createdAt) / 1000))})_`,
          mentions: mention,
        });
        onLog({ level: 'BOT', text: `Lembrete entregue em ${r.jid.split('@')[0]}: "${r.text.slice(0, 40)}".` });
      } catch (error) {
        onLog({ level: 'WARN', text: `Falha ao entregar lembrete: ${String(error?.message || error).slice(0, 90)}` });
      }
    }
  }

  function start(intervalMs = 15000) {
    if (timer) return;
    void load();
    timer = setInterval(() => void tick().catch(() => {}), intervalMs);
    if (timer.unref) timer.unref();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { add, list, cancel, cancelAll, tick, start, stop, load, count: () => items.length };
}
