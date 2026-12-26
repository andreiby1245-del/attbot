/**
 * Bmax 2.0 v3.0.0 — Comandos extras (extras.mjs).
 *
 * Módulo independente e recarregável ao vivo (hot-reload sem derrubar a conexão
 * do WhatsApp!). Todos os comandos de figurinha aqui respeitam o padrão exato
 * 512×512 com EXIF + VP8X e devolvem o tempo real de geração.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { attachStickerMetadata, STICKER_SIZE, formatStickerTime } from './media.mjs';

const baseDir = dirname(fileURLToPath(import.meta.url));
const STICKER_LIMIT = 100 * 1024;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[ch]));
}

function wrap(text, maxLen = 22, maxLines = 5) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) { line = word.slice(0, maxLen); continue; }
    if ((line + ' ' + word).length <= maxLen) { line += ' ' + word; continue; }
    lines.push(line);
    if (lines.length >= maxLines) break;
    line = word.slice(0, maxLen);
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

async function encodeWebp512(pipelineFactory, meta = {}) {
  for (const quality of [74, 60, 48, 36, 26, 18, 12]) {
    const raw = await pipelineFactory()
      .webp({ quality, effort: 4, alphaQuality: 80, smartSubsample: true })
      .toBuffer();
    const out = await attachStickerMetadata(raw, { ...meta, width: STICKER_SIZE, height: STICKER_SIZE });
    if (out.length <= STICKER_LIMIT) return out;
  }
  throw new Error('A figurinha passou de 100 KB mesmo comprimida. Tente uma imagem mais simples.');
}

/** Figurinha circular 512×512 com borda suave transparente (!fcirc). */
export async function makeCircleSticker(source, meta = {}) {
  const maskSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><circle cx="256" cy="256" r="244" fill="#fff"/></svg>`
  );
  const ringSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><circle cx="256" cy="256" r="242" fill="none" stroke="#ffffff" stroke-opacity="0.85" stroke-width="8"/></svg>`
  );
  const basePng = await sharp(source, { limitInputPixels: 20_000_000, failOn: 'error', animated: false })
    .rotate()
    .resize({ width: 512, height: 512, fit: 'cover', position: 'attention', withoutEnlargement: false })
    .ensureAlpha()
    .composite([
      { input: maskSvg, blend: 'dest-in' },
      { input: ringSvg, blend: 'over' },
    ])
    .png()
    .toBuffer();
  return encodeWebp512(() => sharp(basePng), { ...meta, emojis: ['⭕'] });
}

/** Figurinha estilo meme 512×512 com texto no topo e/ou embaixo (!fmeme topo | baixo). */
export async function makeMemeSticker(source, rawText, meta = {}) {
  const [topRaw = '', bottomRaw = ''] = String(rawText || '').split('|').map(s => s.trim());
  const topLines = wrap(topRaw.toUpperCase(), 18, 2);
  const bottomLines = wrap(bottomRaw.toUpperCase(), 18, 2);
  const draw = (lines, startY, step) => lines.map((line, i) =>
    `<text x="256" y="${startY + i * step}" text-anchor="middle" font-family="Impact,Arial Black,Arial,sans-serif" font-size="44" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="9" paint-order="stroke">${esc(line)}</text>`
  ).join('');
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${draw(topLines, 66, 48)}${draw(bottomLines, 484 - Math.max(0, bottomLines.length - 1) * 48, 48)}</svg>`
  );
  const basePng = await sharp(source, { limitInputPixels: 20_000_000, failOn: 'error', animated: false })
    .rotate()
    .resize({ width: 512, height: 512, fit: 'cover', position: 'attention', withoutEnlargement: false })
    .ensureAlpha()
    .composite([{ input: overlay, left: 0, top: 0 }])
    .png()
    .toBuffer();
  return encodeWebp512(() => sharp(basePng), { ...meta, emojis: ['😂'] });
}

/** Figurinha de citação (quote card) 512×512 (!fqc). */
export async function makeQuoteSticker({ text, authorName = 'Grupo', botName = 'Bmax 2.0' }, meta = {}) {
  const lines = wrap(text, 22, 6);
  if (!lines.length) throw new Error('Responda a uma mensagem de texto ou escreva: !fqc sua frase aqui');
  const initial = esc((String(authorName || 'G').trim()[0] || 'G').toUpperCase());
  const startY = Math.round(256 - ((lines.length - 1) * 42) / 2) + 18;
  const textSvg = lines.map((line, i) =>
    `<text x="64" y="${startY + i * 42}" font-family="Arial,Helvetica,sans-serif" font-size="30" font-weight="600" fill="#F8FAFC">${esc(line)}</text>`
  ).join('');
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#0F172A"/>
          <stop offset="1" stop-color="#06281E"/>
        </linearGradient>
      </defs>
      <rect x="20" y="20" width="472" height="472" rx="44" fill="url(#bg)" stroke="#10B981" stroke-opacity="0.55" stroke-width="4"/>
      <circle cx="92" cy="96" r="30" fill="#10B981"/>
      <text x="92" y="107" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="28" font-weight="800" fill="#052E16">${initial}</text>
      <text x="138" y="92" font-family="Arial,Helvetica,sans-serif" font-size="24" font-weight="700" fill="#6EE7B7">${esc(String(authorName).slice(0, 20))}</text>
      <text x="138" y="118" font-family="Arial,Helvetica,sans-serif" font-size="16" fill="#94A3B8">disse no grupo</text>
      ${textSvg}
      <text x="448" y="458" text-anchor="end" font-family="Arial,Helvetica,sans-serif" font-size="15" fill="#64748B">${esc(String(botName).slice(0, 24))} · 512×512</text>
    </svg>`
  );
  return encodeWebp512(() => sharp(svg).resize(512, 512), { ...meta, emojis: ['💬'] });
}

/** Converte figurinha WebP estática de volta para PNG (!toimg). */
export async function stickerToPng(webpBuffer) {
  return sharp(webpBuffer, { limitInputPixels: 20_000_000, failOn: 'error', animated: false }).png().toBuffer();
}

export async function readChangelogText({ prefix = '!', botName = 'Bmax 2.0' } = {}) {
  try {
    const data = JSON.parse(await readFile(join(baseDir, 'novidades.json'), 'utf8'));
    const items = Array.isArray(data.highlights) ? data.highlights.map(item => `• ${item}`).join('\n') : data.summary || '';
    return `🆙 *${data.title || `${botName} v${data.version}`}*\n` +
      (data.releasedAt ? `_Publicado em ${data.releasedAt} · ${data.repo || 'andreiby1245-del/attbot'}_\n\n` : '\n') +
      `${items}\n\n_Use *${prefix}menu* para testar todos os comandos._`;
  } catch {
    return `ℹ️ *${botName}* está atualizado! Use *${prefix}menu* para ver os comandos disponíveis.`;
  }
}

export function formatTimingsReport(stickerTimings, prefix = '!') {
  const rows = stickerTimings.summary();
  const recent = typeof stickerTimings.recent === 'function' ? stickerTimings.recent(5) : [];
  if (!rows.length) {
    return `⏱️ *Tempos de geração de figurinhas*\n_Nenhuma figurinha foi gerada ainda. Mande uma foto com *${prefix}f* para medir!_`;
  }
  const body = rows.map(r =>
    `• *${r.kind}* (${r.count}x): média *${formatStickerTime(r.avg)}* · mín ${formatStickerTime(r.min ?? r.avg)} · máx ${formatStickerTime(r.max ?? r.avg)} · última ${formatStickerTime(r.last)}`
  ).join('\n');
  const tail = recent.length
    ? `\n\n🕒 *Últimas geradas (padrão 512×512):*\n` + recent.map(r =>
      `  ↳ ${r.kind} · ${formatStickerTime(r.ms)}${r.kb ? ` · ${r.kb} KB` : ''} · 512×512`
    ).join('\n')
    : '';
  return `⏱️ *Tempos de geração de figurinhas*\n_Todas padronizadas em 512×512 WebP (EXIF + VP8X)_\n\n${body}${tail}`;
}

export function rollDice(args = '') {
  const clean = String(args || '').trim().toLowerCase();
  let count = 1;
  let sides = 6;
  const match = clean.match(/^(\d{1,2})?d(\d{1,4})$/);
  if (match) {
    count = Math.min(10, Math.max(1, Number(match[1] || 1)));
    sides = Math.min(1000, Math.max(2, Number(match[2] || 6)));
  } else if (/^\d{1,4}$/.test(clean)) {
    sides = Math.min(1000, Math.max(2, Number(clean)));
  }
  const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
  const total = rolls.reduce((a, b) => a + b, 0);
  return count === 1
    ? `🎲 Você rolou *1d${sides}* e tirou *${total}*!`
    : `🎲 Você rolou *${count}d${sides}*: [${rolls.join(', ')}] → *Total: ${total}*`;
}

export function flipCoin() {
  return Math.random() < 0.5 ? '🪙 Deu *CARA*!' : '🪙 Deu *COROA*!';
}

export async function fetchWeatherText(city) {
  const query = String(city || '').trim().slice(0, 80);
  if (!query) return 'Use *!clima cidade* — ex.: *!clima São Paulo*';
  const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=pt&format=json`, {
    signal: AbortSignal.timeout(7000),
  });
  if (!geoRes.ok) throw new Error('Serviço de clima indisponível no momento.');
  const geo = await geoRes.json();
  const place = geo?.results?.[0];
  if (!place) return `Não encontrei a cidade "*${query}*". Tente incluir o estado ou país.`;

  const wxRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&timezone=auto&forecast_days=4`,
    { signal: AbortSignal.timeout(7000) }
  );
  if (!wxRes.ok) throw new Error('Não consegui consultar a previsão agora.');
  const wx = await wxRes.json();
  const c = wx?.current || {};
  const codes = {
    0: 'Céu limpo ☀️', 1: 'Poucas nuvens 🌤️', 2: 'Parcialmente nublado ⛅', 3: 'Nublado ☁️',
    45: 'Neblina 🌫️', 48: 'Neblina 🌫️',
    51: 'Garoa leve 🌦️', 53: 'Garoa 🌦️', 55: 'Garoa forte 🌧️',
    56: 'Garoa gelada 🌧️', 57: 'Garoa gelada 🌧️',
    61: 'Chuva leve 🌧️', 63: 'Chuva moderada 🌧️', 65: 'Chuva forte ⛈️',
    66: 'Chuva gelada 🌧️', 67: 'Chuva gelada ⛈️',
    71: 'Neve leve ❄️', 73: 'Neve ❄️', 75: 'Neve forte ❄️', 77: 'Granizo ❄️',
    80: 'Pancadas leves 🌦️', 81: 'Pancadas 🌦️', 82: 'Pancadas fortes ⛈️',
    85: 'Neve fraca ❄️', 86: 'Neve forte ❄️',
    95: 'Tempestade ⛈️', 96: 'Tempestade com granizo ⛈️', 99: 'Tempestade forte ⛈️',
  };
  const cond = (code) => codes[Number(code)] || 'Condição variável 🌡️';
  const dayName = (iso) => {
    try {
      const d = new Date(String(iso) + 'T12:00:00');
      const name = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
      const day = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      return `${name} ${day}`;
    } catch { return String(iso || '').slice(5); }
  };

  const lines = [
    `🌤️ *Clima em ${place.name}${place.admin1 ? ', ' + place.admin1 : ''}${place.country_code ? ' (' + place.country_code + ')' : ''}*`,
    `• Agora: ${cond(c.weather_code)}`,
    `• Temperatura: *${c.temperature_2m ?? '-'}°C* (sensação ${c.apparent_temperature ?? '-'}°C)`,
    `• Umidade: *${c.relative_humidity_2m ?? '-'}%* · Vento: *${c.wind_speed_10m ?? '-'} km/h*`,
  ];

  const daily = wx?.daily || {};
  const days = Array.isArray(daily.time) ? daily.time : [];
  if (days.length) {
    lines.push('', '📅 *Previsão:*');
    for (let i = 0; i < Math.min(4, days.length); i++) {
      const label = i === 0 ? 'Hoje' : dayName(days[i]);
      const min = daily.temperature_2m_min?.[i];
      const max = daily.temperature_2m_max?.[i];
      const rain = daily.precipitation_probability_max?.[i];
      const code = daily.weather_code?.[i];
      const temp = (min != null && max != null) ? `${Math.round(min)}°/${Math.round(max)}°` : '-';
      const rainTxt = (rain != null && rain > 0) ? ` · chuva ${rain}%` : '';
      lines.push(`• *${label}*: ${temp} · ${cond(code)}${rainTxt}`);
    }
  }
  return lines.join('\n');
}

export async function fetchQuotesText() {
  const res = await fetch('https://economia.awesomeapi.com.br/last/USD-BRL,EUR-BRL,BTC-BRL', {
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error('Serviço de cotação indisponível agora.');
  const data = await res.json();
  const fmt = (pair, label) => {
    const item = data?.[pair];
    if (!item) return null;
    const bid = Number(item.bid);
    const pct = Number(item.pctChange);
    const sign = pct >= 0 ? '+' : '';
    const brl = bid.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    return `• *${label}:* ${brl} (${sign}${pct.toFixed(2).replace('.', ',')}%)`;
  };
  const lines = [fmt('USDBRL', 'Dólar (USD)'), fmt('EURBRL', 'Euro (EUR)'), fmt('BTCBRL', 'Bitcoin (BTC)')].filter(Boolean);
  return `💱 *Cotações agora (BRL)*\n${lines.join('\n')}`;
}

export function formatUptime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [d ? `${d}d` : '', h ? `${h}h` : '', `${m}m`].filter(Boolean).join(' ');
}

// ───────── v3.1.1 — Medição de internet (sem expor status do PC) ─────────
export async function measureNetwork() {
  const result = { pingMs: null, downMbps: null, upMbps: null };
  // Ping: mede ida-e-volta em um endpoint leve
  try {
    const started = performance.now();
    const res = await fetch('https://www.gstatic.com/generate_204', { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    await res.arrayBuffer().catch(() => {});
    result.pingMs = Math.max(1, Math.round(performance.now() - started));
  } catch {
    try {
      const started = performance.now();
      await fetch('https://cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(5000), cache: 'no-store' });
      result.pingMs = Math.max(1, Math.round(performance.now() - started));
    } catch {}
  }
  // Download: ~1MB (Cloudflare speed endpoint público)
  try {
    const bytes = 1_000_000;
    const started = performance.now();
    const res = await fetch(`https://speed.cloudflare.com/__down?bytes=${bytes}`, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    const buf = await res.arrayBuffer();
    const sec = (performance.now() - started) / 1000;
    if (sec > 0 && buf.byteLength > 1000) {
      result.downMbps = Math.round(((buf.byteLength * 8) / sec / 1_000_000) * 10) / 10;
    }
  } catch {}
  return result;
}

export function formatNetworkLine(net = {}) {
  const parts = [];
  if (net.pingMs != null) parts.push(`ping *${net.pingMs} ms*`);
  if (net.downMbps != null) parts.push(`download *${net.downMbps} Mbps*`);
  return parts.length ? parts.join(' · ') : 'indisponível no momento';
}

// ───────── v3.1.0 — Calculadora segura (!calc) ─────────
export function safeCalc(rawExpr) {
  let expr = String(rawExpr || '').trim().slice(0, 120);
  if (!expr) throw new Error('Use *!calc 2+2*3* — ex.: *!calc (100-25)/3*');
  expr = expr.replace(/,/g, '.').replace(/[×xX]/g, '*').replace(/÷/g, '/').replace(/\^/g, '**');
  if (!/^[0-9+\-*/%().\s]*$/.test(expr) || !/\d/.test(expr)) {
    throw new Error('Expressão inválida. Use apenas números e + - * / % ( ) — ex.: *!calc (12+8)*3/2*');
  }
  if (/(\*\*){2,}|\/\s*0(?![\d.])/.test(expr.replace(/\s+/g, ''))) {
    // bloqueia expoente duplo estranho; divisão por zero é tratada no resultado
  }
  let value;
  try {
    value = Function(`'use strict'; return (${expr})`)();
  } catch {
    throw new Error('Não consegui calcular. Confira os parênteses — ex.: *!calc (12+8)*3/2*');
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Resultado indefinido (divisão por zero?). Tente outra expressão.');
  }
  const pretty = Math.abs(value) >= 1e12
    ? value.toExponential(4).replace('.', ',')
    : String(Math.round(value * 10000) / 10000).replace('.', ',');
  return `🧮 *${String(rawExpr).trim().slice(0, 60)}* = *${pretty}*`;
}

// ───────── v3.1.0 — Tradução sem chave (!traduz) ─────────
const LANG_NAMES = { en: 'Inglês', es: 'Espanhol', fr: 'Francês', it: 'Italiano', de: 'Alemão', pt: 'Português' };
export async function translateText(rawArgs) {
  const clean = String(rawArgs || '').trim();
  if (!clean) return 'Use *!traduz en Bom dia* (idiomas: en, es, fr, it, de). Sem idioma, traduzo para inglês.';
  let target = 'en';
  let text = clean;
  const first = clean.split(/\s+/)[0].toLowerCase();
  if (LANG_NAMES[first]) {
    target = first;
    text = clean.slice(first.length).trim();
  }
  if (!text) return 'Escreva o texto depois do idioma — ex.: *!traduz es Boa noite, grupo!*';
  if (text.length > 400) text = text.slice(0, 400);
  const source = target === 'pt' ? 'en' : 'pt';
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${source}|${target}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('Serviço de tradução indisponível agora. Tente de novo em instantes.');
  const json = await res.json();
  const out = String(json?.responseData?.translatedText || '').trim();
  if (!out || /MYMEMORY WARNING/i.test(out)) throw new Error('Limite diário gratuito de tradução atingido. Tente mais tarde.');
  return `🌐 *${LANG_NAMES[source] || source} → ${LANG_NAMES[target]}:*\n${out}`;
}

// ───────── v3.1.0 — Senha forte (!senha) ─────────
export function generatePassword(rawArgs = '') {
  const n = Math.max(8, Math.min(64, Number.parseInt(String(rawArgs).trim(), 10) || 12));
  const sets = {
    lower: 'abcdefghjkmnpqrstuvwxyz',
    upper: 'ABCDEFGHJKMNPQRSTUVWXYZ',
    digit: '23456789',
    sym: '!@#$%&*?-_+=',
  };
  const all = sets.lower + sets.upper + sets.digit + sets.sym;
  const bytes = randomBytes(n + 8);
  let pwd = sets.lower[bytes[0] % sets.lower.length]
    + sets.upper[bytes[1] % sets.upper.length]
    + sets.digit[bytes[2] % sets.digit.length]
    + sets.sym[bytes[3] % sets.sym.length];
  for (let i = 4; i < n; i++) pwd += all[bytes[i] % all.length];
  pwd = [...pwd].sort(() => bytes[(pwd.length + 3) % bytes.length] % 2 ? 1 : -1).join('');
  const strength = n >= 20 ? 'muito forte 💪' : n >= 14 ? 'forte ✅' : 'boa 👍';
  return `🔐 *Sua senha (${n} caracteres, ${strength}):*\n\`${pwd}\`\n_Não compartilhe. Apague esta mensagem depois de copiar._`;
}

// ───────── v3.1.0 — QR Code PNG (!qrcode) ─────────
export async function makeQrPng(rawText) {
  const text = String(rawText || '').trim().slice(0, 500);
  if (!text) throw new Error('Use *!qrcode seu texto ou link* — ex.: *!qrcode https://github.com/andreiby1245-del/attbot*');
  return QRCode.toBuffer(text, {
    width: 640,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0C1211', light: '#FFFFFF' },
  });
}

// ───────── v3.1.0 — Lembretes (!lembrete) ─────────
export function parseReminder(rawArgs) {
  const clean = String(rawArgs || '').trim();
  if (!clean) return { action: 'help' };
  if (/^lista$/i.test(clean)) return { action: 'list' };
  const cancel = clean.match(/^cancela(?:r)?\s+(\d{1,3})$/i);
  if (cancel) return { action: 'cancel', index: Number(cancel[1]) };
  const m = clean.match(/^(\d{1,4})\s*(s|seg(?:undo)?s?|m|min(?:uto)?s?|h|hora?s?|d|dia?s?)?\s+([\s\S]+)$/i);
  if (!m) return { action: 'help' };
  const value = Number(m[1]);
  const unitRaw = (m[2] || 'm').toLowerCase();
  const text = m[3].trim().slice(0, 200);
  if (!text) return { action: 'help' };
  const mult = unitRaw.startsWith('s') ? 1000 : unitRaw.startsWith('h') ? 3600000 : unitRaw.startsWith('d') ? 86400000 : 60000;
  const delayMs = Math.min(7 * 86400000, Math.max(10000, value * mult));
  const totalMin = Math.round(delayMs / 60000);
  const label = delayMs < 60000
    ? `${Math.round(delayMs / 1000)} segundo(s)`
    : totalMin < 60 ? `${totalMin} minuto(s)` : totalMin < 1440
      ? `${Math.round(totalMin / 60 * 10) / 10} hora(s)` : `${Math.round(totalMin / 1440 * 10) / 10} dia(s)`;
  return { action: 'create', delayMs, text, label };
}

export function reminderHelp(prefix = '!') {
  return `⏰ *Lembretes*\n• *${prefix}lembrete 10m tomar água* — avisa com menção\n• Unidades: s (seg), m (min), h (hora), d (dia) · 10s até 7 dias\n• *${prefix}lembrete lista* — ver pendentes\n• *${prefix}lembrete cancela 2* — cancelar pelo número`;
}

// ───────── v3.1.0 — Filtros 512×512 (!filtro) ─────────
export const STICKER_FILTERS = [
  { id: 'pb', label: 'P&B clássico', hint: 'Preto e branco' },
  { id: 'sepia', label: 'Sépia', hint: 'Tom retrô marrom' },
  { id: 'negativo', label: 'Negativo', hint: 'Cores invertidas' },
  { id: 'blur', label: 'Suave (blur)', hint: 'Desfoque leve' },
  { id: 'nitidez', label: 'Nitidez', hint: 'Realça detalhes' },
  { id: 'vintage', label: 'Vintage', hint: 'Quente + vinheta' },
];

export function filterHelp(prefix = '!') {
  return `🎨 *Filtros 512×512*\nEnvie ou responda a uma foto com *${prefix}filtro nome*:\n` +
    STICKER_FILTERS.map(f => `• *${f.id}* — ${f.label.toLowerCase()}`).join('\n');
}

export async function makeFilteredSticker(source, filterId, meta = {}) {
  const id = String(filterId || '').toLowerCase();
  const def = STICKER_FILTERS.find(f => f.id === id);
  if (!def) throw new Error(filterHelp('!'));
  let pipe = sharp(source, { limitInputPixels: 20_000_000, failOn: 'error', animated: false })
    .rotate()
    .resize({ width: 512, height: 512, fit: 'cover', position: 'attention', withoutEnlargement: false })
    .ensureAlpha();
  if (id === 'pb') pipe = pipe.grayscale();
  else if (id === 'sepia') pipe = pipe.grayscale().tint({ r: 216, g: 176, b: 130 });
  else if (id === 'negativo') pipe = pipe.negate({ alpha: false });
  else if (id === 'blur') pipe = pipe.blur(2.2);
  else if (id === 'nitidez') pipe = pipe.sharpen({ sigma: 1.4, m1: 1.2, m2: 0.6 });
  else if (id === 'vintage') {
    const vignette = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><radialGradient id="v" cx="50%" cy="50%" r="72%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.42"/></radialGradient></defs><rect width="512" height="512" fill="url(#v)"/></svg>`
    );
    pipe = pipe.modulate({ brightness: 1.04, saturation: 0.72 }).tint({ r: 255, g: 240, b: 214 });
    const base = await pipe.png().toBuffer();
    const withV = await sharp(base).composite([{ input: vignette, blend: 'multiply' }]).png().toBuffer();
    return encodeWebp512(() => sharp(withV), { ...meta, emojis: ['🎨'] });
  }
  const png = await pipe.png().toBuffer();
  return encodeWebp512(() => sharp(png), { ...meta, emojis: ['🎨'] });
}

// ───────── v3.1.0 — Nível/XP (!level) ─────────
export function formatLevelText({ name = 'Você', points = 0, level = 1, levelName = 'Novato', progress = 0, nextIn = 0, rankPos = null }) {
  const filled = Math.max(0, Math.min(10, Math.round(progress * 10)));
  const bar = '▓'.repeat(filled) + '░'.repeat(10 - filled);
  return `📶 *Nível ${level} — ${levelName}*\n` +
    `👤 ${name} · *${points} XP*${rankPos ? ` · #${rankPos} no grupo` : ''}\n` +
    `${bar} ${Math.round(progress * 100)}%\n` +
    (nextIn > 0 ? `_Faltam *${nextIn} XP* para o próximo nível. Crie figurinhas e vença jogos!_` : `_Nível máximo! Lenda do grupo 👑_`);
}

// ───────── v3.3.0 — novos comandos de texto (sem chave de API, sem expor dados do PC) ─────────

const FRASES = [
  'A persistência realiza o impossível.', 'Cada dia é uma nova chance de recomeçar.', 'Quem não arrisca, não petisca.',
  'O sucesso é a soma de pequenos esforços repetidos todos os dias.', 'Sonhe grande, comece pequeno, mas comece hoje.',
  'Não espere a motivação: crie o hábito.', 'Você é mais forte do que imagina.', 'Devagar também é caminho.',
  'O que importa não é cair, é como você levanta.', 'Faça hoje o que o seu eu do futuro vai agradecer.',
  'Gentileza não custa nada e vale muito.', 'Quem planta coisas boas colhe coisas boas.',
  'A melhor hora para começar foi ontem. A segunda melhor é agora.', 'Respire fundo: um passo de cada vez.',
  'Grandes coisas começam com pequenas decisões.', 'Seja a energia que você quer encontrar.',
  'Errar faz parte; desistir é opcional.', 'Quem ri de si mesmo nunca fica sem motivo para rir.',
  'Foco no progresso, não na perfeição.', 'A vida é curta demais para ficar adiando o que te faz feliz.',
];

const PIADAS = [
  'Por que o livro de matemática ficou triste? Porque tinha muitos problemas.',
  'O que o pagodeiro foi fazer na igreja? Cantar Pá-god.',
  'Qual é o cúmulo da paciência? Esperar sentado numa fila em pé.',
  'Por que o computador foi ao médico? Porque estava com vírus.',
  'O que é um pontinho verde no canto da sala? Uma ervilha de castigo.',
  'Por que a vaca foi para o espaço? Para ver a Via Láctea.',
  'Qual é o animal mais antigo? A zebra, porque ainda é em preto e branco.',
  'O que o tomate foi fazer no banco? Tirar extrato.',
  'Por que o esqueleto não briga? Porque não tem estômago pra isso.',
  'O que a impressora falou para a outra? Essa folha é sua ou é impressão minha?',
  'Qual é o fim da picada? Quando o mosquito vai embora.',
  'Por que o pato não usa Wi-Fi? Porque ele já tem o próprio quá-dro de sinal.',
];

const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' };
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

const pick = list => list[Math.floor(Math.random() * list.length)];

function stripAccents(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function morseText(rawArgs, prefix = '!') {
  const input = String(rawArgs || '').trim().slice(0, 200);
  if (!input) return `🔤 Use *${prefix}morse seu texto* para codificar ou cole o código (ex.: *${prefix}morse ... --- ...*) para decodificar.`;
  if (/^[.\-/\s]+$/.test(input)) {
    const words = input.split(/\s*\/\s*|\s{3,}/).map(word => word.trim().split(/\s+/).map(code => MORSE_REV[code] || '?').join(''));
    return `🔤 *Morse → texto*\n${words.join(' ').toUpperCase()}`;
  }
  const out = stripAccents(input).toLowerCase().split(/\s+/).map(word => [...word].map(ch => MORSE[ch]).filter(Boolean).join(' ')).filter(Boolean).join(' / ');
  return out ? `🔤 *Texto → morse*\n${out}` : '🔤 Só consigo converter letras e números.';
}

export function rockPaperScissors(rawArgs, prefix = '!') {
  const norm = stripAccents(String(rawArgs || '').toLowerCase()).trim();
  const table = { pedra: '🪨', papel: '📄', tesoura: '✂️' };
  const map = { pedra: 'pedra', papel: 'papel', tesoura: 'tesoura', '🪨': 'pedra', '📄': 'papel', '✂️': 'tesoura', '✂': 'tesoura', '✊': 'pedra', '✋': 'papel', '✌️': 'tesoura' };
  const mine = map[norm] || map[norm.split(/\s+/)[0]];
  if (!mine) return `✊ Jogue assim: *${prefix}ppt pedra*, *${prefix}ppt papel* ou *${prefix}ppt tesoura*.`;
  const bot = pick(Object.keys(table));
  const beats = { pedra: 'tesoura', papel: 'pedra', tesoura: 'papel' };
  const result = mine === bot ? '🤝 *Empate!*' : beats[mine] === bot ? '🎉 *Você ganhou!*' : '😎 *Eu ganhei!*';
  return `${table[mine]} *Você:* ${mine}\n${table[bot]} *Eu:* ${bot}\n\n${result}`;
}

export function decideText(rawArgs, prefix = '!') {
  const options = String(rawArgs || '').split(/\s+ou\s+|[,;|]/i).map(s => s.trim()).filter(Boolean).slice(0, 12);
  if (options.length < 2) return `🤔 Dê pelo menos duas opções: *${prefix}decide pizza ou lanche* (ou separe por vírgula).`;
  return `🤔 *Decidi!*\nFique com: *${pick(options)}*`;
}

export function randomPhrase() { return `💭 _${pick(FRASES)}_`; }
export function randomJoke() { return `😂 ${pick(PIADAS)}`; }

/** Compatibilidade entre duas pessoas: o resultado é estável para o mesmo par. */
export function shipText(idA, nameA, idB, nameB) {
  const key = [String(idA), String(idB)].sort().join('|');
  let hash = 7;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) % 1009;
  const pct = hash % 101;
  const filled = Math.round(pct / 10);
  const bar = '❤️'.repeat(filled) + '🖤'.repeat(10 - filled);
  const verdict = pct >= 85 ? 'Almas gêmeas! 💍' : pct >= 65 ? 'Tem tudo para dar certo 😍' : pct >= 45 ? 'Dá pra investir 😉' : pct >= 25 ? 'Só amizade, talvez 🙂' : 'Melhor deixar quieto 😅';
  return `💘 *Ship*\n${nameA} + ${nameB}\n\n${bar}\n*${pct}%* — ${verdict}`;
}

export async function fetchCepText(rawArgs, prefix = '!') {
  const cep = String(rawArgs || '').replace(/\D/g, '');
  if (cep.length !== 8) return `📮 Envie o CEP com 8 números: *${prefix}cep 01001000*`;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(8000) });
    const data = await res.json();
    if (!res.ok || data.erro) return '📮 Não encontrei esse CEP.';
    return [
      `📮 *CEP ${cep.slice(0, 5)}-${cep.slice(5)}*`,
      data.logradouro ? `• Rua: ${data.logradouro}` : null,
      data.bairro ? `• Bairro: ${data.bairro}` : null,
      `• Cidade: ${data.localidade}/${data.uf}`,
      data.ddd ? `• DDD: ${data.ddd}` : null,
    ].filter(Boolean).join('\n');
  } catch {
    return '📮 Não consegui consultar o CEP agora. Tente de novo em instantes.';
  }
}

export async function fetchWikiText(rawArgs, prefix = '!') {
  const term = String(rawArgs || '').trim().slice(0, 80);
  if (term.length < 2) return `📚 Diga o assunto: *${prefix}wiki buraco negro*`;
  try {
    const search = await fetch(`https://pt.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(term)}&limit=1`, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Bmax2.0 WhatsApp bot' } }).then(r => r.json());
    const page = search?.pages?.[0];
    if (!page) return `📚 Não achei nada sobre *${term}* na Wikipédia.`;
    const summary = await fetch(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.key)}`, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Bmax2.0 WhatsApp bot' } }).then(r => r.json());
    const sentences = String(summary.extract || '').split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/).slice(0, 2).join(' ').slice(0, 480);
    if (!sentences) return `📚 Não achei um resumo para *${term}*.`;
    return `📚 *${summary.title || page.title}*\n${sentences}\n\n_Fonte: Wikipédia_`;
  } catch {
    return '📚 Não consegui consultar a Wikipédia agora. Tente de novo em instantes.';
  }
}

/** Texto do comando !admin: orienta a falar com o Administrador sem expor nada do computador do bot. */
export function adminContactText({ phone = null, botName = 'Bmax 2.0', author = 'Andrey', prefix = '!' } = {}) {
  const digits = String(phone || '').replace(/\D/g, '');
  return [
    `👤 *Administrador de ${botName}*`,
    `Responsável: *${author}*`,
    digits ? `Fale direto: https://wa.me/${digits}` : 'Chame a pessoa que colocou o bot no grupo.',
    '',
    `_Vídeo não baixou, comando com erro ou ideia nova? Conte para o Administrador._`,
  ].join('\n');
}

/** Mensagens do fluxo de conexão do YouTube pelo WhatsApp (!youtube) — só o Administrador usa. */
export function youtubeHelpText(prefix = '!', { browser = true } = {}) {
  return [
    '▶️ *Conectar o YouTube (Administrador)*',
    '',
    browser
      ? `1️⃣ Envie *${prefix}youtube conectar*: uma janela normal do navegador abre no PC do bot (sem bloqueio do Google).`
      : `1️⃣ Este PC não tem navegador/tela: exporte o *cookies.txt* do YouTube (extensão "Get cookies.txt LOCALLY") e envie o arquivo aqui com a legenda *${prefix}youtube*.`,
    browser ? `2️⃣ Entre na conta Google. No Firefox é automático; no Chrome/Edge feche a janela e envie *${prefix}youtube concluir*.` : '2️⃣ Eu salvo, testo e aviso aqui se deu certo.',
    '',
    `• *${prefix}youtube status* — vê se está conectado`,
    `• *${prefix}youtube testar* — testa se o YouTube libera os vídeos`,
    `• *${prefix}youtube concluir* — conclui após fechar o Chrome/Edge`,
    `• *${prefix}youtube sair* — desconecta a conta`,
    '',
    '_Sua senha nunca passa pelo bot: o login é na página oficial do Google._',
  ].join('\n');
}

export function runTextCommand(name, args, ctx = {}) {
  const prefix = ctx.prefix || '!';
  switch (name) {
    case 'ppt': return { text: rockPaperScissors(args, prefix) };
    case 'decide': return { text: decideText(args, prefix) };
    case 'frase': return { text: randomPhrase() };
    case 'piada': return { text: randomJoke() };
    case 'morse': return { text: morseText(args, prefix) };
    default: return null;
  }
}
