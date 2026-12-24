import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import https from 'node:https';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// v3.2.4: orçamento de bytes maior = figurinha com mais qualidade (WhatsApp aceita tranquilamente)
const STICKER_BYTES = 128 * 1024;
const ANIMATED_BYTES = 500 * 1024;
const SOUND_STICKER_BYTES = 850 * 1024;
const MAX_INPUT_PIXELS = 20_000_000;
const MAX_PUBLIC_VIDEO = 15 * 1024 * 1024;
const MAX_TRIM_INPUT = 64 * 1024 * 1024;
// Nível de compressão do WebP animado. Com o nível 6 (anterior) o FFmpeg ficava dezenas de vezes mais
// lento — um clipe de 10 s não terminava em 40 s — para ganhar cerca de 2% de tamanho. O 4 é o padrão da libwebp.
const WEBP_ANIM_LEVEL = '4';

const WA_EXIF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
]);

export function escapeXml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function buildRiffChunk(fourcc, payload) {
  const header = Buffer.alloc(8);
  header.write(fourcc, 0, 4, 'ascii');
  header.writeUInt32LE(payload.length, 4);
  const pad = payload.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  return Buffer.concat([header, payload, pad]);
}

function buildVp8xChunk({ width, height, hasAlpha = false, hasAnim = false, hasExif = true }) {
  const payload = Buffer.alloc(10);
  let flags = 0;
  if (hasExif) flags |= 0x08;
  if (hasAlpha) flags |= 0x10;
  if (hasAnim) flags |= 0x02;
  payload[0] = flags;
  payload.writeUIntLE(Math.max(1, width) - 1, 4, 3);
  payload.writeUIntLE(Math.max(1, height) - 1, 7, 3);
  return buildRiffChunk('VP8X', payload);
}

export async function attachStickerMetadata(webpBuffer, meta = {}) {
  if (
    !Buffer.isBuffer(webpBuffer) ||
    webpBuffer.length < 12 ||
    webpBuffer.toString('ascii', 0, 4) !== 'RIFF' ||
    webpBuffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    throw new Error('Buffer WebP inválido para gravar metadados.');
  }

  const packName = String(meta.packName || 'Bmax 2.0').trim().slice(0, 60) || 'Bmax 2.0';
  const author = String(meta.author || 'Bmax 2.0').trim().slice(0, 60) || 'Bmax 2.0';
  const metadata = {
    'sticker-pack-id': 'bmax-2-0-custom-pack',
    'sticker-pack-name': packName,
    'sticker-pack-publisher': author,
    emojis: Array.isArray(meta.emojis) && meta.emojis.length ? meta.emojis : ['🔊'],
  };
  if (meta.soundSha256) {
    metadata['sound-sha256'] = String(meta.soundSha256);
  }
  // Dimensões no EXIF: o WhatsApp (e clientes como iOS/Web/Business) leem daqui para exibir a figurinha.
  // Sem estes campos alguns clientes aplicam um tamanho próprio e a figurinha aparece esticada ou pequena.
  metadata['sticker-width'] = STICKER_SIZE;
  metadata['sticker-height'] = STICKER_SIZE;
  const jsonBuf = Buffer.from(JSON.stringify(metadata), 'utf8');
  const exifHeader = Buffer.from(WA_EXIF_HEADER);
  exifHeader.writeUInt32LE(jsonBuf.length, 14);
  const exifPayload = Buffer.concat([exifHeader, jsonBuf]);

  const chunks = [];
  let hasVp8x = false;
  let hasAlpha = false;
  let hasAnim = false;
  let offset = 12;

  while (offset + 8 <= webpBuffer.length) {
    const fourcc = webpBuffer.toString('ascii', offset, offset + 4);
    const size = webpBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > webpBuffer.length) break;

    if (fourcc !== 'EXIF') {
      const payload = Buffer.from(webpBuffer.subarray(dataStart, dataEnd));
      if (fourcc === 'VP8X' && payload.length >= 10) {
        payload[0] |= 0x08;
        const targetW = Number(meta.width || 512);
        const targetH = Number(meta.height || 512);
        payload.writeUIntLE(Math.max(1, targetW) - 1, 4, 3);
        payload.writeUIntLE(Math.max(1, targetH) - 1, 7, 3);
        hasVp8x = true;
      } else if (fourcc === 'ALPH') {
        hasAlpha = true;
      } else if (fourcc === 'VP8L' && payload.length >= 5) {
        // Bit de alpha no cabeçalho VP8L (byte 4, bit 4)
        if ((payload[4] & 0x10) !== 0) hasAlpha = true;
      } else if (fourcc === 'ANIM') {
        hasAnim = true;
      }
      chunks.push(buildRiffChunk(fourcc, payload));
    }
    offset = dataEnd + (size % 2);
  }

  const width = Number(meta.width || 512);
  const height = Number(meta.height || 512);
  if (!hasVp8x) {
    chunks.unshift(buildVp8xChunk({ width, height, hasAlpha, hasAnim, hasExif: true }));
  }
  chunks.push(buildRiffChunk('EXIF', exifPayload));

  const body = Buffer.concat(chunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 4, 'ascii');
  riffHeader.writeUInt32LE(4 + body.length, 4);
  riffHeader.write('WEBP', 8, 4, 'ascii');
  return Buffer.concat([riffHeader, body]);
}

async function safeCleanup(dir) {
  if (!dir) return;
  try {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
  } catch {
    // No Windows, arquivos temporários podem ficar travados brevemente pelo antivírus; ignorar o cleanup evita falhar o sticker.
  }
}

function sanitizeControlChars(value) {
  return [...String(value)].map(char => {
    const code = char.codePointAt(0) ?? 0;
    return code < 32 || code === 127 ? ' ' : char;
  }).join('').trim();
}

function wrapLines(value, maxPerLine = 21, maxLines = 2, maxTotalChars = 42) {
  const original = sanitizeControlChars(value);
  const rest = [...original].slice(0, 180).join('').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  while (rest.length && lines.length < maxLines) {
    let word = rest.shift();
    while ([...word].length > maxPerLine && lines.length < maxLines) {
      if (line) { lines.push(line); line = ''; if (lines.length >= maxLines) break; }
      lines.push([...word].slice(0, maxPerLine).join(''));
      word = [...word].slice(maxPerLine).join('');
    }
    if (lines.length >= maxLines) break;
    if (!word) continue;
    if (!line) line = word;
    else if ([...line + ' ' + word].length <= maxPerLine) line += ' ' + word;
    else { lines.push(line); line = word; }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if ([...original].length > maxTotalChars && lines.length) {
    lines[lines.length - 1] = [...lines[lines.length - 1]].slice(0, Math.max(4, maxPerLine - 3)).join('') + '…';
  }
  return lines.slice(0, maxLines);
}

function captionSvg(value) {
  const lines = wrapLines(value, 21, 2, 42);
  if (!lines.length) return null;
  const y = lines.length === 1 ? [432] : [414, 459];
  const text = lines.map((line, i) => `<text x="256" y="${y[i]}" text-anchor="middle" dominant-baseline="middle" font-family="Arial,Helvetica,sans-serif" font-size="30" font-weight="700" fill="#f7fbf2" stroke="#151c12" stroke-width="1.3" paint-order="stroke">${escapeXml(line)}</text>`).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect x="14" y="376" width="484" height="120" rx="32" fill="#111811" fill-opacity=".88" stroke="#c7edaa" stroke-opacity=".62" stroke-width="3"/>${text}</svg>`);
}

function textCardSvg(text, meta = {}) {
  const clean = sanitizeControlChars(text);
  if (!clean) throw new Error('Escreva algum texto na frente do comando (ex: !fst Bom dia galera).');
  const lines = wrapLines(clean, 17, 4, 72);
  const packBadge = escapeXml(String(meta.packName || 'Bmax 2.0').slice(0, 26));
  const lineHeight = 56;
  const startY = 264 - ((lines.length - 1) * lineHeight) / 2;
  const textEls = lines
    .map((line, i) => `<text x="256" y="${Math.round(startY + i * lineHeight)}" text-anchor="middle" dominant-baseline="middle" font-family="Arial,Helvetica,sans-serif" font-size="40" font-weight="800" fill="#f3f8ef">${escapeXml(line)}</text>`)
    .join('');

  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">` +
    `<rect x="18" y="34" width="476" height="444" rx="54" fill="#131914" stroke="#b6ed85" stroke-width="6"/>` +
    `<rect x="126" y="64" width="260" height="36" rx="18" fill="#22311f" stroke="#45653b" stroke-width="2"/>` +
    `<text x="256" y="83" text-anchor="middle" dominant-baseline="middle" font-family="Arial,Helvetica,sans-serif" font-size="18" font-weight="700" fill="#b6ed85">${packBadge}</text>` +
    `${textEls}` +
    `<rect x="176" y="424" width="160" height="6" rx="3" fill="#b6ed85" fill-opacity=".65"/>` +
    `</svg>`
  );
}

async function makeStickerImpl(source, text = '', meta = {}, options = {}) {
  if (!Buffer.isBuffer(source) || source.length < 16 || source.length > 8 * 1024 * 1024) {
    throw new Error('Envie ou responda a uma imagem JPEG, PNG ou WebP com até 5 MB.');
  }
  const overlay = captionSvg(text);
  const baseCanvas = await renderStandardImage512(source, options.fit, overlay);
  // v3.2.4: começa em qualidade bem maior e usa effort 6 (comprime melhor na mesma qualidade)
  const qualities = [86, 80, 74, 68, 60, 52, 44, 36, 28, 20, 14, 10];
  for (const quality of qualities) {
    const raw = await sharp(baseCanvas)
      .webp({ quality, effort: 6, alphaQuality: 90, smartSubsample: true })
      .toBuffer();
    const out = await attachStickerMetadata(raw, { ...meta, width: STICKER_SIZE, height: STICKER_SIZE, emojis: ['🤖'] });
    if (out.length <= STICKER_BYTES) return out;
  }
  throw new Error('A imagem ficou grande demais para uma figurinha do WhatsApp. Tente uma foto mais simples ou retire o texto.');
}

export async function makeTextSticker(text, meta = {}) {
  const svg = textCardSvg(text, meta);
  for (const quality of [80, 62, 46]) {
    const raw = await sharp(svg).resize(512, 512).webp({ quality, effort: 6, alphaQuality: 85 }).toBuffer();
    const out = await attachStickerMetadata(raw, { ...meta, width: 512, height: 512 });
    if (out.length <= STICKER_BYTES) return out;
  }
  throw new Error('Não foi possível gerar a figurinha de texto dentro do limite de 100 KB.');
}

async function makeAnimatedCardFromImageImpl(source, text = '', meta = {}, options = {}) {
  if (!Buffer.isBuffer(source) || source.length < 16 || source.length > 8 * 1024 * 1024) {
    throw new Error('Envie ou responda a uma imagem JPEG, PNG ou WebP com até 5 MB.');
  }
  const overlay = captionSvg(text);
  const pngBuffer = await renderStandardImage512(source, options.fit, overlay);

  const dir = await mkdtemp(join(tmpdir(), 'bmax-animimg-'));
  const inFile = join(dir, 'quadro.png');
  const outFile = join(dir, 'anim.webp');
  try {
    await writeFile(inFile, pngBuffer, { mode: 0o600 });
    await run(ffmpegPath(), [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      '-loop', '1', '-t', '0.4', '-i', inFile,
      '-vf', 'fps=5,scale=512:512,format=yuva420p',
      '-loop', '0', '-c:v', 'libwebp_anim', '-quality', '68', '-compression_level', WEBP_ANIM_LEVEL,
      outFile,
    ], 12_000);
    const raw = await readFile(outFile);
    return await attachStickerMetadata(raw, { ...meta, width: 512, height: 512 });
  } finally {
    await safeCleanup(dir);
  }
}

async function makeAnimatedTextStickerImpl(text, meta = {}) {
  const svg = textCardSvg(text, meta);
  const pngBuffer = await sharp(svg).resize(512, 512).png().toBuffer();
  const dir = await mkdtemp(join(tmpdir(), 'bmax-animtxt-'));
  const inFile = join(dir, 'card.png');
  const outFile = join(dir, 'card.webp');
  try {
    await writeFile(inFile, pngBuffer, { mode: 0o600 });
    await run(ffmpegPath(), [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      '-loop', '1', '-t', '0.4', '-i', inFile,
      '-vf', 'fps=5,scale=512:512,format=yuva420p',
      '-loop', '0', '-c:v', 'libwebp_anim', '-quality', '76', '-compression_level', WEBP_ANIM_LEVEL,
      outFile,
    ], 12_000);
    const raw = await readFile(outFile);
    return await attachStickerMetadata(raw, { ...meta, width: 512, height: 512 });
  } finally {
    await safeCleanup(dir);
  }
}

const VOICE_CARD_PALETTES = [
  { bg: ['#17301a', '#0f1711'], line: '#b6ed85', bars: ['#b6ed85', '#8fdc6a', '#d9f7b8'] },
  { bg: ['#2b1740', '#140d1f'], line: '#d6a4ff', bars: ['#d6a4ff', '#ff9ad5', '#f3dcff'] },
  { bg: ['#10283d', '#0b141d'], line: '#7fd4ff', bars: ['#7fd4ff', '#62f0d2', '#d2f1ff'] },
  { bg: ['#3d2410', '#1d120b'], line: '#ffc27a', bars: ['#ffc27a', '#ff8f6b', '#ffe6c2'] },
  { bg: ['#3a1220', '#1c0b11'], line: '#ff8fa8', bars: ['#ff8fa8', '#ffc46b', '#ffd9e1'] },
];

/**
 * Quadros (PNG) do "cartão de voz": um equalizador colorido e SEM texto, usado
 * no !fst quando não há foto. A cor e o movimento variam conforme a frase.
 */
export async function renderVoiceCardFrames(seedText = '', frames = 8) {
  const seed = createHash('sha1').update(String(seedText)).digest();
  const palette = VOICE_CARD_PALETTES[seed[0] % VOICE_CARD_PALETTES.length];
  const bars = 7;
  const barWidth = 34;
  const gap = 18;
  const startX = Math.round((512 - (bars * barWidth + (bars - 1) * gap)) / 2);
  const out = [];
  for (let f = 0; f < frames; f++) {
    const rects = Array.from({ length: bars }, (_, i) => {
      const wave = Math.sin((f / frames) * Math.PI * 2 + i * 0.9 + seed[1 + i] / 40);
      const centre = 1 - Math.abs(i - (bars - 1) / 2) / bars;
      const height = Math.round(56 + (wave * 0.5 + 0.5) * 190 * (0.55 + centre * 0.45));
      return `<rect x="${startX + i * (barWidth + gap)}" y="${Math.round(256 - height / 2)}" width="${barWidth}" height="${height}" rx="17" fill="${palette.bars[i % palette.bars.length]}"/>`;
    }).join('');
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette.bg[0]}"/><stop offset="1" stop-color="${palette.bg[1]}"/></linearGradient></defs>` +
      `<rect x="26" y="26" width="460" height="460" rx="124" fill="url(#g)" stroke="${palette.line}" stroke-width="8"/>` +
      rects +
      `</svg>`;
    out.push(await sharp(Buffer.from(svg)).resize(512, 512).png().toBuffer());
  }
  return out;
}

async function makeVoiceCardStickerImpl(meta = {}, options = {}) {
  const frames = await renderVoiceCardFrames(options.seed ?? Date.now());
  const dir = await mkdtemp(join(tmpdir(), 'bmax-voz-'));
  const outFile = join(dir, 'voz.webp');
  try {
    for (let i = 0; i < frames.length; i++) {
      await writeFile(join(dir, `q${String(i).padStart(2, '0')}.png`), frames[i], { mode: 0o600 });
    }
    await run(ffmpegPath(), [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      '-framerate', '8', '-i', join(dir, 'q%02d.png'),
      '-vf', 'scale=512:512,format=yuva420p',
      '-loop', '0', '-c:v', 'libwebp_anim', '-quality', '74', '-compression_level', WEBP_ANIM_LEVEL,
      outFile,
    ], 15_000);
    const raw = await readFile(outFile);
    return await attachStickerMetadata(raw, { ...meta, width: 512, height: 512 });
  } finally {
    await safeCleanup(dir);
  }
}
function ffmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const wingetLink = join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe');
    if (existsSync(wingetLink)) return wingetLink;
  }
  return 'ffmpeg';
}

function run(executable, args, timeout = 24_000) {
  return new Promise((resolve, reject) => {
    let stderr = '';
    let child;
    try { child = spawn(executable, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }); }
    catch { reject(new Error('FFmpeg não foi encontrado no PC. No Windows, rode: winget install --id Gyan.FFmpeg.Shared --exact')); return; }
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('A conversão de mídia excedeu o tempo máximo.')); }, timeout);
    child.stderr.on('data', chunk => { if (stderr.length < 5000) stderr += chunk.toString(); });
    child.once('error', error => {
      clearTimeout(timer);
      reject(error.code === 'ENOENT'
        ? new Error('FFmpeg não foi encontrado no PC. No Windows, instale com: winget install --id Gyan.FFmpeg.Shared --exact')
        : new Error('O FFmpeg não conseguiu processar esta mídia.'));
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else if (/unknown encoder|encoder .* not found|error initializing output stream/i.test(stderr)) reject(new Error('Seu FFmpeg não tem suporte a WebP/Opus/MP3. Instale uma versão completa do FFmpeg.'));
      else if (stderr.length > 100) reject(new Error('O FFmpeg não conseguiu processar esta mídia. Confira se o vídeo é MP4 válido.'));
      else reject(new Error('O FFmpeg não conseguiu processar esta mídia.'));
    });
  });
}

function runBuffer(executable, args, timeout = 14_000) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
    catch { reject(new Error('FFmpeg não foi encontrado no PC.')); return; }
    const out = [];
    let stderr = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Tempo excedido no FFmpeg.')); }, timeout);
    child.stdout.on('data', c => out.push(c));
    child.stderr.on('data', c => { if (stderr.length < 3000) stderr += c.toString(); });
    child.once('error', err => { clearTimeout(timer); reject(err); });
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(stderr || 'Erro no FFmpeg'));
    });
  });
}

export function waveformFromPcm(pcm, bars = 64) {
  const samples = Math.floor(pcm.length / 2);
  const levels = new Array(bars).fill(0);
  if (samples === 0) return Uint8Array.from(levels);
  const perBar = Math.max(1, Math.floor(samples / bars));
  for (let bar = 0; bar < bars; bar++) {
    const from = bar * perBar;
    const to = bar === bars - 1 ? samples : Math.min(samples, from + perBar);
    let sum = 0;
    for (let i = from; i < to; i++) {
      sum += Math.abs(pcm.readInt16LE(i * 2));
    }
    levels[bar] = to > from ? sum / (to - from) : 0;
  }
  const peak = Math.max(...levels) || 1;
  return Uint8Array.from(levels.map(v => Math.round((v / peak) * 100)));
}

export async function encodeOggOpusForSoundSticker(mediaBuffer, options = {}) {
  const maxSeconds = Math.max(0.4, Math.min(9.9, Number(options.maxSeconds || 9.9)));
  if (!Buffer.isBuffer(mediaBuffer) || mediaBuffer.length < 16) return null;

  const dir = await mkdtemp(join(tmpdir(), 'bmax-opus-'));
  const ext = options.ext || 'bin';
  const input = join(dir, `entrada.${ext}`);
  const step1 = join(dir, 'pass1.ogg');
  const step2 = join(dir, 'final.ogg');
  try {
    await writeFile(input, mediaBuffer, { mode: 0o600 });
    try {
      await run(ffmpegPath(), [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
        '-i', input,
        '-vn', '-map', '0:a:0',
        '-t', maxSeconds.toFixed(2),
        '-c:a', 'libopus', '-b:a', '64k',
        step1,
      ], 16_000);
    } catch (error) {
      if (/no stream|stream map|matches no streams|does not contain any stream/i.test(String(error?.message))) {
        return null;
      }
      // Alguns builds não trazem erro detalhado quando não há faixa de áudio; devolve null silenciosamente para vídeo mudo.
      if (options.allowMissingAudio) return null;
      throw error;
    }

    // v3.2.4: 32k → 48k para a voz/música da figurinha com som ficar mais nítida
    await run(ffmpegPath(), [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      '-i', step1,
      '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-map_metadata', '-1',
      step2,
    ], 14_000);

    const ogg = await readFile(step2);
    if (ogg.length < 100 || ogg.length > 900 * 1024) return null;

    const pcm = await runBuffer(ffmpegPath(), [
      '-nostdin', '-hide_banner', '-loglevel', 'error',
      '-i', step2, '-vn', '-f', 's16le', '-ac', '1', '-ar', '8000', '-',
    ], 10_000).catch(() => Buffer.alloc(0));

    const seconds = Math.max(1, Math.min(10, Math.round(pcm.length / 2 / 8000) || 1));
    const waveform = waveformFromPcm(pcm);
    const sha256Base64 = createHash('sha256').update(ogg).digest('base64');
    return { ogg, seconds, waveform, sha256Base64 };
  } finally {
    await safeCleanup(dir);
  }
}

export async function makeChimeOgg() {
  const dir = await mkdtemp(join(tmpdir(), 'bmax-chime-'));
  const step1 = join(dir, 'chime.wav');
  try {
    const tones = ['659:0.20', '831:0.20', '988:0.24', '1318:0.35'];
    const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y'];
    tones.forEach(tone => args.push('-f', 'lavfi', '-i', `sine=frequency=${tone.split(':')[0]}:duration=${tone.split(':')[1]}`));
    const fades = tones.map((_, i) => `[${i}:a]volume=0.8,afade=t=out:st=0.12:d=0.08[a${i}]`).join(';');
    const concat = tones.map((_, i) => `[a${i}]`).join('') + 'concat=n=4:v=0:a=1,afade=t=in:st=0:d=0.02,afade=t=out:st=0.72:d=0.25[out]';
    args.push('-filter_complex', fades + ';' + concat, '-map', '[out]', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', step1);
    await run(ffmpegPath(), args, 10_000);
    const wav = await readFile(step1);
    return await encodeOggOpusForSoundSticker(wav, { ext: 'wav', maxSeconds: 1.2 });
  } finally {
    await safeCleanup(dir);
  }
}

export async function makeChime() {
  const dir = await mkdtemp(join(tmpdir(), 'bmax-som-'));
  const output = join(dir, 'som.mp3');
  try {
    const tones = ['659:0.22', '831:0.22', '988:0.27', '1318:0.40'];
    const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y'];
    tones.forEach(tone => args.push('-f', 'lavfi', '-i', `sine=frequency=${tone.split(':')[0]}:duration=${tone.split(':')[1]}`));
    const fades = tones.map((_, i) => `[${i}:a]volume=0.8,afade=t=out:st=0.14:d=0.08[a${i}]`).join(';');
    const concat = tones.map((_, i) => `[a${i}]`).join('') + 'concat=n=4:v=0:a=1,afade=t=in:st=0:d=0.02,afade=t=out:st=0.82:d=0.28[out]';
    args.push('-filter_complex', fades + ';' + concat, '-map', '[out]', '-ar', '44100', '-ac', '1', '-b:a', '64k', '-c:a', 'libmp3lame', output);
    await run(ffmpegPath(), args, 10_000);
    const bytes = await readFile(output);
    if (bytes.length < 500 || bytes.length > 128 * 1024 || !(bytes.subarray(0, 3).toString() === 'ID3' || bytes[0] === 0xff)) {
      throw new Error('Não foi possível gerar o efeito sonoro MP3. Confira a instalação do FFmpeg.');
    }
    return bytes;
  } finally {
    await safeCleanup(dir);
  }
}

/**
 * Prepara o texto para soar natural: expande abreviações, números e insere
 * micro-pausas de respiração em vírgulas e pontos.
 */
export function humanizeTextForSpeech(raw) {
  let text = sanitizeControlChars(raw);
  if (!text) return '';

  const abbr = [
    [/\bvc\b/gi, 'você'], [/\bvcs\b/gi, 'vocês'], [/\bpq\b/gi, 'porque'], [/\btb\b/gi, 'também'],
    [/\btbm\b/gi, 'também'], [/\bq\b/gi, 'que'], [/\bkd\b/gi, 'cadê'], [/\bblz\b/gi, 'beleza'],
    [/\bvlw\b/gi, 'valeu'], [/\bobg\b/gi, 'obrigado'], [/\bflw\b/gi, 'falou'], [/\bmsg\b/gi, 'mensagem'],
    [/\bpls\b/gi, 'por favor'], [/\bpfv\b/gi, 'por favor'], [/\bpfvr\b/gi, 'por favor'],
    [/\btd\b/gi, 'tudo'], [/\bmt\b/gi, 'muito'], [/\bmto\b/gi, 'muito'], [/\bngm\b/gi, 'ninguém'],
    [/\bhrs?\b/gi, 'horas'], [/\bmin\b/gi, 'minutos'], [/\bseg\b/gi, 'segundos'],
    [/\bwpp\b/gi, 'whatsapp'], [/\bzap\b/gi, 'whatsapp'], [/\binsta\b/gi, 'instagram'],
    [/\btt\b/gi, 'tiktok'], [/\byt\b/gi, 'youtube'], [/\bbmax\b/gi, 'Bmax'],
    [/\bia\b/gi, 'I.A.'], [/\bex\b/gi, 'por exemplo'],
  ];
  for (const [re, rep] of abbr) text = text.replace(re, rep);

  // Números com leitura natural
  text = text.replace(/(\d)[.,](\d)/g, '$1 vírgula $2');
  text = text.replace(/\bR\$\s?(\d+)/gi, '$1 reais');
  text = text.replace(/%/g, ' por cento');
  text = text.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g, '$1 de $2 de $3');
  text = text.replace(/\b(\d{1,2}):(\d{2})\b/g, '$1 e $2');

  // Emojis e símbolos não devem ser lidos
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ');
  text = text.replace(/[*_~`#>|\\[\]{}]/g, ' ');

  // Reticências e travessões viram pausa
  text = text.replace(/\s*[—–]\s*/g, ', ');
  text = text.replace(/\.{3,}/g, '. ');

  // Micro-pausas: vírgula dupla simula respiração curta
  text = text.replace(/,\s*/g, ', ');
  text = text.replace(/;\s*/g, '. ');
  text = text.replace(/:\s*/g, ': ');

  // Garante pontuação final para entonação de fim de frase
  if (!/[.!?…]$/.test(text)) text += '.';

  // Evita frases gigantes sem respiro
  const sentences = text.split(/(?<=[.!?])\s+/);
  const rebuilt = [];
  for (const s of sentences) {
    if (s.length <= 130) { rebuilt.push(s); continue; }
    const words = s.split(/\s+/);
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length > 110) { rebuilt.push(line.trim() + ','); line = w; }
      else line += ' ' + w;
    }
    if (line.trim()) rebuilt.push(line.trim());
  }

  return rebuilt.join(' ').replace(/\s+/g, ' ').trim();
}

function splitTtsChunks(text, maxChunk = 140) {
  // Divide preferencialmente em fronteiras de frase para manter a entonação
  const sentences = String(text).split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks = [];
  let current = '';
  const pushCurrent = () => { if (current.trim()) chunks.push(current.trim()); current = ''; };

  for (const sentence of sentences) {
    if (sentence.length > maxChunk) {
      pushCurrent();
      const words = sentence.split(/\s+/);
      for (const word of words) {
        if ((current + ' ' + word).trim().length > maxChunk) pushCurrent();
        current += (current ? ' ' : '') + word;
      }
      pushCurrent();
      continue;
    }
    if ((current + ' ' + sentence).trim().length > maxChunk) pushCurrent();
    current += (current ? ' ' : '') + sentence;
  }
  pushCurrent();
  return chunks.slice(0, 6);
}

async function fetchGoogleTtsChunk(chunk, lang, fetchImpl, slow = false) {
  const speed = slow ? '&ttsspeed=0.9' : '';
  const url =
    'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' +
    encodeURIComponent(lang) + speed + '&q=' + encodeURIComponent(chunk);
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', Accept: 'audio/mpeg,*/*' },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error('Serviço de voz retornou HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 256 || buf.length > 512 * 1024) throw new Error('Áudio de voz inválido ou vazio.');
  return buf;
}

/**
 * Cadeia de humanização de voz: aquece o timbre, ajusta ritmo, comprime e
 * normaliza para soar como gravação de pessoa e não como robô.
 */
export function buildHumanVoiceFilter(preset = 'natural') {
  const presets = {
    natural: {
      pitch: 0.972, tempo: 1.028, warm: 2.6, presence: 2.0, air: -1.6,
      comp: 'threshold=-18dB:ratio=2.5:attack=14:release=190:makeup=2.1', vol: 1.14,
    },
    warm: {
      pitch: 0.955, tempo: 1.045, warm: 3.4, presence: 1.4, air: -2.4,
      comp: 'threshold=-19dB:ratio=2.8:attack=18:release=220:makeup=2.3', vol: 1.16,
    },
    bright: {
      pitch: 0.988, tempo: 1.014, warm: 1.8, presence: 2.6, air: -0.8,
      comp: 'threshold=-17dB:ratio=2.3:attack=11:release=165:makeup=2.0', vol: 1.12,
    },
    calm: {
      pitch: 0.962, tempo: 1.052, warm: 3.0, presence: 1.2, air: -2.8,
      comp: 'threshold=-20dB:ratio=3.0:attack=22:release=260:makeup=2.4', vol: 1.10,
    },
    fun: {
      pitch: 1.075, tempo: 0.985, warm: 1.2, presence: 3.0, air: 0.6,
      comp: 'threshold=-17dB:ratio=2.6:attack=9:release=150:makeup=2.2', vol: 1.16,
    },
  };
  const p = presets[preset] || presets.natural;

  return [
    'aresample=44100',
    `asetrate=44100*${p.pitch}`,
    'aresample=44100',
    `atempo=${p.tempo}`,
    'highpass=f=72',
    'lowpass=f=13500',
    `equalizer=f=190:t=q:w=1.05:g=${p.warm}`,
    `equalizer=f=420:t=q:w=1.3:g=0.9`,
    `equalizer=f=2900:t=q:w=1.35:g=${p.presence}`,
    `equalizer=f=6800:t=q:w=1.2:g=${p.air}`,
    'deesser=i=0.28:m=0.5:f=0.5',
    `acompressor=${p.comp}`,
    'alimiter=limit=0.94:level=disabled',
    'loudnorm=I=-15.5:TP=-1.2:LRA=9',
    `volume=${p.vol}`,
    'afade=t=in:st=0:d=0.055',
  ].join(',');
}

async function humanizeVoiceBuffer(mp3Buffer, preset = 'natural') {
  if (!Buffer.isBuffer(mp3Buffer) || mp3Buffer.length < 256) return mp3Buffer;
  const dir = await mkdtemp(join(tmpdir(), 'bmax-voice-'));
  const inFile = join(dir, 'bruto.mp3');
  const outFile = join(dir, 'humano.mp3');
  try {
    await writeFile(inFile, mp3Buffer, { mode: 0o600 });
    await run(ffmpegPath(), [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      '-i', inFile,
      '-af', buildHumanVoiceFilter(preset),
      '-c:a', 'libmp3lame', '-b:a', '96k', '-ar', '44100', '-ac', '1',
      outFile,
    ], 20_000);
    const out = await readFile(outFile);
    return out.length > 400 ? out : mp3Buffer;
  } catch {
    return mp3Buffer;
  } finally {
    await safeCleanup(dir);
  }
}

/**
 * Concatena trechos com um respiro curto entre frases (soa humano).
 */
async function joinChunksWithBreath(buffers) {
  const parts = buffers.filter(b => Buffer.isBuffer(b) && b.length > 256);
  if (!parts.length) throw new Error('Nenhum áudio de voz foi gerado.');
  if (parts.length === 1) return parts[0];

  const dir = await mkdtemp(join(tmpdir(), 'bmax-join-'));
  try {
    const inputs = [];
    const filters = [];
    for (let i = 0; i < parts.length; i++) {
      const f = join(dir, `p${i}.mp3`);
      await writeFile(f, parts[i], { mode: 0o600 });
      inputs.push('-i', f);
      filters.push(`[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono[a${i}]`);
    }
    const concatInputs = parts.map((_, i) => `[a${i}]`).join('');
    const filter = `${filters.join(';')};${concatInputs}concat=n=${parts.length}:v=0:a=1[out]`;
    const outFile = join(dir, 'junto.mp3');
    await run(ffmpegPath(), [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
      ...inputs,
      '-filter_complex', filter,
      '-map', '[out]', '-c:a', 'libmp3lame', '-b:a', '96k', '-ar', '44100', '-ac', '1',
      outFile,
    ], 20_000);
    const out = await readFile(outFile);
    return out.length > 400 ? out : Buffer.concat(parts);
  } catch {
    return Buffer.concat(parts);
  } finally {
    await safeCleanup(dir);
  }
}

async function windowsSpeechFallback(text) {
  if (process.platform !== 'win32') return null;
  const dir = await mkdtemp(join(tmpdir(), 'bmax-tts-'));
  const wav = join(dir, 'voz.wav');
  const mp3 = join(dir, 'voz.mp3');
  try {
    const safeText = sanitizeControlChars(text).slice(0, 350).replace(/'/g, "''");
    const safeWav = wav.replace(/'/g, "''");
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${safeWav}'); $s.Speak('${safeText}'); $s.Dispose()`;
    await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], 15_000);
    await run(ffmpegPath(), ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', mp3], 10_000);
    const out = await readFile(mp3);
    return out.length > 400 ? out : null;
  } catch {
    return null;
  } finally {
    await safeCleanup(dir);
  }
}

export async function textToSpeechMp3(text, options = {}) {
  const clean = sanitizeControlChars(text);
  if (!clean || clean.length < 2) {
    throw new Error('Escreva ao menos 2 letras após !fst (ex: !fst Bom dia galera).');
  }

  const humanized = humanizeTextForSpeech(clean);
  const spoken = humanized && humanized.length >= 2 ? humanized : clean;
  const lang = options.lang || 'pt-BR';
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const preset = options.voicePreset || options.preset || 'natural';
  const humanize = options.humanize !== false;
  const chunks = splitTtsChunks(spoken);

  try {
    const buffers = [];
    for (const chunk of chunks) {
      buffers.push(await fetchGoogleTtsChunk(chunk, lang, fetchImpl, options.slow === true));
    }
    const joined = await joinChunksWithBreath(buffers);
    return humanize ? await humanizeVoiceBuffer(joined, preset) : joined;
  } catch {
    const localSpeech = await windowsSpeechFallback(spoken);
    if (localSpeech) {
      return humanize ? await humanizeVoiceBuffer(localSpeech, preset) : localSpeech;
    }
    throw new Error('Não consegui gerar a voz para esse texto agora. Verifique a internet do PC e tente novamente.');
  }
}

export const VOICE_PRESETS = [
  { id: 'natural', label: 'Natural', description: 'Equilibrada — ritmo e timbre de conversa real.' },
  { id: 'warm', label: 'Grave e acolhedora', description: 'Mais corpo e calor na voz, ritmo tranquilo.' },
  { id: 'bright', label: 'Clara e animada', description: 'Mais presença e brilho, ritmo levemente rápido.' },
  { id: 'calm', label: 'Calma e suave', description: 'Ritmo pausado, ideal para recados e avisos.' },
  { id: 'fun', label: 'Divertida', description: 'Mais aguda e animada — a voz das figurinhas narradas pela IA.' },
];

/**
 * Entende o trecho pedido depois do comando: "20", "20s", "0:20", "5-12" ou "0:05-0:12".
 * Um número só é o ponto de início. Devolve { start, seconds } ou null quando não é um tempo.
 */
export function parseClipRange(text, maxSeconds = 10) {
  const value = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!value || value.length > 15) return null;
  const toSeconds = part => {
    let match = part.match(/^(\d{1,3}):([0-5]\d)$/);
    if (match) return Number(match[1]) * 60 + Number(match[2]);
    match = part.match(/^(\d{1,4})(?:[.,](\d))?s?$/);
    if (match) return Number(match[1]) + (match[2] ? Number(match[2]) / 10 : 0);
    return null;
  };
  const parts = value.split('-');
  if (parts.length > 2) return null;
  const start = toSeconds(parts[0]);
  if (start === null || start > 3 * 3600) return null;
  let seconds = maxSeconds;
  if (parts.length === 2) {
    const end = toSeconds(parts[1]);
    if (end === null || end <= start) return null;
    seconds = Math.min(maxSeconds, end - start);
  }
  return { start, seconds: Math.max(1, seconds) };
}

/** 75 → "1:15" */
export function formatClock(totalSeconds) {
  const value = Math.max(0, Math.round(Number(totalSeconds) || 0));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

/**
 * Corta um trecho curto (até 10 s) de um vídeo longo ou pesado (até 64 MB) para ele
 * poder virar figurinha. Do início do vídeo o corte é uma cópia direta — instantânea e
 * sem perda. Em outro ponto o trecho é recodificado, para começar exatamente onde foi
 * pedido (a cópia direta só consegue começar no quadro-chave anterior).
 */
export async function trimVideoClip(video, options = {}) {
  const start = Math.max(0, Number(options.start) || 0);
  const seconds = Math.max(1, Math.min(10, Number(options.seconds) || 10));
  if (!Buffer.isBuffer(video) || video.length < 16) throw new Error('Não recebi um vídeo válido para cortar.');
  if (video.length > MAX_TRIM_INPUT) throw new Error('O vídeo ultrapassa 64 MB. Envie um arquivo menor.');
  if (video.toString('ascii', 4, 8) !== 'ftyp') throw new Error('O vídeo recebido não é MP4. Envie ou encaminhe um vídeo .mp4.');

  const dir = await mkdtemp(join(tmpdir(), 'bmax-corte-'));
  const input = join(dir, 'entrada.mp4');
  const output = join(dir, 'corte.mp4');
  const head = [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
    '-ss', start.toFixed(2), '-i', input, '-t', seconds.toFixed(2),
    '-map', '0:v:0', '-map', '0:a:0?',
  ];
  const tail = ['-movflags', '+faststart', '-f', 'mp4', output];
  const scale = "scale='trunc(min(640,iw)/2)*2':-2";
  const copy = ['-c', 'copy'];
  const reencode = [
    ['-vf', scale, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k'],
    // FFmpeg sem libx264: codificador nativo, presente em qualquer instalação.
    ['-vf', scale, '-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'aac', '-b:a', '128k'],
  ];
  const recipes = start === 0 ? [copy, ...reencode] : [...reencode, copy];

  try {
    await writeFile(input, video, { mode: 0o600 });
    let empty = false;
    for (const recipe of recipes) {
      try {
        await run(ffmpegPath(), [...head, ...recipe, ...tail], 60_000);
      } catch (error) {
        if (/não foi encontrado/i.test(String(error?.message))) throw error;
        continue;
      }
      const info = await stat(output).catch(() => null);
      if (!info || info.size < 2048) { empty = true; break; } // o início passou do fim do vídeo
      if (info.size > MAX_PUBLIC_VIDEO) continue; // cópia direta de vídeo muito pesado: recodifica menor
      return await readFile(output);
    }
    if (empty) throw new Error('O início escolhido passa do fim do vídeo. Tente um tempo menor.');
    throw new Error('Não consegui cortar esse vídeo. Confira se é um MP4 válido e tente de novo.');
  } finally {
    await safeCleanup(dir);
  }
}

/** Tamanho padrão de figurinha do WhatsApp: 512×512. */
export const STICKER_SIZE = 512;

/**
 * Enquadramento no quadro 512×512:
 *   'contain' (padrão do WhatsApp) — mídia inteira, centralizada, sobras transparentes; nada é cortado.
 *   'cover'  — preenche o quadro todo, recortando as pontas do lado maior (figurinha "cheia").
 */
export const STICKER_FITS = ['contain', 'cover', 'blur', 'fill'];
export function normalizeFit(value) {
  return STICKER_FITS.includes(value) ? value : 'contain';
}

/** Opções do sharp para encaixar uma foto no quadro exato 512×512, conforme o modo. */
export function stickerResize(fit) {
  const s = STICKER_SIZE;
  const mode = normalizeFit(fit);
  if (mode === 'cover') return { width: s, height: s, fit: 'cover', position: 'attention', withoutEnlargement: false };
  if (mode === 'fill') return { width: s, height: s, fit: 'fill', withoutEnlargement: false };
  return { width: s, height: s, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false };
}

/** Renderiza qualquer foto em PNG RGBA exatamente 512×512 (suporta contain, cover, blur e fill). */
export async function renderStandardImage512(source, fit = 'contain', overlay = null) {
  const s = STICKER_SIZE;
  const mode = normalizeFit(fit);
  let pipeline;
  if (mode === 'blur') {
    const fg = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error', animated: false })
      .rotate()
      .resize({ width: s, height: s, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false })
      .ensureAlpha()
      .png()
      .toBuffer();
    const layers = [{ input: fg, left: 0, top: 0 }];
    if (overlay) layers.push({ input: overlay, left: 0, top: 0 });
    pipeline = sharp(source, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error', animated: false })
      .rotate()
      .resize({ width: s, height: s, fit: 'cover', withoutEnlargement: false })
      .blur(18)
      .modulate({ brightness: 0.72 })
      .ensureAlpha()
      .composite(layers);
  } else {
    pipeline = sharp(source, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error', animated: false })
      .rotate()
      .ensureAlpha()
      .resize(stickerResize(mode));
    if (overlay) pipeline.composite([{ input: overlay, left: 0, top: 0 }]);
  }
  return pipeline.png().toBuffer();
}

/**
 * Filtro FFmpeg que garante 512×512 exato em qualquer proporção.
 * Converte para RGBA ANTES do pad para que as bordas fiquem realmente transparentes
 * (no yuv420p o FFmpeg ignorava o alpha e pintava barras pretas).
 */
export function stickerVideoFilter(fps, fit = 'contain') {
  const s = STICKER_SIZE;
  const mode = normalizeFit(fit);
  if (mode === 'cover') {
    return `fps=${fps},scale=${s}:${s}:force_original_aspect_ratio=increase:flags=lanczos,crop=${s}:${s},setsar=1:1,format=yuva420p`;
  }
  if (mode === 'fill') {
    return `fps=${fps},scale=${s}:${s}:flags=lanczos,setsar=1:1,format=yuva420p`;
  }
  return `fps=${fps},format=rgba,scale=${s}:${s}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${s}:${s}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,setsar=1:1,format=yuva420p`;
}

async function makeAnimatedStickerImpl(video, meta = {}, options = {}) {
  const requestedSeconds = Math.max(1, Math.min(10, Number(options.maxSeconds || 10)));
  const maxBytes = Number(options.maxBytes || ANIMATED_BYTES);
  const fit = normalizeFit(options.fit);
  if (!Buffer.isBuffer(video) || video.length < 16 || video.length > MAX_PUBLIC_VIDEO) {
    throw new Error('Use um vídeo MP4 curto de até 10 segundos (máximo 15 MB).');
  }
  if (video.toString('ascii', 4, 8) !== 'ftyp') {
    throw new Error('O vídeo recebido não é MP4. Envie ou encaminhe um vídeo .mp4 curto.');
  }
  const dir = await mkdtemp(join(tmpdir(), 'bmax-animacao-'));
  const input = join(dir, 'entrada.mp4');
  try {
    await writeFile(input, video, { mode: 0o600 });
    // A figurinha fica SEMPRE em 512×512 (padrão do WhatsApp). Para caber no limite de tamanho,
    // a escada reduz só a taxa de quadros e a qualidade de compressão — nunca a resolução —
    // e, em último caso, encurta a duração (10 s → 8 s → 6 s).
    // v3.2.4: degraus mais altos no topo — clipes curtos saem com mais fps e qualidade
    const presets = [
      [15, 72, Math.min(requestedSeconds, 6)],
      [14, 62, requestedSeconds],
      [12, 52, requestedSeconds],
      [10, 42, requestedSeconds],
      [8, 32, requestedSeconds],
      [7, 24, requestedSeconds],
      [6, 16, requestedSeconds],
      [6, 14, Math.min(requestedSeconds, 8)],
      [5, 12, Math.min(requestedSeconds, 6)],
    ];
    let bestFallback = null;
    let lastSeconds = requestedSeconds;
    // Cada degrau recodifica o vídeo inteiro; para não demorar, o tamanho do primeiro resultado
    // indica quantos degraus pular (o peso cai mais ou menos na proporção de fps × qualidade).
    const weight = ([fps, quality, seconds]) => fps * (quality + 10) * seconds;
    for (let idx = 0; idx < presets.length; idx++) {
      const [fps, quality, seconds] = presets[idx];
      const output = join(dir, `figurinha-${idx}.webp`);
      await run(
        ffmpegPath(),
        ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-ss', '0', '-i', input, '-t', String(seconds), '-an', '-vf', stickerVideoFilter(fps, fit), '-loop', '0', '-c:v', 'libwebp_anim', '-quality', String(quality), '-compression_level', WEBP_ANIM_LEVEL, output],
        30_000
      );
      const info = await stat(output);
      if (info.size > 64) {
        const withExif = await attachStickerMetadata(await readFile(output), { ...meta, width: STICKER_SIZE, height: STICKER_SIZE });
        lastSeconds = seconds;
        if (withExif.length <= maxBytes) return withExif;
        if (withExif.length <= SOUND_STICKER_BYTES && !bestFallback) bestFallback = withExif;
        // Pula para o degrau cujo peso estimado já cabe no limite (com folga de 15%).
        const target = weight(presets[idx]) * (maxBytes / withExif.length) * 0.85;
        let jump = idx + 1;
        while (jump + 1 < presets.length && weight(presets[jump]) > target) jump += 1;
        idx = jump - 1;
      }
    }
    if (options.allowSoundLimit && bestFallback) return bestFallback;
    throw new Error(`Este vídeo ficou acima do limite de 500 KB do WhatsApp mesmo em ${lastSeconds}s. Encaminhe um trecho mais curto ou com menos movimento.`);
  } finally {
    await safeCleanup(dir);
  }
}

/**
 * Um quadro representativo do vídeo (JPEG ~640px), para a IA de visão "ver" a cena.
 * Pega o quadro em ~35% da duração (evita tela preta inicial e fim de transição).
 */
export async function extractVideoFrame(video, options = {}) {
  if (!Buffer.isBuffer(video) || video.length < 16 || video.length > MAX_TRIM_INPUT) return null;
  if (video.toString('ascii', 4, 8) !== 'ftyp') return null;
  const dir = await mkdtemp(join(tmpdir(), 'bmax-quadro-'));
  const input = join(dir, 'entrada.mp4');
  const output = join(dir, 'quadro.jpg');
  try {
    await writeFile(input, video, { mode: 0o600 });
    const seconds = Math.max(0, Math.min(10, Number(options.maxSeconds || 10)));
    const at = (Math.max(0.2, seconds * 0.35)).toFixed(2);
    try {
      await run(ffmpegPath(), ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-ss', at, '-i', input, '-frames:v', '1', '-vf', "scale='min(640,iw)':-2", '-q:v', '4', output], 15_000);
    } catch {
      // Vídeo mais curto que o ponto pedido: tenta o primeiro quadro.
      await run(ffmpegPath(), ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-frames:v', '1', '-vf', "scale='min(640,iw)':-2", '-q:v', '4', output], 15_000);
    }
    const frame = await readFile(output);
    return frame.length > 1000 ? frame : null;
  } catch {
    return null;
  } finally {
    await safeCleanup(dir);
  }
}

export async function extractVideoAudio(video, options = {}) {
  const maxSeconds = Math.max(1, Math.min(10, Number(options.maxSeconds || 10)));
  if (!Buffer.isBuffer(video) || video.length > MAX_PUBLIC_VIDEO || video.toString('ascii', 4, 8) !== 'ftyp') return null;
  const dir = await mkdtemp(join(tmpdir(), 'bmax-audio-'));
  const input = join(dir, 'entrada.mp4');
  const output = join(dir, 'trilha.mp3');
  try {
    await writeFile(input, video, { mode: 0o600 });
    try {
      await run(
        ffmpegPath(),
        ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-map', '0:a:0?', '-t', String(maxSeconds), '-vn', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', output],
        15_000
      );
    } catch (error) {
      if (/no stream|stream map|matches no streams|does not contain any stream/i.test(String(error?.message))) return null;
      throw error;
    }
    const info = await stat(output);
    if (!info.isFile() || info.size < 500 || info.size > 512 * 1024) return null;
    const audio = await readFile(output);
    return audio.subarray(0, 3).toString() === 'ID3' || audio[0] === 0xff ? audio : null;
  } finally {
    await safeCleanup(dir);
  }
}

export function isPublicIPv4(address) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 192 && b === 0 && c === 2) || (a === 192 && b === 88 && c === 99) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113)) return false;
  return true;
}

function safeDownloadUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) throw new Error('Envie um link HTTPS público e direto para um arquivo MP4 de até 15 MB.');
  let url;
  try { url = new URL(input.trim()); } catch { throw new Error('Não reconheci o endereço. Envie um link HTTPS direto terminado em .mp4.'); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !host || /(?:^|\.)(?:localhost|local|internal|test|lan|home|invalid)$/.test(host) || host.endsWith('.localhost')) {
    throw new Error('Por segurança, só aceito links HTTPS públicos, sem login embutido ou portas alternativas.');
  }
  if (isIP(host) === 6) throw new Error('Links IPv6 diretos não são aceitos. Use um domínio HTTPS público.');
  url.hash = '';
  return url;
}

function publicLookup(host) {
  return lookup(host, { family: 4, all: true, verbatim: true }).then(addresses => {
    if (!addresses.length || addresses.some(address => !isPublicIPv4(address.address))) throw new Error('O endereço não aponta para um servidor público seguro.');
    return addresses[0];
  }).catch(error => { if (error.message.includes('público seguro')) throw error; throw new Error('Não consegui validar o domínio para um download seguro.'); });
}

function requestMp4(url, address, redirects) {
  return new Promise((resolve, reject) => {
    const options = {
      protocol: 'https:', hostname: url.hostname, port: 443, method: 'GET', path: url.pathname + url.search, agent: false,
      servername: isIP(url.hostname) ? undefined : url.hostname,
      lookup: (_host, opts, callback) => { if (opts && typeof opts === 'object' && opts.all) callback(null, [address]); else callback(null, address.address, 4); },
      headers: { Accept: 'video/mp4', 'Accept-Encoding': 'identity', 'User-Agent': 'Bmax-2.0-WhatsAppBot/2.0', Connection: 'close' },
    };
    const req = https.request(options, res => {
      const status = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = res.headers.location; res.resume();
        if (!location || redirects >= 3) { reject(new Error('O servidor redirecionou muitas vezes. Use o endereço direto do vídeo.')); return; }
        let next;
        try { next = safeDownloadUrl(new URL(location, url).toString()); } catch (e) { reject(e); return; }
        resolve(publicLookup(next.hostname).then(nextAddress => requestMp4(next, nextAddress, redirects + 1)));
        return;
      }
      if (status !== 200) { res.resume(); reject(new Error(status === 404 ? 'O arquivo MP4 não foi encontrado.' : 'O servidor do vídeo recusou o download (HTTP ' + status + '). Use um link direto acessível.')); return; }
      const mime = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (mime !== 'video/mp4' && mime !== 'application/mp4') { res.resume(); reject(new Error('Este endereço não é um arquivo MP4 direto. Páginas de sites e links HLS (.m3u8) não são baixados.')); return; }
      const length = Number(res.headers['content-length'] || 0);
      if (length > MAX_PUBLIC_VIDEO) { res.resume(); reject(new Error('O vídeo ultrapassa o limite de 15 MB.')); return; }
      const chunks = []; let total = 0;
      res.on('data', chunk => { total += chunk.length; if (total > MAX_PUBLIC_VIDEO) { req.destroy(new Error('O vídeo ultrapassa o limite de 15 MB.')); return; } chunks.push(chunk); });
      res.once('error', reject);
      res.once('end', () => { const video = Buffer.concat(chunks, total); if (video.length < 16 || video.toString('ascii', 4, 8) !== 'ftyp') reject(new Error('O arquivo recebido não passou na validação MP4.')); else resolve({ buffer: video, size: video.length, url: url.hostname }); });
    });
    req.setTimeout(10_000, () => req.destroy(new Error('O servidor do vídeo demorou demais para responder.')));
    req.once('error', error => reject(error.message.includes('15 MB') || error.message.includes('demorou demais') ? error : new Error('Não consegui baixar este vídeo. Confira o link HTTPS público e tente novamente.')));
    req.end();
  });
}

export async function downloadDirectMp4(input) {
  const url = safeDownloadUrl(input);
  if (!/\.mp4$/i.test(url.pathname)) throw new Error('Use um link direto cujo arquivo termine em .mp4. Páginas de plataformas não são links diretos.');
  const address = await publicLookup(url.hostname);
  return requestMp4(url, address, 0);
}

// ───────── Preparação de vídeo para o WhatsApp: MP4 inline em HD, nunca documento ─────────

/** O WhatsApp aceita vídeo inline com folga até ~16 MB; acima disso ele comprime do lado dele. */
export const WA_VIDEO_TARGET_BYTES = 15.5 * 1024 * 1024;
const WA_AUDIO_KBPS = 128;
const WA_HEADROOM = 0.92;

function hasFfmpeg() {
  try {
    const res = spawnSync(ffmpegPath(), ['-version'], { stdio: 'ignore', timeout: 4000, windowsHide: true });
    return res.status === 0;
  } catch {
    return false;
  }
}

function ffprobePath() {
  return ffmpegPath().replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
}

let ffprobeOk = null;
function hasFfprobe() {
  if (ffprobeOk !== null) return ffprobeOk;
  try {
    const res = spawnSync(ffprobePath(), ['-version'], { stdio: 'ignore', timeout: 4000, windowsHide: true });
    ffprobeOk = res.status === 0;
  } catch {
    ffprobeOk = false;
  }
  return ffprobeOk;
}

/** Calcula o plano de bitrate para caber no limite do WhatsApp (função pura, testável). */
export function computeWhatsAppVideoPlan({ duration = null, maxBytes = WA_VIDEO_TARGET_BYTES } = {}) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) {
    return { knownDuration: false, audioKbps: WA_AUDIO_KBPS, videoKbps: null, budgetKbps: null };
  }
  const budgetKbps = Math.floor((maxBytes * 8 * WA_HEADROOM) / dur / 1000);
  return {
    knownDuration: true,
    audioKbps: WA_AUDIO_KBPS,
    budgetKbps,
    videoKbps: Math.max(200, budgetKbps - WA_AUDIO_KBPS),
  };
}

/** Lê a duração real do vídeo com ffprobe (retorna null se indisponível). */
export async function probeVideoDuration(video) {
  if (!Buffer.isBuffer(video) || video.length < 16) return null;
  if (video.toString('ascii', 4, 8) !== 'ftyp') return null;
  if (!hasFfprobe()) return null;
  const dir = await mkdtemp(join(tmpdir(), 'bmax-dur-'));
  try {
    const input = join(dir, 'v.mp4');
    await writeFile(input, video, { mode: 0o600 });
    const out = await runBuffer(
      ffprobePath(),
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', input],
      10_000
    ).catch(() => Buffer.alloc(0));
    const sec = Number(String(out).trim().split(/\s+/)[0]);
    return Number.isFinite(sec) && sec > 0 ? sec : null;
  } catch {
    return null;
  } finally {
    await safeCleanup(dir);
  }
}

/**
 * Prepara o vídeo para envio inline no WhatsApp (sempre MP4 de vídeo, nunca documento).
 * • Se já é MP4 e cabe no limite → devolve como veio (qualidade máxima preservada, sem recodificar).
 * • Se é grande demais e sabemos a duração → recodifica na MAIOR resolução que couber (até 1080p HD).
 * • Sem FFmpeg/duração → devolve o original; o WhatsApp comprime do lado dele (nunca vira documento).
 */
export async function prepareWhatsAppVideo(video, options = {}) {
  const maxBytes = Math.max(1024 * 1024, Number(options.maxBytes || WA_VIDEO_TARGET_BYTES));
  if (!Buffer.isBuffer(video) || video.length < 16) {
    throw new Error('Vídeo inválido para envio no WhatsApp.');
  }
  const isMp4 = video.toString('ascii', 4, 8) === 'ftyp';
  const originalQuality = options.originalQuality || null;

  // Já está no formato ideal (MP4) e cabe: mantém a qualidade original intacta
  if (isMp4 && video.length <= maxBytes && !options.forceTranscode) {
    return {
      buffer: video,
      mimetype: 'video/mp4',
      transcoded: false,
      quality: originalQuality || 'original',
      height: options.height || null,
      fps: options.fps || null,
      size: video.length,
    };
  }

  if (!hasFfmpeg()) {
    return {
      buffer: video,
      mimetype: 'video/mp4',
      transcoded: false,
      quality: originalQuality || 'original',
      height: options.height || null,
      fps: options.fps || null,
      size: video.length,
    };
  }

  const duration = Number(options.duration) > 0 ? Number(options.duration) : (await probeVideoDuration(video).catch(() => null));
  if (!Number.isFinite(duration) || duration <= 0) {
    // Sem duração não dá para garantir o tamanho: envia o original (o WhatsApp comprime).
    return {
      buffer: video,
      mimetype: 'video/mp4',
      transcoded: false,
      quality: originalQuality || 'original',
      height: options.height || null,
      fps: options.fps || null,
      size: video.length,
    };
  }

  const plan = computeWhatsAppVideoPlan({ duration, maxBytes });
  const dir = await mkdtemp(join(tmpdir(), 'bmax-wavideo-'));
  try {
    const input = join(dir, 'entrada.mp4');
    await writeFile(input, video, { mode: 0o600 });

    let best = null;
    for (const height of [1080, 720, 480, 360]) {
      const output = join(dir, `hd-${height}.mp4`);
      const scale = height >= 1080
        ? 'scale=\'trunc(min(1920,iw)/2)*2\':-2:flags=lanczos'
        : `scale='trunc(min(1920,iw)/2)*2':'if(gt(ih,${height}),${height},ih)':flags=lanczos`;
      const args = [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
        '-i', input,
        '-vf', `${scale},format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-level', '4.1',
        '-pix_fmt', 'yuv420p',
        '-b:v', `${plan.videoKbps}k`, '-maxrate', `${Math.floor(plan.videoKbps * 1.2)}k`, '-bufsize', `${plan.videoKbps * 2}k`,
        '-c:a', 'aac', '-b:a', `${plan.audioKbps}k`, '-ar', '44100', '-ac', '2',
        '-movflags', '+faststart',
        output,
      ];
      try {
        await run(ffmpegPath(), args, 180_000);
        const info = await stat(output);
        if (info.size < 1024) continue;
        const out = await readFile(output);
        if (out.length <= maxBytes) {
          const sizeMb = (out.length / (1024 * 1024)).toFixed(1);
          return {
            buffer: out,
            mimetype: 'video/mp4',
            transcoded: true,
            quality: `${height}p HD`,
            height,
            fps: options.fps || null,
            size: out.length,
            sizeLabel: `${sizeMb} MB`,
            originalQuality,
          };
        }
        if (!best || out.length < best.length) best = out;
      } catch (error) {
        if (/não foi encontrado/i.test(String(error?.message || ''))) throw error;
        continue;
      }
    }

    if (best) {
      return {
        buffer: best,
        mimetype: 'video/mp4',
        transcoded: true,
        quality: 'HD',
        height: null,
        fps: options.fps || null,
        size: best.length,
        originalQuality,
      };
    }
    return {
      buffer: video,
      mimetype: 'video/mp4',
      transcoded: false,
      quality: originalQuality || 'original',
      height: options.height || null,
      fps: options.fps || null,
      size: video.length,
    };
  } finally {
    await safeCleanup(dir);
  }
}

// ───────── Tempos de geração (para cada figurinha, !tempos, !ping e painel) ─────────
export function formatStickerTime(ms) {
  const n = Math.max(1, Math.round(Number(ms) || 0));
  return n >= 1000 ? `${(n / 1000).toFixed(2).replace('.', ',')}s` : `${n} ms`;
}

const timings = [];
let timingsFile = null;
let saveTimer = null;

function scheduleTimingsSave() {
  if (!timingsFile || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void writeFile(timingsFile, JSON.stringify(timings.slice(-200), null, 2), 'utf8').catch(() => {});
  }, 1500);
  if (saveTimer.unref) saveTimer.unref();
}

export const stickerTimings = {
  async bindFile(filePath) {
    timingsFile = filePath;
    try {
      const parsed = JSON.parse(await readFile(filePath, 'utf8'));
      if (Array.isArray(parsed)) {
        timings.length = 0;
        for (const row of parsed.slice(-200)) {
          if (row && typeof row.kind === 'string' && Number.isFinite(Number(row.ms))) {
            timings.push({ kind: row.kind, ms: Math.round(Number(row.ms)), kb: Number(row.kb) || null, at: Number(row.at) || Date.now() });
          }
        }
      }
    } catch {}
    return timings.length;
  },
  record(kind, ms, extra = {}) {
    timings.push({ kind, ms: Math.max(1, Math.round(ms)), kb: extra.kb || null, at: Date.now() });
    if (timings.length > 200) timings.splice(0, timings.length - 200);
    scheduleTimingsSave();
  },
  recent(limit = 10) {
    return timings.slice(-Math.max(1, limit)).reverse();
  },
  async pruneOld(maxAgeMs = 7 * 24 * 3600_000) {
    const cutoff = Date.now() - maxAgeMs;
    const before = timings.length;
    for (let i = timings.length - 1; i >= 0; i--) {
      if (timings[i].at < cutoff) timings.splice(i, 1);
    }
    if (timings.length !== before && timingsFile) {
      await writeFile(timingsFile, JSON.stringify(timings.slice(-200), null, 2), 'utf8').catch(() => {});
    }
    return timings.length;
  },
  /** Resumo por tipo: média, mín, máx, p95, último e quantidade (últimas 200 figurinhas). */
  summary() {
    const byKind = new Map();
    for (const entry of timings) {
      if (Date.now() - entry.at > 7 * 24 * 3600_000) continue;
      const list = byKind.get(entry.kind) || [];
      list.push(entry.ms);
      byKind.set(entry.kind, list);
    }
    return [...byKind.entries()].map(([kind, list]) => {
      const sorted = [...list].sort((a, b) => a - b);
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
      return {
        kind,
        count: list.length,
        avg: Math.round(list.reduce((a, b) => a + b, 0) / list.length),
        min: sorted[0],
        max: sorted[sorted.length - 1],
        p95,
        last: list[list.length - 1],
      };
    }).sort((a, b) => b.count - a.count);
  },
};
function timed(kind, fn) {
  return async function (...args) {
    const started = Date.now();
    try { return await fn(...args); } finally { stickerTimings.record(kind, Date.now() - started); }
  };
}
export const makeSticker = timed('!f', makeStickerImpl);
export const makeAnimatedCardFromImage = timed('!fs/!fsa/!fsw', makeAnimatedCardFromImageImpl);
export const makeAnimatedTextSticker = timed('!fst', makeAnimatedTextStickerImpl);
export const makeVoiceCardSticker = timed('!fst', makeVoiceCardStickerImpl);
export const makeAnimatedSticker = timed('!a/!fs', makeAnimatedStickerImpl);
