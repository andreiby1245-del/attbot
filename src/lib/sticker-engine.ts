import sharp, { type ResizeOptions, type OverlayOptions } from "sharp";
import { performance } from "node:perf_hooks";
import path from "node:path";

export const STICKER_SIZE = 512;
export const STICKER_MAX_BYTES = 100 * 1024;
export const ANIMATED_MAX_BYTES = 500 * 1024;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_INPUT_PIXELS = 50_000_000;

export type StickerFit = "contain" | "cover" | "fill" | "rounded" | "circle";
export type StickerTimeMode = "always" | "detailed" | "slow" | "off";
export type TextThemeId = "bmax" | "neon" | "claro" | "fogo" | "roxo";

export const STICKER_FITS: StickerFit[] = ["contain", "cover", "fill", "rounded", "circle"];

export const TEXT_THEMES: Record<
  TextThemeId,
  { label: string; bg1: string; bg2: string; border: string; badgeBg: string; badgeText: string; text: string }
> = {
  bmax: { label: "Bmax Lima", bg1: "#162218", bg2: "#0d130e", border: "#b6ed85", badgeBg: "#22311f", badgeText: "#b6ed85", text: "#f3f8ef" },
  neon: { label: "Neon Azul", bg1: "#0b1929", bg2: "#070d16", border: "#38bdf8", badgeBg: "#102a43", badgeText: "#7dd3fc", text: "#f0f9ff" },
  claro: { label: "Claro", bg1: "#ffffff", bg2: "#eef4ec", border: "#16a34a", badgeBg: "#dcfce7", badgeText: "#15803d", text: "#111827" },
  fogo: { label: "Fogo", bg1: "#3b150c", bg2: "#1a0906", border: "#fb923c", badgeBg: "#4c1d11", badgeText: "#fdba74", text: "#fff7ed" },
  roxo: { label: "Roxo", bg1: "#27133d", bg2: "#12081e", border: "#c084fc", badgeBg: "#3b1d5e", badgeText: "#e9d5ff", text: "#faf5ff" },
};

export const SAMPLE_IMAGES = [
  { id: "capivara-16x9", label: "Capivara Café", file: "capivara-16x9.jpg", ratio: "16:9", dims: "1280×720", url: "/samples/capivara-16x9.jpg" },
  { id: "gato-9x16", label: "Gato Surpreso", file: "gato-9x16.jpg", ratio: "9:16", dims: "540×960", url: "/samples/gato-9x16.jpg" },
  { id: "bmax-mini-180", label: "Mascote Mini", file: "bmax-mini-180.png", ratio: "1:1 (peq.)", dims: "180×180", url: "/samples/bmax-mini-180.png" },
  { id: "bmax-mascot", label: "Mascote HD", file: "bmax-mascot.png", ratio: "1:1 (HD)", dims: "1254×1254", url: "/samples/bmax-mascot.png" },
] as const;

export function getSampleFilePath(id: string): { filePath: string; label: string } | null {
  const found = SAMPLE_IMAGES.find((s) => s.id === id);
  if (!found) return null;
  return { filePath: path.join(process.cwd(), "public", "samples", found.file), label: found.label };
}

const WA_EXIF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
]);

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitize(value: string): string {
  return [...String(value || "")]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? " " : ch;
    })
    .join("")
    .trim();
}

function wrapLines(value: string, maxPerLine: number, maxLines: number, maxTotal: number): string[] {
  const original = sanitize(value);
  const words = [...original].slice(0, 200).join("").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  while (words.length && lines.length < maxLines) {
    let word = words.shift()!;
    while ([...word].length > maxPerLine && lines.length < maxLines) {
      if (line) {
        lines.push(line);
        line = "";
        if (lines.length >= maxLines) break;
      }
      lines.push([...word].slice(0, maxPerLine).join(""));
      word = [...word].slice(maxPerLine).join("");
    }
    if (lines.length >= maxLines || !word) continue;
    if (!line) line = word;
    else if ([...`${line} ${word}`].length <= maxPerLine) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if ([...original].length > maxTotal && lines.length) {
    lines[lines.length - 1] = [...lines[lines.length - 1]].slice(0, Math.max(4, maxPerLine - 2)).join("") + "…";
  }
  return lines.slice(0, maxLines);
}

function buildRiffChunk(fourcc: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(fourcc, 0, 4, "ascii");
  header.writeUInt32LE(payload.length, 4);
  const pad = payload.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  return Buffer.concat([header, payload, pad]);
}

function buildVp8xChunk(opts: { width: number; height: number; hasAlpha: boolean; hasAnim: boolean; hasExif: boolean }): Buffer {
  const payload = Buffer.alloc(10);
  let flags = 0;
  if (opts.hasExif) flags |= 0x08;
  if (opts.hasAlpha) flags |= 0x10;
  if (opts.hasAnim) flags |= 0x02;
  payload[0] = flags;
  payload.writeUIntLE(Math.max(1, opts.width) - 1, 4, 3);
  payload.writeUIntLE(Math.max(1, opts.height) - 1, 7, 3);
  return buildRiffChunk("VP8X", payload);
}

export function attachStickerMetadata(
  webpBuffer: Buffer,
  meta: { packName?: string; author?: string; emojis?: string[]; width?: number; height?: number } = {}
): Buffer {
  if (
    webpBuffer.length < 12 ||
    webpBuffer.toString("ascii", 0, 4) !== "RIFF" ||
    webpBuffer.toString("ascii", 8, 12) !== "WEBP"
  ) {
    throw new Error("Buffer WebP inválido.");
  }
  const width = meta.width || STICKER_SIZE;
  const height = meta.height || STICKER_SIZE;
  const metadata = {
    "sticker-pack-id": "bmax-2-0-custom-pack",
    "sticker-pack-name": (meta.packName || "Bmax 2.0").trim().slice(0, 60) || "Bmax 2.0",
    "sticker-pack-publisher": (meta.author || "Andrey").trim().slice(0, 60) || "Andrey",
    emojis: meta.emojis?.length ? meta.emojis : ["🤖"],
    "sticker-width": width,
    "sticker-height": height,
    "is-avatar-sticker": 0,
  };
  const jsonBuf = Buffer.from(JSON.stringify(metadata), "utf8");
  const exifHeader = Buffer.from(WA_EXIF_HEADER);
  exifHeader.writeUInt32LE(jsonBuf.length, 14);
  const exifPayload = Buffer.concat([exifHeader, jsonBuf]);

  const chunks: Buffer[] = [];
  let vp8xIndex = -1;
  let vp8xPayload: Buffer | null = null;
  let hasAlpha = false;
  let hasAnim = false;
  let offset = 12;

  while (offset + 8 <= webpBuffer.length) {
    const fourcc = webpBuffer.toString("ascii", offset, offset + 4);
    const size = webpBuffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > webpBuffer.length) break;
    if (fourcc !== "EXIF") {
      const payload = Buffer.from(webpBuffer.subarray(start, end));
      if (fourcc === "VP8X" && payload.length >= 10) {
        vp8xIndex = chunks.length;
        vp8xPayload = payload;
        if (payload[0] & 0x10) hasAlpha = true;
        if (payload[0] & 0x02) hasAnim = true;
      } else if (fourcc === "ALPH") {
        hasAlpha = true;
      } else if (fourcc === "VP8L" && payload.length >= 5 && payload[0] === 0x2f) {
        if ((payload[4] & 0x10) !== 0) hasAlpha = true;
      } else if (fourcc === "ANIM") {
        hasAnim = true;
      }
      chunks.push(buildRiffChunk(fourcc, payload));
    }
    offset = end + (size % 2);
  }

  if (vp8xPayload && vp8xIndex >= 0) {
    vp8xPayload[0] |= 0x08;
    if (hasAlpha) vp8xPayload[0] |= 0x10;
    if (hasAnim) vp8xPayload[0] |= 0x02;
    vp8xPayload.writeUIntLE(Math.max(1, width) - 1, 4, 3);
    vp8xPayload.writeUIntLE(Math.max(1, height) - 1, 7, 3);
    chunks[vp8xIndex] = buildRiffChunk("VP8X", vp8xPayload);
  } else {
    chunks.unshift(buildVp8xChunk({ width, height, hasAlpha, hasAnim, hasExif: true }));
  }
  chunks.push(buildRiffChunk("EXIF", exifPayload));

  const body = Buffer.concat(chunks);
  const riff = Buffer.alloc(12);
  riff.write("RIFF", 0, 4, "ascii");
  riff.writeUInt32LE(4 + body.length, 4);
  riff.write("WEBP", 8, 4, "ascii");
  return Buffer.concat([riff, body]);
}

export interface StickerInspection {
  valid: boolean;
  width: number;
  height: number;
  hasVp8x: boolean;
  hasExif: boolean;
  hasAlpha: boolean;
  isAnimated: boolean;
  exifWidth: number | null;
  exifHeight: number | null;
  packName: string | null;
  author: string | null;
  bytes: number;
  withinLimit: boolean;
  isStandard512: boolean;
}

export function inspectStickerWebp(buffer: Buffer): StickerInspection {
  if (buffer.length < 12 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WEBP") {
    return {
      valid: false, width: 0, height: 0, hasVp8x: false, hasExif: false, hasAlpha: false,
      isAnimated: false, exifWidth: null, exifHeight: null, packName: null, author: null,
      bytes: buffer.length, withinLimit: false, isStandard512: false,
    };
  }
  let hasVp8x = false;
  let hasExif = false;
  let hasAlpha = false;
  let isAnimated = false;
  let width = 0;
  let height = 0;
  let exifWidth: number | null = null;
  let exifHeight: number | null = null;
  let packName: string | null = null;
  let author: string | null = null;
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > buffer.length) break;
    if (fourcc === "VP8X" && size >= 10) {
      hasVp8x = true;
      const flags = buffer[start];
      if (flags & 0x10) hasAlpha = true;
      if (flags & 0x02) isAnimated = true;
      width = buffer.readUIntLE(start + 4, 3) + 1;
      height = buffer.readUIntLE(start + 7, 3) + 1;
    } else if (fourcc === "ALPH") {
      hasAlpha = true;
    } else if (fourcc === "ANIM") {
      isAnimated = true;
    } else if (fourcc === "EXIF" && size > 22) {
      hasExif = true;
      try {
        const jsonStart = buffer.indexOf(0x7b, start);
        if (jsonStart >= start && jsonStart < end) {
          const parsed = JSON.parse(buffer.subarray(jsonStart, end).toString("utf8"));
          exifWidth = Number(parsed["sticker-width"] || 0) || null;
          exifHeight = Number(parsed["sticker-height"] || 0) || null;
          packName = parsed["sticker-pack-name"] || null;
          author = parsed["sticker-pack-publisher"] || null;
        }
      } catch {
        // ignore malformed EXIF
      }
    }
    offset = end + (size % 2);
  }
  const limit = isAnimated ? ANIMATED_MAX_BYTES : STICKER_MAX_BYTES;
  const isStandard512 = hasVp8x && width === 512 && height === 512 && exifWidth === 512 && exifHeight === 512;
  return {
    valid: true, width, height, hasVp8x, hasExif, hasAlpha, isAnimated,
    exifWidth, exifHeight, packName, author, bytes: buffer.length,
    withinLimit: buffer.length <= limit, isStandard512,
  };
}

export function normalizeFit(value?: string | null): StickerFit {
  return STICKER_FITS.includes(value as StickerFit) ? (value as StickerFit) : "contain";
}

function shapeMaskSvg(fit: StickerFit, margin: number): Buffer | null {
  const inner = STICKER_SIZE - margin * 2;
  if (fit === "circle") {
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><circle cx="256" cy="256" r="${Math.floor(inner / 2)}" fill="#fff"/></svg>`);
  }
  if (fit === "rounded") {
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect x="${margin}" y="${margin}" width="${inner}" height="${inner}" rx="68" ry="68" fill="#fff"/></svg>`);
  }
  return null;
}

function captionSvg(text: string): Buffer | null {
  const lines = wrapLines(text, 21, 2, 42);
  if (!lines.length) return null;
  const y = lines.length === 1 ? [432] : [414, 459];
  const els = lines
    .map((l, i) => `<text x="256" y="${y[i]}" text-anchor="middle" dominant-baseline="middle" font-family="DejaVu Sans,Arial,Helvetica,sans-serif" font-size="29" font-weight="700" fill="#f7fbf2">${escapeXml(l)}</text>`)
    .join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect x="16" y="376" width="480" height="118" rx="30" fill="#111811" fill-opacity=".88" stroke="#b6ed85" stroke-opacity=".7" stroke-width="3"/>${els}</svg>`);
}

function memeSvg(top: string, bottom: string): Buffer | null {
  const topLines = wrapLines(top.toUpperCase(), 15, 2, 32);
  const botLines = wrapLines(bottom.toUpperCase(), 15, 2, 32);
  if (!topLines.length && !botLines.length) return null;
  const draw = (lines: string[], startY: number) =>
    lines
      .map((l, i) => {
        const fs = l.length > 13 ? 34 : 38;
        return `<text x="256" y="${startY + i * 44}" text-anchor="middle" dominant-baseline="middle" font-family="Impact,DejaVu Sans,Arial Black,Arial,sans-serif" font-size="${fs}" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="7" paint-order="stroke" stroke-linejoin="round">${escapeXml(l)}</text>`;
      })
      .join("");
  const botStart = botLines.length === 2 ? 420 : 458;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${draw(topLines, 54)}${draw(botLines, botStart)}</svg>`);
}

const r1 = (n: number) => Math.max(0.1, Math.round(n * 10) / 10);

export interface ProcessedStickerResult {
  buffer: Buffer;
  dataUrl: string;
  inputWidth: number;
  inputHeight: number;
  inputBytes: number;
  inputFormat: string;
  fitMode: StickerFit;
  safeMargin: boolean;
  qualityUsed: number;
  inspection: StickerInspection;
  timings: {
    decodeMs: number;
    resizeMs: number;
    overlayMs: number;
    encodeMs: number;
    exifMs: number;
    totalMs: number;
  };
}

async function encodeCanvasWithTiming(
  canvas: Buffer,
  packName: string,
  author: string,
  emojis: string[],
  startQuality = 78
): Promise<{ out: Buffer; qualityUsed: number; encodeMs: number; exifMs: number }> {
  const ladder = [startQuality, 78, 66, 54, 42, 32, 24, 16]
    .filter((q, i, arr) => q <= startQuality && arr.indexOf(q) === i)
    .sort((a, b) => b - a);

  let encodeTotal = 0;
  let exifTotal = 0;
  for (const quality of ladder) {
    const tEnc = performance.now();
    const raw = await sharp(canvas)
      .webp({ quality, effort: 4, alphaQuality: quality < 30 ? 60 : 80, smartSubsample: true })
      .toBuffer();
    encodeTotal += performance.now() - tEnc;

    const tEx = performance.now();
    const out = attachStickerMetadata(raw, { packName, author, emojis, width: 512, height: 512 });
    exifTotal += performance.now() - tEx;

    if (out.length <= STICKER_MAX_BYTES) {
      return { out, qualityUsed: quality, encodeMs: r1(encodeTotal), exifMs: r1(exifTotal) };
    }
  }
  throw new Error("A imagem ficou acima de 100 KB mesmo após compressão. Tente uma foto mais simples.");
}

export async function processImageSticker(
  source: Buffer,
  opts: {
    fit?: StickerFit;
    safeMargin?: boolean;
    caption?: string;
    memeTop?: string;
    memeBottom?: string;
    packName?: string;
    author?: string;
    maxQuality?: number;
  } = {}
): Promise<ProcessedStickerResult> {
  if (!Buffer.isBuffer(source) || source.length < 16 || source.length > MAX_IMAGE_BYTES) {
    throw new Error("Envie uma imagem JPEG, PNG ou WebP válida com até 8 MB.");
  }
  const tStart = performance.now();
  const fit = normalizeFit(opts.fit);
  const safeMargin = Boolean(opts.safeMargin);
  const margin = safeMargin ? 16 : 0;
  const inner = STICKER_SIZE - margin * 2;

  const tDec = performance.now();
  const meta = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).metadata();
  if (!meta.width || !meta.height) throw new Error("Formato de imagem não reconhecido.");
  const decodeMs = r1(performance.now() - tDec);

  const tRes = performance.now();
  const resizeOpt: ResizeOptions =
    fit === "fill"
      ? { width: inner, height: inner, fit: "fill", withoutEnlargement: false }
      : fit === "cover" || fit === "rounded" || fit === "circle"
        ? { width: inner, height: inner, fit: "cover", position: "centre", withoutEnlargement: false }
        : { width: inner, height: inner, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false };

  let pipe = sharp(source, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false })
    .rotate()
    .ensureAlpha()
    .resize(resizeOpt);

  if (margin > 0) {
    pipe = pipe.extend({
      top: margin, bottom: margin, left: margin, right: margin,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    });
  }
  let canvas = await pipe.png({ compressionLevel: 1 }).toBuffer();
  const resizeMs = r1(performance.now() - tRes);

  const tOv = performance.now();
  const comps: OverlayOptions[] = [];
  const mask = shapeMaskSvg(fit, margin);
  if (mask) comps.push({ input: mask, blend: "dest-in" });
  const mSvg = opts.memeTop || opts.memeBottom ? memeSvg(opts.memeTop || "", opts.memeBottom || "") : null;
  if (mSvg) comps.push({ input: mSvg, left: 0, top: 0 });
  const cSvg = !mSvg && opts.caption ? captionSvg(opts.caption) : null;
  if (cSvg) comps.push({ input: cSvg, left: 0, top: 0 });
  if (comps.length) {
    canvas = await sharp(canvas).ensureAlpha().composite(comps).png({ compressionLevel: 1 }).toBuffer();
  }
  const overlayMs = comps.length ? r1(performance.now() - tOv) : 0;

  const packName = opts.packName || "Bmax 2.0";
  const author = opts.author || "Andrey";
  const startQ = Math.min(90, Math.max(24, Number(opts.maxQuality) || 78));
  const { out, qualityUsed, encodeMs, exifMs } = await encodeCanvasWithTiming(
    canvas,
    packName,
    author,
    mSvg ? ["😂"] : ["🤖"],
    startQ
  );
  const totalMs = r1(performance.now() - tStart);
  const inspection = inspectStickerWebp(out);

  return {
    buffer: out,
    dataUrl: `data:image/webp;base64,${out.toString("base64")}`,
    inputWidth: meta.width,
    inputHeight: meta.height,
    inputBytes: source.length,
    inputFormat: meta.format || "image",
    fitMode: fit,
    safeMargin,
    qualityUsed,
    inspection,
    timings: { decodeMs, resizeMs, overlayMs, encodeMs, exifMs, totalMs },
  };
}

export async function processTextSticker(opts: {
  text: string;
  theme?: TextThemeId;
  packName?: string;
  author?: string;
}): Promise<ProcessedStickerResult> {
  const clean = sanitize(opts.text);
  if (!clean) throw new Error("Digite um texto para gerar a figurinha !ft.");
  const tStart = performance.now();
  const theme = TEXT_THEMES[opts.theme || "bmax"] || TEXT_THEMES.bmax;
  const packName = opts.packName || "Bmax 2.0";
  const author = opts.author || "Andrey";
  const lines = wrapLines(clean, 17, 5, 90);
  const fontSize = lines.length >= 5 ? 32 : lines.length === 1 && clean.length <= 10 ? 50 : 39;
  const lineH = Math.round(fontSize * 1.34);
  const startY = 268 - ((lines.length - 1) * lineH) / 2;
  const els = lines
    .map((l, i) => `<text x="256" y="${Math.round(startY + i * lineH)}" text-anchor="middle" dominant-baseline="middle" font-family="DejaVu Sans,Arial,Helvetica,sans-serif" font-size="${fontSize}" font-weight="800" fill="${theme.text}">${escapeXml(l)}</text>`)
    .join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">` +
      `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${theme.bg1}"/><stop offset="1" stop-color="${theme.bg2}"/></linearGradient></defs>` +
      `<rect x="16" y="16" width="480" height="480" rx="56" fill="url(#bg)" stroke="${theme.border}" stroke-width="6"/>` +
      `<rect x="126" y="54" width="260" height="38" rx="19" fill="${theme.badgeBg}" stroke="${theme.border}" stroke-opacity=".45" stroke-width="2"/>` +
      `<text x="256" y="74" text-anchor="middle" dominant-baseline="middle" font-family="DejaVu Sans,Arial,Helvetica,sans-serif" font-size="17" font-weight="700" fill="${theme.badgeText}">${escapeXml(packName.slice(0, 24))}</text>` +
      `${els}` +
      `<rect x="176" y="446" width="160" height="6" rx="3" fill="${theme.border}" fill-opacity=".7"/>` +
      `</svg>`
  );
  const decodeMs = r1(performance.now() - tStart);
  const tRes = performance.now();
  const canvas = await sharp(svg).resize(512, 512).ensureAlpha().png({ compressionLevel: 1 }).toBuffer();
  const resizeMs = r1(performance.now() - tRes);
  const { out, qualityUsed, encodeMs, exifMs } = await encodeCanvasWithTiming(canvas, packName, author, ["🔤"], 82);
  const totalMs = r1(performance.now() - tStart);
  return {
    buffer: out,
    dataUrl: `data:image/webp;base64,${out.toString("base64")}`,
    inputWidth: 512,
    inputHeight: 512,
    inputBytes: svg.length,
    inputFormat: "svg",
    fitMode: "contain",
    safeMargin: true,
    qualityUsed,
    inspection: inspectStickerWebp(out),
    timings: { decodeMs, resizeMs, overlayMs: 0, encodeMs, exifMs, totalMs },
  };
}

export async function processQuoteSticker(opts: {
  text: string;
  quoteAuthor?: string;
  theme?: "dark" | "claro";
  packName?: string;
  author?: string;
}): Promise<ProcessedStickerResult> {
  const clean = sanitize(opts.text);
  if (!clean) throw new Error("Digite uma frase para gerar a figurinha de citação !qc.");
  const tStart = performance.now();
  const name = sanitize(opts.quoteAuthor || "Andrey").slice(0, 22) || "Andrey";
  const initial = escapeXml([...name][0]?.toUpperCase() || "A");
  const lines = wrapLines(clean, 21, 6, 126);
  const isLight = opts.theme === "claro";
  const bubbleBg = isLight ? "#ffffff" : "#1f2c34";
  const bubbleStroke = isLight ? "#d1d5db" : "#31444f";
  const textColor = isLight ? "#111b21" : "#e9edef";
  const palette = ["#b6ed85", "#38bdf8", "#f472b6", "#fbbf24", "#a78bfa", "#34d399"];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const accent = isLight ? "#15803d" : palette[h % palette.length];
  const lineH = 35;
  const bubbleH = Math.min(420, Math.max(150, 96 + lines.length * lineH + 26));
  const bubbleY = Math.round((512 - bubbleH) / 2);
  const time = new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const els = lines
    .map((l, i) => `<text x="128" y="${bubbleY + 86 + i * lineH}" font-family="DejaVu Sans,Arial,Helvetica,sans-serif" font-size="25" font-weight="500" fill="${textColor}">${escapeXml(l)}</text>`)
    .join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">` +
      `<circle cx="56" cy="${bubbleY + 42}" r="36" fill="${accent}"/>` +
      `<text x="56" y="${bubbleY + 44}" text-anchor="middle" dominant-baseline="middle" font-family="DejaVu Sans,Arial,Helvetica,sans-serif" font-size="30" font-weight="800" fill="${isLight ? "#ffffff" : "#0b141a"}">${initial}</text>` +
      `<rect x="104" y="${bubbleY}" width="388" height="${bubbleH}" rx="28" fill="${bubbleBg}" stroke="${bubbleStroke}" stroke-width="2.5"/>` +
      `<text x="128" y="${bubbleY + 42}" font-family="DejaVu Sans,Arial,Helvetica,sans-serif" font-size="22" font-weight="700" fill="${accent}">${escapeXml(name)}</text>` +
      `${els}` +
      `<text x="468" y="${bubbleY + bubbleH - 18}" text-anchor="end" font-family="DejaVu Sans,Arial,Helvetica,sans-serif" font-size="15" fill="#8696a0">${escapeXml(time)}</text>` +
      `</svg>`
  );
  const decodeMs = r1(performance.now() - tStart);
  const tRes = performance.now();
  const canvas = await sharp(svg).resize(512, 512).ensureAlpha().png({ compressionLevel: 1 }).toBuffer();
  const resizeMs = r1(performance.now() - tRes);
  const { out, qualityUsed, encodeMs, exifMs } = await encodeCanvasWithTiming(
    canvas,
    opts.packName || "Bmax 2.0",
    opts.author || "Andrey",
    ["💬"],
    82
  );
  const totalMs = r1(performance.now() - tStart);
  return {
    buffer: out,
    dataUrl: `data:image/webp;base64,${out.toString("base64")}`,
    inputWidth: 512,
    inputHeight: 512,
    inputBytes: svg.length,
    inputFormat: "svg",
    fitMode: "contain",
    safeMargin: true,
    qualityUsed,
    inspection: inspectStickerWebp(out),
    timings: { decodeMs, resizeMs, overlayMs: 0, encodeMs, exifMs, totalMs },
  };
}

export async function warmupSharp512(): Promise<{ ms: number; bytes: number; isStandard512: boolean }> {
  const t0 = performance.now();
  const seed = await sharp({
    create: { width: 32, height: 32, channels: 4, background: { r: 182, g: 237, b: 133, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const raw = await sharp(seed).resize(512, 512).webp({ quality: 60, effort: 2 }).toBuffer();
  const out = attachStickerMetadata(raw, { packName: "Bmax 2.0", author: "Warmup" });
  const info = inspectStickerWebp(out);
  return { ms: Math.max(1, Math.round(performance.now() - t0)), bytes: out.length, isStandard512: info.isStandard512 };
}
