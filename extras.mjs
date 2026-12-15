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

// ───────────────────────── v3.1.0 — novas funções ─────────────────────────

/** QR Code PNG 512×512 a partir de texto/link (!qr). */
export async function makeQrPng(text) {
  const clean = String(text || '').trim().slice(0, 600);
  if (!clean) throw new Error('Escreva o texto ou link: !qr https://github.com/andreiby1245-del/attbot');
  // Import preguiçoso: o módulo carrega mesmo se o npm install ainda não rodou.
  const QRCode = (await import('qrcode')).default;
  const png = await QRCode.toBuffer(clean, {
    type: 'png',
    width: 512,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0B0F0E', light: '#FFFFFF' },
  });
  return png;
}

/** Tradução gratuita via MyMemory (!traduzir pt|en texto). */
export async function translateText(raw) {
  const input = String(raw || '').trim();
  const pairMatch = input.match(/^([a-z]{2}(?:-[A-Za-z]{2})?)\s*\|\s*([a-z]{2}(?:-[A-Za-z]{2})?)\s+([\s\S]+)$/i);
  let from = 'pt';
  let to = 'en';
  let text = input;
  if (pairMatch) {
    from = pairMatch[1].toLowerCase();
    to = pairMatch[2].toLowerCase();
    text = pairMatch[3];
  } else if (/^en\s+/i.test(input) && !/[àáâãçéêíóôõúü]/i.test(input)) {
    from = 'en';
    to = 'pt';
    text = input.replace(/^en\s+/i, '');
  }
  text = text.trim().slice(0, 480);
  if (!text) throw new Error('Use !traduzir sua frase (pt→en) ou !traduzir en|pt your sentence.');
  const res = await fetch(
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(from)}|${encodeURIComponent(to)}`,
    { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'bmax-bot/3.1' } }
  );
  if (!res.ok) throw new Error('Serviço de tradução indisponível agora.');
  const json = await res.json();
  const translated = String(json?.responseData?.translatedText || '').trim();
  if (!translated || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)) {
    throw new Error('Não consegui traduzir agora (limite diário do serviço gratuito). Tente mais tarde.');
  }
  return `🌐 *Tradução (${from} → ${to}):*\n\n${translated.slice(0, 900)}`;
}

/** Resumo da Wikipédia em português (!wiki). */
export async function wikiSummary(raw) {
  const query = String(raw || '').trim().slice(0, 90);
  if (!query) throw new Error('Use !wiki assunto — ex.: !wiki Buraco negro');
  const searchRes = await fetch(
    `https://pt.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(query)}&limit=1`,
    { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'bmax-bot/3.1 (WhatsApp bot)' } }
  );
  if (!searchRes.ok) throw new Error('Wikipédia indisponível agora.');
  const search = await searchRes.json();
  const page = search?.pages?.[0];
  if (!page) return `Não encontrei "*${query}*" na Wikipédia em português.`;
  const sumRes = await fetch(
    `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.title)}`,
    { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'bmax-bot/3.1 (WhatsApp bot)' } }
  );
  if (!sumRes.ok) throw new Error('Não consegui ler o artigo agora.');
  const sum = await sumRes.json();
  const extract = String(sum?.extract || '').trim();
  if (!extract) return `Não encontrei resumo para "*${page.title}*".`;
  const url = sum?.content_urls?.desktop?.page || `https://pt.wikipedia.org/wiki/${encodeURIComponent(page.title)}`;
  return `📚 *${sum.title || page.title}*\n\n${extract.slice(0, 1100)}\n\n🔗 ${url}`;
}

/** Calculadora segura sem eval (!calc). Shunting-yard com + - * / % ^ ( ) e vírgula decimal. */
export function safeCalc(raw) {
  const expr = String(raw || '').replace(/\s+/g, '').replace(/,/g, '.').replace(/x/gi, '*').slice(0, 120);
  if (!expr) throw new Error('Use !calc expressão — ex.: !calc (12+8)*3/2');
  if (!/^[0-9+\-*/%^().]+$/.test(expr)) throw new Error('Só aceito números e + - * / % ^ ( ).');
  const tokens = expr.match(/(\d+\.?\d*|\.\d+|[+\-*/%^()])/g) || [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 };
  const out = [];
  const ops = [];
  let prevType = 'start';
  for (const t of tokens) {
    if (/^[\d.]/.test(t)) {
      out.push(Number(t));
      prevType = 'num';
    } else if (t === '(') {
      ops.push(t);
      prevType = '(';
    } else if (t === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop());
      if (!ops.length) throw new Error('Parênteses desbalanceados.');
      ops.pop();
      prevType = 'num';
    } else {
      if (t === '-' && (prevType === 'start' || prevType === '(' || prevType === 'op')) out.push(0);
      while (ops.length && ops[ops.length - 1] !== '(' && prec[ops[ops.length - 1]] >= prec[t] && t !== '^') {
        out.push(ops.pop());
      }
      ops.push(t);
      prevType = 'op';
    }
  }
  while (ops.length) {
    const op = ops.pop();
    if (op === '(') throw new Error('Parênteses desbalanceados.');
    out.push(op);
  }
  const stack = [];
  for (const t of out) {
    if (typeof t === 'number') { stack.push(t); continue; }
    const b = stack.pop();
    const a = stack.pop();
    if (a === undefined || b === undefined) throw new Error('Expressão inválida.');
    let r;
    if (t === '+') r = a + b;
    else if (t === '-') r = a - b;
    else if (t === '*') r = a * b;
    else if (t === '/') { if (b === 0) throw new Error('Divisão por zero.'); r = a / b; }
    else if (t === '%') { if (b === 0) throw new Error('Módulo por zero.'); r = a % b; }
    else r = Math.pow(a, b);
    if (!Number.isFinite(r)) throw new Error('Resultado fora do limite numérico.');
    stack.push(r);
  }
  if (stack.length !== 1) throw new Error('Expressão inválida.');
  const value = stack[0];
  const pretty = Number.isInteger(value) ? String(value) : value.toFixed(6).replace(/\.?0+$/, '').replace('.', ',');
  return `🧮 *${expr.replace(/\*/g, '×').replace(/\//g, '÷')}* = *${pretty}*`;
}

/** Encurtador de links gratuito (!encurtar). is.gd com fallback TinyURL. */
export async function shortenUrl(raw) {
  const input = String(raw || '').trim().split(/\s+/)[0];
  let url;
  try { url = new URL(input); } catch { throw new Error('Envie um link válido: !encurtar https://exemplo.com/pagina-longa'); }
  if (!/^https?:$/.test(url.protocol)) throw new Error('Só aceito links http:// ou https://.');
  if (url.hostname.length < 4) throw new Error('Link muito curto para encurtar.');
  try {
    const res = await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(url.toString())}`, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'bmax-bot/3.1' },
    });
    const body = (await res.text()).trim();
    if (res.ok && /^https:\/\/is\.gd\/\w+$/i.test(body)) return `🔗 *Link curto:* ${body}\n_Original: ${url.hostname}_`;
  } catch {}
  const res2 = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(url.toString())}`, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'bmax-bot/3.1' },
  });
  const body2 = (await res2.text()).trim();
  if (!res2.ok || !/^https?:\/\/tinyurl\.com\/\w+$/i.test(body2)) throw new Error('Não consegui encurtar esse link agora.');
  return `🔗 *Link curto:* ${body2}\n_Original: ${url.hostname}_`;
}

/** Manchetes do Google News Brasil (!noticias [tema]). */
export async function fetchNews(raw) {
  const topic = String(raw || '').trim().slice(0, 60);
  const url = topic
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`
    : 'https://news.google.com/rss?hl=pt-BR&gl=BR&ceid=BR:pt-419';
  const res = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': 'bmax-bot/3.1' } });
  if (!res.ok) throw new Error('Feed de notícias indisponível agora.');
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)]
    .slice(0, 6)
    .map(m => ({
      title: m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim(),
      link: m[2].trim(),
    }))
    .filter(i => i.title);
  if (!items.length) return topic ? `Nenhuma manchete encontrada para "*${topic}*".` : 'Nenhuma manchete disponível agora.';
  const head = topic ? `📰 *Notícias sobre "${topic}"*` : '📰 *Manchetes do Brasil agora*';
  return `${head}\n\n${items.map((i, n) => `${n + 1}. ${i.title.slice(0, 140)}\n   ${i.link}`).join('\n\n')}`;
}

const JOKES = [
  'Por que o programmer foi ao oculista? Porque não conseguia dar um *C#* no código. 😎',
  'O Wi-Fi do grupo caiu? Relaxa: eu continuo aqui pelo 4G do dono. 📶',
  'Qual é o cúmulo da figurinha? Ser animada e mesmo assim ninguém reagir. 🎞️',
  'Me pediram uma piada de bot. Eu respondi: *404 humor not found*. 🤖',
  'Por que o café não usa WhatsApp? Porque ele já tem *expresso*. ☕',
  'O gato digitou no teclado e criou 12 figurinhas. Agora é moderador. 🐱',
  'Qual o jogo favorito do servidor? *Ping*-pong. 🏓',
  'Fui atualizar e voltei mais rápido que o boleto vencendo. ⚡',
  'Por que a capivara usa fone? Porque ela é *lo-fi* de natureza. 🎧',
  'Meu dono disse "só mais uma figurinha" há 3 horas. Socorro. 🆘',
  'O que o zero disse pro oito? Belo cinto! 0️⃣',
  'Por que o foguete não usa elevador? Porque ele prefere *decolar*. 🚀',
  'A figurinha pediu férias: disse que estava *colada* demais no grupo. 🩹',
  'Qual é o aplicativo do padeiro? *Pão*-gram. 🍞',
  'Eu não durmo: fico em *stand-by* sonhando com WebP 512×512. 💤',
];

const QUOTES = [
  '“A melhor hora para plantar uma árvore foi há 20 anos. A segunda melhor é agora.” 🌱',
  '“Feito é melhor que perfeito — mas feito com carinho é melhor ainda.” ✨',
  '“Disciplina é escolher entre o que você quer agora e o que você quer mais.” 🎯',
  '“Quem caminha sozinho vai mais rápido; quem caminha junto vai mais longe.” 🤝',
  '“O sucesso é a soma de pequenos esforços repetidos dia após dia.” 🧱',
  '“Não espere o momento perfeito: pegue o momento e torne-o perfeito.” ⚡',
  '“A persistência realiza o impossível.” 🏔️',
  '“Sua única competição é quem você foi ontem.” 🪞',
  '“Grandes jornadas começam com um único passo — e um !menu.” 🚶',
  '“Cair faz parte. Levantar é a arte.” 🥋',
];

export function randomJoke() {
  return `😂 *Piada do Bmax:*\n\n${JOKES[Math.floor(Math.random() * JOKES.length)]}`;
}

export function randomQuote() {
  return `💡 *Frase do dia:*\n\n${QUOTES[Math.floor(Math.random() * QUOTES.length)]}`;
}

/** Inspeciona uma figurinha WebP: dimensões reais, animação, peso e EXIF (!infofig). */
export async function inspectSticker(buffer) {
  const meta = await sharp(buffer, { animated: false }).metadata();
  let exif = null;
  const idx = buffer.indexOf('EXIF');
  if (idx >= 0 && idx + 8 < buffer.length) {
    const jsonStart = buffer.indexOf('{', idx);
    const jsonEnd = buffer.indexOf('}', jsonStart);
    if (jsonStart > 0 && jsonEnd > jsonStart) {
      try { exif = JSON.parse(buffer.subarray(jsonStart, jsonEnd + 1).toString('utf8')); } catch {}
    }
  }
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  const standard = w === 512 && h === 512;
  const lines = [
    '🔎 *Inspeção da figurinha*',
    `• Dimensões reais: *${w}×${h}* ${standard ? '✅ padrão WhatsApp' : '⚠️ fora do padrão 512×512'}`,
    `• Formato: *${meta.format || 'webp'}* · ${meta.pages && meta.pages > 1 ? `animada (${meta.pages} quadros)` : 'estática'}`,
    `• Peso: *${Math.max(1, Math.round(buffer.length / 1024))} KB*`,
    `• Alpha (transparência): *${meta.hasAlpha ? 'sim' : 'não'}*`,
  ];
  if (exif) {
    lines.push(`• Pacote: *${exif['sticker-pack-name'] || '—'}* · Autoria: *${exif['sticker-pack-publisher'] || '—'}*`);
    if (exif['sticker-width']) lines.push(`• EXIF declara: *${exif['sticker-width']}×${exif['sticker-height']}*`);
    if (Array.isArray(exif.emojis) && exif.emojis.length) lines.push(`• Emojis: ${exif.emojis.join(' ')}`);
  } else {
    lines.push('• EXIF: _sem metadados de pacote_');
  }
  return lines.join('\n');
}

/** Clima expandido: atual + previsão dos próximos 3 dias (!clima cidade). */
export async function fetchWeatherForecast(city) {
  const query = String(city || '').trim().replace(/\s+semana$/i, '').slice(0, 80);
  if (!query) return 'Use *!clima cidade* — ex.: *!clima São Paulo*';
  const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=pt&format=json`, { signal: AbortSignal.timeout(7000) });
  if (!geoRes.ok) throw new Error('Serviço de clima indisponível no momento.');
  const place = (await geoRes.json())?.results?.[0];
  if (!place) return `Não encontrei a cidade "*${query}*".`;
  const wxRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=4`,
    { signal: AbortSignal.timeout(8000) }
  );
  if (!wxRes.ok) throw new Error('Não consegui consultar a previsão agora.');
  const wx = await wxRes.json();
  const c = wx?.current || {};
  const codes = { 0: 'Céu limpo ☀️', 1: 'Poucas nuvens 🌤️', 2: 'Parcialmente nublado ⛅', 3: 'Nublado ☁️', 45: 'Neblina 🌫️', 51: 'Garoa 🌦️', 61: 'Chuva leve 🌧️', 63: 'Chuva 🌧️', 65: 'Chuva forte ⛈️', 80: 'Pancadas 🌦️', 95: 'Tempestade ⛈️' };
  const lines = [
    `🌤️ *Clima em ${place.name}${place.admin1 ? ', ' + place.admin1 : ''}*`,
    `• Agora: ${codes[c.weather_code] || 'Variável 🌡️'} · *${c.temperature_2m ?? '-'}°C* (sensação ${c.apparent_temperature ?? '-'}°C)`,
    `• Umidade *${c.relative_humidity_2m ?? '-'}%* · vento *${c.wind_speed_10m ?? '-'} km/h*`,
  ];
  const d = wx?.daily;
  if (d?.time?.length) {
    lines.push('', '📅 *Próximos dias:*');
    for (let i = 1; i < Math.min(4, d.time.length); i++) {
      const day = new Date(`${d.time[i]}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' });
      const rain = d.precipitation_probability_max?.[i];
      lines.push(`• ${day}: ${Math.round(d.temperature_2m_min[i])}°–${Math.round(d.temperature_2m_max[i])}°C${rain != null ? ` · chuva ${rain}%` : ''}`);
    }
  }
  return lines.join('\n');
}

/** Cotação expandida: escolhe moeda ou lista ampliada (!cotacao [usd|eur|btc|eth|ars|todas]). */
export async function fetchQuotesExpanded(raw) {
  const arg = String(raw || '').trim().toLowerCase();
  const map = {
    usd: ['USDBRL', 'Dólar (USD)'],
    dolar: ['USDBRL', 'Dólar (USD)'],
    eur: ['EURBRL', 'Euro (EUR)'],
    euro: ['EURBRL', 'Euro (EUR)'],
    btc: ['BTCBRL', 'Bitcoin (BTC)'],
    bitcoin: ['BTCBRL', 'Bitcoin (BTC)'],
    eth: ['ETHBRL', 'Ethereum (ETH)'],
    ars: ['ARSBRL', 'Peso argentino (ARS)'],
  };
  const pairs = arg && arg !== 'todas' && map[arg]
    ? [map[arg]]
    : [map.usd, map.eur, map.btc, map.eth, map.ars];
  const res = await fetch(`https://economia.awesomeapi.com.br/last/${pairs.map(p => p[0].replace('BRL', '-BRL')).join(',')}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('Serviço de cotação indisponível agora.');
  const data = await res.json();
  const lines = pairs.map(([pair, label]) => {
    const item = data?.[pair];
    if (!item) return null;
    const bid = Number(item.bid);
    const pct = Number(item.pctChange);
    const brl = bid.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: bid < 1 ? 4 : 2 });
    return `• *${label}:* ${brl} (${pct >= 0 ? '+' : ''}${pct.toFixed(2).replace('.', ',')}%)`;
  }).filter(Boolean);
  if (!lines.length) throw new Error('Cotações indisponíveis agora.');
  return `💱 *Cotações agora (BRL)*\n${lines.join('\n')}\n\n_Digite !cotacao usd, eur, btc, eth ou ars para ver só uma._`;
}
