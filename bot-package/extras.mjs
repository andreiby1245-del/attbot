/**
 * Bmax 2.0 (v2.9.0) — novos comandos utilitários, lembretes persistentes e formatação de tempos.
 * Zero dependências novas: usa apenas módulos nativos do Node, fetch e `qrcode` (já instalado).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import os from 'node:os';
import QRCode from 'qrcode';
import { formatBytes, formatUptime } from './startup.mjs';

export const CHANGELOG_290 = [
  '⏱️ *Tempo de cada figurinha:* o bot informa quanto levou para criar cada figurinha (total e, no modo detalhado, cada etapa) e salva o histórico em `!tempos` e `!ping`.',
  '📐 *512×512 garantido em tudo:* corrigido `width/height` no envio do WhatsApp, cabeçalho `VP8X` + transparência `VP8L`, EXIF e barras transparentes reais no FFmpeg (sem tarja preta).',
  '✂️ *5 enquadramentos:* `contain` (inteira), `cover` (cheia), `fill` (esticada), `rounded` (arredondada) e `circle` (redonda) — use também `!f cheia`, `!f redonda`, `!fc` e `!fr`.',
  '🎨 *Novos comandos de figurinha:* `!fc`, `!fr`, `!ft` (texto com temas), `!qc` (citação), `!meme`, `!roubar` (troca autor e padroniza 512×512) e `!toimg`.',
  '🛠️ *Novos utilitários:* `!tempos`, `!status`, `!clima`, `!moeda`, `!dado`, `!caraoucoroa`, `!escolher`, `!calc`, `!enquete`, `!qr`, `!lembrar`, `!todos` (admins) e `!novidades`.',
  '🚀 *Inicialização inteligente:* diagnóstico de ambiente, limpeza de temporários, backup diário, checagem da sessão (.bak), aquecimento do sharp, restauração de lembretes e aviso opcional ao dono.',
  '🔒 *Atualizações de segurança:* Baileys `7.2.2` (corrige falhas críticas + figurinhas com som nativas), sharp `0.35.6`, protobufjs `7.6.6` e mascaramento das chaves Tavily/Serper no painel.',
];

export function formatMs(ms) {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  if (n >= 1000) return `${(n / 1000).toFixed(2).replace('.', ',')} s`;
  return `${n} ms`;
}

/**
 * Monta a linha de tempo exibida após cada figurinha.
 * mode: 'always' | 'detailed' | 'slow' | 'off'
 */
export function formatStickerTimeNotice({ mode = 'always', command = '!f', totalMs, bytes = 0, width = 512, height = 512, fit = 'contain', stages = null }) {
  if (mode === 'off') return null;
  if (mode === 'slow' && totalMs < 2000) return null;
  const kb = bytes > 0 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : null;
  const base = [`⏱️ *${formatMs(totalMs)}*`, `${width}×${height}`, kb, fit !== 'contain' ? fit : null, command].filter(Boolean).join(' · ');
  if (mode !== 'detailed' || !stages) return `_${base}_`;
  const parts = [];
  if (stages.downloadMs) parts.push(`baixar ${formatMs(stages.downloadMs)}`);
  if (stages.aiMs) parts.push(`IA ${formatMs(stages.aiMs)}`);
  if (stages.audioMs) parts.push(`áudio ${formatMs(stages.audioMs)}`);
  if (stages.encodeMs) parts.push(`converter ${formatMs(stages.encodeMs)}`);
  if (stages.sendMs) parts.push(`enviar ${formatMs(stages.sendMs)}`);
  return parts.length ? `${base}\n_${parts.join(' · ')}_` : `_${base}_`;
}

export function formatTimingsReport(summary, recent = [], prefix = '!') {
  if (!summary.length) {
    return `⏱️ *Tempos de geração de figurinhas*\n\nAinda não gerei nenhuma figurinha registrada.\nMande uma foto com *${prefix}f* para começar a medir!`;
  }
  const lines = ['⏱️ *Tempo de cada figurinha (512×512)*', ''];
  for (const row of summary) {
    lines.push(
      `• *${row.kind}* (${row.count}x) — média *${formatMs(row.avg)}* · mín ${formatMs(row.min)} · p95 ${formatMs(row.p95)} · última ${formatMs(row.last)}`
    );
  }
  if (recent.length) {
    lines.push('', '🕒 *Últimas geradas:*');
    for (const item of recent.slice(0, 6)) {
      const kb = item.bytes ? ` · ${Math.max(1, Math.round(item.bytes / 1024))} KB` : '';
      const dim = `${item.width || 512}×${item.height || 512}`;
      lines.push(`▫️ ${item.kind} — *${formatMs(item.ms)}* (${dim}${kb}${item.fit ? ` · ${item.fit}` : ''})`);
    }
  }
  return lines.join('\n');
}

export function formatStatusReport({ config, version, startedAt, bootReport, timingsSummary, messagesHandled = 0, aiProviders = [] }) {
  const mem = process.memoryUsage();
  const s = config?.settings || {};
  const activeCmds = (config?.commands || []).filter(c => c.enabled).length;
  const totalStickers = timingsSummary.reduce((acc, r) => acc + r.count, 0);
  const avgAll = totalStickers
    ? Math.round(timingsSummary.reduce((acc, r) => acc + r.avg * r.count, 0) / totalStickers)
    : null;
  const env = bootReport?.env;
  return [
    `📊 *Status — ${s.name || 'Bmax 2.0'} v${version}*`,
    `👤 Autoria: *${s.author || 'Andrey'}*`,
    `⏳ Online há: *${formatUptime((Date.now() - startedAt) / 1000)}*`,
    `💬 Mensagens atendidas: *${messagesHandled}*`,
    `📋 Comandos ativos: *${activeCmds}* (prefixo *${s.prefix || '!'}*)`,
    `🖼️ Padrão: *512×512 WebP* · modo *${s.stickerFit || 'contain'}* · tempo *${s.showStickerTime || 'always'}*`,
    `⏱️ Figurinhas medidas: *${totalStickers}*${avgAll !== null ? ` (média ${formatMs(avgAll)})` : ''}`,
    `🧠 IA: ${aiProviders.length ? aiProviders.join(', ') : 'modo local / sem chave'}`,
    `💾 RAM do bot: ${formatBytes(mem.rss)} · livre no PC: ${formatBytes(os.freemem())}`,
    `🧩 Node ${process.versions.node}${env?.baileys?.version ? ` · Baileys ${env.baileys.version}` : ''}${env ? ` · FFmpeg ${env.ffmpeg.ok ? '✅' : '❌'} · yt-dlp ${env.ytdlp.ok ? '✅' : '❌'}` : ''}`,
  ].join('\n');
}

export function formatChangelog(version = '2.9.0', prefix = '!') {
  return `🆕 *Novidades do Bmax 2.0 — v${version}*\n\n${CHANGELOG_290.join('\n\n')}\n\n_Veja tudo em *${prefix}menu*._`;
}

/** Calculadora segura com parser recursivo descendente (sem eval/Function). */
export function safeCalc(expression) {
  const src = String(expression || '').replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!src || src.length > 120) throw new Error('Digite uma conta curta. Ex.: !calc (15 + 5) * 3');
  if (!/^[0-9+\-*/().%^]+$/.test(src)) throw new Error('Use apenas números e operadores + - * / % ^ ( ).');
  let pos = 0;
  const peek = () => src[pos];
  const consume = () => src[pos++];

  function parseExpr() {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }
  function parseTerm() {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const rhs = parsePower();
      if ((op === '/' || op === '%') && rhs === 0) throw new Error('Divisão por zero não dá!');
      val = op === '*' ? val * rhs : op === '/' ? val / rhs : val % rhs;
    }
    return val;
  }
  function parsePower() {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      if (Math.abs(exp) > 100) throw new Error('Expoente muito alto (máx. 100).');
      return base ** exp;
    }
    return base;
  }
  function parseUnary() {
    if (peek() === '+') { consume(); return parseUnary(); }
    if (peek() === '-') { consume(); return -parseUnary(); }
    return parsePrimary();
  }
  function parsePrimary() {
    if (peek() === '(') {
      consume();
      const val = parseExpr();
      if (consume() !== ')') throw new Error('Faltou fechar um parêntese ")".');
      return val;
    }
    const start = pos;
    let dots = 0;
    while (pos < src.length && ((src[pos] >= '0' && src[pos] <= '9') || src[pos] === '.')) {
      if (src[pos] === '.') dots += 1;
      pos += 1;
    }
    if (pos === start || dots > 1) throw new Error('Expressão inválida. Ex.: !calc (12 + 8) / 4');
    return Number(src.slice(start, pos));
  }

  const result = parseExpr();
  if (pos !== src.length || !Number.isFinite(result)) throw new Error('Expressão inválida.');
  return Number.isInteger(result) ? String(result) : result.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
}

export function rollDice(arg = '') {
  const clean = String(arg || '').trim().toLowerCase();
  let count = 1;
  let sides = 6;
  let bonus = 0;
  if (clean) {
    const m = clean.match(/^(\d{0,2})d(\d{1,4})([+-]\d{1,4})?$/);
    if (m) {
      count = Math.max(1, Math.min(20, Number(m[1] || 1)));
      sides = Math.max(2, Math.min(1000, Number(m[2])));
      bonus = m[3] ? Number(m[3]) : 0;
    } else if (/^\d{1,4}$/.test(clean)) {
      sides = Math.max(2, Math.min(1000, Number(clean)));
    } else {
      return '🎲 Use assim: *!dado*, *!dado 20* ou *!dado 2d20+3*.';
    }
  }
  const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
  const total = rolls.reduce((a, b) => a + b, 0) + bonus;
  const label = `${count}d${sides}${bonus ? (bonus > 0 ? `+${bonus}` : bonus) : ''}`;
  return count === 1 && !bonus
    ? `🎲 *${label}:* saiu *${total}*!`
    : `🎲 *${label}:* [${rolls.join(', ')}]${bonus ? ` ${bonus > 0 ? '+' : ''}${bonus}` : ''} = *${total}*`;
}

export function flipCoin() {
  return Math.random() < 0.5 ? '🪙 Deu *CARA*!' : '🪙 Deu *COROA*!';
}

export function pickOption(arg = '') {
  const raw = String(arg || '').trim();
  const sep = raw.includes('|') ? '|' : raw.includes(',') ? ',' : /\s+ou\s+/i;
  const options = raw.split(sep).map(s => s.trim()).filter(Boolean).slice(0, 20);
  if (options.length < 2) return null;
  const chosen = options[Math.floor(Math.random() * options.length)];
  return `🎯 Entre ${options.length} opções, eu escolho: *${chosen}*!`;
}

export function parsePoll(arg = '') {
  const parts = String(arg || '').split('|').map(s => s.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  const name = parts[0].slice(0, 200);
  const values = [...new Set(parts.slice(1).map(v => v.slice(0, 100)))].slice(0, 12);
  if (values.length < 2) return null;
  return { name, values, selectableCount: 1 };
}

export async function generateQrPng(text) {
  const clean = String(text || '').trim().slice(0, 900);
  if (!clean) throw new Error('Informe um texto ou link para gerar o QR Code.');
  return QRCode.toBuffer(clean, {
    type: 'png',
    width: 512,
    margin: 2,
    color: { dark: '#111811', light: '#FFFFFF' },
  });
}

const WMO_CODES = {
  0: '☀️ Céu limpo', 1: '🌤️ Predomínio de sol', 2: '⛅ Parcialmente nublado', 3: '☁️ Nublado',
  45: '🌫️ Neblina', 48: '🌫️ Neblina com geada', 51: '🌦️ Garoa fraca', 53: '🌦️ Garoa', 55: '🌧️ Garoa forte',
  61: '🌧️ Chuva fraca', 63: '🌧️ Chuva moderada', 65: '🌧️ Chuva forte', 71: '❄️ Neve fraca',
  80: '🌦️ Pancadas de chuva', 81: '🌧️ Pancadas moderadas', 82: '⛈️ Pancadas fortes',
  95: '⛈️ Tempestade', 96: '⛈️ Tempestade com granizo', 99: '⛈️ Tempestade severa',
};

export async function fetchWeather(city, fetchImpl = globalThis.fetch) {
  const q = String(city || '').trim().slice(0, 80);
  if (q.length < 2) throw new Error('Informe o nome da cidade. Ex.: !clima São Paulo');
  const geoRes = await fetchImpl(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=pt&format=json`,
    { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Bmax-2.0/2.9' } }
  );
  if (!geoRes.ok) throw new Error('Serviço de clima indisponível agora.');
  const geo = await geoRes.json();
  const place = geo?.results?.[0];
  if (!place) throw new Error(`Não encontrei a cidade "${q}".`);

  const wxRes = await fetchImpl(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`,
    { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Bmax-2.0/2.9' } }
  );
  if (!wxRes.ok) throw new Error('Não consegui obter a previsão agora.');
  const wx = await wxRes.json();
  const c = wx.current || {};
  const d = wx.daily || {};
  const cond = WMO_CODES[c.weather_code] || '🌡️ Tempo estável';
  const loc = [place.name, place.admin1, place.country_code].filter(Boolean).join(', ');
  return [
    `📍 *Clima em ${loc}*`,
    `${cond}`,
    `🌡️ Agora: *${Math.round(c.temperature_2m)}°C* (sensação ${Math.round(c.apparent_temperature)}°C)`,
    `💧 Umidade: ${c.relative_humidity_2m}% · 💨 Vento: ${Math.round(c.wind_speed_10m)} km/h`,
    d.temperature_2m_min?.[0] !== undefined
      ? `📅 Hoje: mín *${Math.round(d.temperature_2m_min[0])}°C* / máx *${Math.round(d.temperature_2m_max[0])}°C* · chuva ${d.precipitation_probability_max?.[0] ?? 0}%`
      : '',
    d.temperature_2m_min?.[1] !== undefined
      ? `🔮 Amanhã: mín ${Math.round(d.temperature_2m_min[1])}°C / máx ${Math.round(d.temperature_2m_max[1])}°C · chuva ${d.precipitation_probability_max?.[1] ?? 0}%`
      : '',
  ].filter(Boolean).join('\n');
}

export async function fetchCurrency(arg = '', fetchImpl = globalThis.fetch) {
  const parts = String(arg || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
  const code = (parts[0] && /^[A-Z]{3,4}$/.test(parts[0]) ? parts[0] : 'USD');
  const amount = parts[1] ? Number(parts[1].replace(',', '.')) : 1;
  const qty = Number.isFinite(amount) && amount > 0 ? amount : 1;
  const pair = code === 'BRL' ? 'USD-BRL' : `${code}-BRL`;
  const res = await fetchImpl(`https://economia.awesomeapi.com.br/json/last/${encodeURIComponent(pair)}`, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'Bmax-2.0/2.9' },
  });
  if (!res.ok) throw new Error(`Não encontrei cotação para ${code}. Tente USD, EUR, GBP, ARS, BTC ou ETH.`);
  const json = await res.json();
  const item = Object.values(json || {})[0];
  if (!item?.bid) throw new Error(`Cotação indisponível para ${code}.`);
  const bid = Number(item.bid);
  const pct = Number(item.pctChange || 0);
  const arrow = pct >= 0 ? '📈' : '📉';
  const fmtBrl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v < 1 ? 4 : 2 });
  const lines = [
    `💱 *${item.name || pair}*`,
    `1 ${item.code} = *${fmtBrl(bid)}* (${arrow} ${pct >= 0 ? '+' : ''}${pct.toFixed(2).replace('.', ',')}%)`,
  ];
  if (qty !== 1) lines.push(`🧮 ${qty} ${item.code} = *${fmtBrl(bid * qty)}*`);
  return lines.join('\n');
}

/** Interpreta "10m", "30s", "2h", "1h30m", "1d". Devolve ms (entre 10s e 7 dias) ou null. */
export function parseReminderDelay(token) {
  const clean = String(token || '').trim().toLowerCase();
  const re = /(\d{1,3})\s*(s|seg|m|min|h|d)/g;
  let total = 0;
  let matched = '';
  let m;
  while ((m = re.exec(clean)) !== null) {
    matched += m[0];
    const n = Number(m[1]);
    const u = m[2];
    if (u === 's' || u === 'seg') total += n * 1000;
    else if (u === 'm' || u === 'min') total += n * 60_000;
    else if (u === 'h') total += n * 3_600_000;
    else if (u === 'd') total += n * 86_400_000;
  }
  if (!total || matched.replace(/\s+/g, '') !== clean.replace(/\s+/g, '')) return null;
  if (total < 10_000 || total > 7 * 86_400_000) return null;
  return total;
}

export function createReminderStore({ dir }) {
  const file = join(dir, 'lembretes.json');
  let items = [];
  const timers = new Map();
  let onFire = null;

  async function save() {
    await mkdir(dir, { recursive: true }).catch(() => {});
    await writeFile(file, JSON.stringify(items.slice(-200), null, 2), 'utf8').catch(() => {});
  }

  function scheduleOne(item) {
    if (timers.has(item.id)) clearTimeout(timers.get(item.id));
    const wait = Math.max(1500, item.dueAt - Date.now());
    if (wait > 2_000_000_000) return;
    const t = setTimeout(async () => {
      timers.delete(item.id);
      if (!onFire) return;
      const overdue = Date.now() - item.dueAt > 90_000;
      items = items.filter(x => x.id !== item.id);
      await save();
      try { await onFire(item, { overdue }); } catch {}
    }, wait);
    if (t.unref) t.unref();
    timers.set(item.id, t);
  }

  return {
    async load() {
      try {
        const raw = JSON.parse(await readFile(file, 'utf8'));
        items = Array.isArray(raw) ? raw.filter(x => x && x.id && x.jid && x.text && Number.isFinite(x.dueAt)) : [];
      } catch {
        items = [];
      }
      return items.length;
    },
    attach(handler) {
      onFire = handler;
      for (const item of items) scheduleOne(item);
      return items.length;
    },
    async add({ jid, authorName, authorJid, text, delayMs }) {
      const item = {
        id: randomUUID().slice(0, 8),
        jid,
        authorName: String(authorName || 'Você').slice(0, 40),
        authorJid: authorJid || null,
        text: String(text || '').trim().slice(0, 300),
        createdAt: Date.now(),
        dueAt: Date.now() + delayMs,
      };
      items.push(item);
      await save();
      if (onFire) scheduleOne(item);
      return item;
    },
    list(jid = null) {
      return (jid ? items.filter(x => x.jid === jid) : [...items]).sort((a, b) => a.dueAt - b.dueAt);
    },
    count() { return items.length; },
    stop() {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    },
  };
}
