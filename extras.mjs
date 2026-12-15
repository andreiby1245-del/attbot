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
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`,
    { signal: AbortSignal.timeout(7000) }
  );
  if (!wxRes.ok) throw new Error('Não consegui consultar a previsão agora.');
  const wx = await wxRes.json();
  const c = wx?.current || {};
  const codes = { 0: 'Céu limpo ☀️', 1: 'Poucas nuvens 🌤️', 2: 'Parcialmente nublado ⛅', 3: 'Nublado ☁️', 45: 'Neblina 🌫️', 51: 'Garoa leve 🌦️', 61: 'Chuva leve 🌧️', 63: 'Chuva moderada 🌧️', 65: 'Chuva forte ⛈️', 80: 'Pancadas de chuva 🌦️', 95: 'Tempestade ⛈️' };
  const cond = codes[c.weather_code] || 'Condição variável 🌡️';
  return `🌤️ *Clima em ${place.name}${place.admin1 ? ', ' + place.admin1 : ''}*\n` +
    `• ${cond}\n` +
    `• Temperatura: *${c.temperature_2m ?? '-'}°C* (sensação ${c.apparent_temperature ?? '-'}°C)\n` +
    `• Umidade: *${c.relative_humidity_2m ?? '-'}%* · Vento: *${c.wind_speed_10m ?? '-'} km/h*`;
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
