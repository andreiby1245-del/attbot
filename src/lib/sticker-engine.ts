import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { performance } from "node:perf_hooks";
import sharp, { type OverlayOptions, type ResizeOptions } from "sharp";

export const STICKER_SIZE = 512;
export const STICKER_STORAGE_DIR = resolve(process.cwd(), "data", "stickers");
export const MAX_STATIC_BYTES = 100 * 1024;
const MAX_INPUT_PIXELS = 20_000_000;

export type StickerFitMode = "contain" | "cover" | "blur" | "fill" | "circle";
export type StickerFilter = "none" | "pb" | "sepia" | "negativo" | "blur" | "nitidez" | "vintage";

export const STICKER_FILTERS: Array<{ id: StickerFilter; label: string; hint: string }> = [
  { id: "none", label: "Sem filtro", hint: "Original" },
  { id: "pb", label: "P&B clássico", hint: "Preto e branco" },
  { id: "sepia", label: "Sépia", hint: "Tom retrô" },
  { id: "negativo", label: "Negativo", hint: "Cores invertidas" },
  { id: "blur", label: "Suave", hint: "Desfoque leve" },
  { id: "nitidez", label: "Nitidez", hint: "Realça detalhes" },
  { id: "vintage", label: "Vintage", hint: "Quente + vinheta" },
];

async function applyStickerFilter(source: Buffer, filter: StickerFilter): Promise<Buffer> {
  if (!filter || filter === "none") return source;
  let pipe = sharp(source, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false }).rotate();
  if (filter === "pb") pipe = pipe.grayscale();
  else if (filter === "sepia") pipe = pipe.grayscale().tint({ r: 216, g: 176, b: 130 });
  else if (filter === "negativo") pipe = pipe.negate({ alpha: false });
  else if (filter === "blur") pipe = pipe.blur(2.2);
  else if (filter === "nitidez") pipe = pipe.sharpen({ sigma: 1.4, m1: 1.2, m2: 0.6 });
  else if (filter === "vintage") pipe = pipe.modulate({ brightness: 1.04, saturation: 0.72 }).tint({ r: 255, g: 240, b: 214 });
  return pipe.png().toBuffer();
}

const WA_EXIF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
]);

function escXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[ch] ?? ch)
  );
}

function wrapText(text: string, maxLen: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if (!line) {
      line = w.slice(0, maxLen);
      continue;
    }
    if ((line + " " + w).length <= maxLen) {
      line += " " + w;
      continue;
    }
    lines.push(line);
    if (lines.length >= maxLines) break;
    line = w.slice(0, maxLen);
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function buildRiffChunk(fourcc: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(fourcc, 0, 4, "ascii");
  header.writeUInt32LE(payload.length, 4);
  const pad = payload.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  return Buffer.concat([header, payload, pad]);
}

function buildVp8xChunk(width: number, height: number, hasAlpha: boolean, hasAnim: boolean): Buffer {
  const payload = Buffer.alloc(10);
  let flags = 0x08; // EXIF
  if (hasAlpha) flags |= 0x10;
  if (hasAnim) flags |= 0x02;
  payload[0] = flags;
  payload.writeUIntLE(Math.max(1, width) - 1, 4, 3);
  payload.writeUIntLE(Math.max(1, height) - 1, 7, 3);
  return buildRiffChunk("VP8X", payload);
}

/**
 * Injeta metadados EXIF oficiais do WhatsApp (incluindo sticker-width e sticker-height = 512)
 * e normaliza o chunk VP8X para exatamente 512×512.
 */
export function attachWhatsAppExif(
  webpBuffer: Buffer,
  meta: { packName?: string; author?: string; emojis?: string[]; width?: number; height?: number }
): { buffer: Buffer; hasExif: boolean; hasVp8x: boolean } {
  const width = meta.width ?? STICKER_SIZE;
  const height = meta.height ?? STICKER_SIZE;
  const packName = (meta.packName || "Bmax 2.0").slice(0, 40);
  const author = (meta.author || "Andrey").slice(0, 40);
  const packId = createHash("sha1").update(`${packName}:${author}`).digest("hex").slice(0, 16);

  const jsonBuf = Buffer.from(
    JSON.stringify({
      "sticker-pack-id": `com.bmax.${packId}`,
      "sticker-pack-name": packName,
      "sticker-pack-publisher": author,
      emojis: meta.emojis ?? ["🤖"],
      "sticker-width": width,
      "sticker-height": height,
    }),
    "utf8"
  );
  const exifHeader = Buffer.from(WA_EXIF_HEADER);
  exifHeader.writeUInt32LE(jsonBuf.length, 14);
  const exifPayload = Buffer.concat([exifHeader, jsonBuf]);

  const chunks: Buffer[] = [];
  let hasVp8x = false;
  let hasAlpha = false;
  let hasAnim = false;
  let offset = 12;

  while (offset + 8 <= webpBuffer.length) {
    const fourcc = webpBuffer.toString("ascii", offset, offset + 4);
    const size = webpBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > webpBuffer.length) break;
    if (fourcc !== "EXIF") {
      const payload = Buffer.from(webpBuffer.subarray(dataStart, dataEnd));
      if (fourcc === "VP8X" && payload.length >= 10) {
        payload[0] |= 0x08;
        payload.writeUIntLE(width - 1, 4, 3);
        payload.writeUIntLE(height - 1, 7, 3);
        hasVp8x = true;
      } else if (fourcc === "ALPH") {
        hasAlpha = true;
      } else if (fourcc === "VP8L" && payload.length >= 5 && (payload[4] & 0x10) !== 0) {
        hasAlpha = true;
      } else if (fourcc === "ANIM") {
        hasAnim = true;
      }
      chunks.push(buildRiffChunk(fourcc, payload));
    }
    offset = dataEnd + (size % 2);
  }

  if (!hasVp8x) {
    chunks.unshift(buildVp8xChunk(width, height, hasAlpha, hasAnim));
    hasVp8x = true;
  }
  chunks.push(buildRiffChunk("EXIF", exifPayload));

  const body = Buffer.concat(chunks);
  const riff = Buffer.alloc(12);
  riff.write("RIFF", 0, 4, "ascii");
  riff.writeUInt32LE(4 + body.length, 4);
  riff.write("WEBP", 8, 4, "ascii");
  return { buffer: Buffer.concat([riff, body]), hasExif: true, hasVp8x };
}

export interface ConvertStickerResult {
  buffer: Buffer;
  inputWidth: number;
  inputHeight: number;
  outputWidth: number;
  outputHeight: number;
  inputBytes: number;
  outputBytes: number;
  prepMs: number;
  encodeMs: number;
  durationMs: number;
  qualityUsed: number;
  hasExif: boolean;
  hasVp8x: boolean;
  isStandard: boolean;
}

export async function convertImageToSticker(
  source: Buffer,
  options: {
    fit: StickerFitMode;
    quality?: number;
    maxKb?: number;
    packName?: string;
    author?: string;
    memeTop?: string;
    memeBottom?: string;
    filter?: StickerFilter;
  }
): Promise<ConvertStickerResult> {
  const tStart = performance.now();
  const maxBytes = Math.max(30, Math.min(500, options.maxKb ?? 100)) * 1024;
  const startQuality = Math.max(20, Math.min(92, options.quality ?? 72));
  const filter: StickerFilter = options.filter || "none";
  const filteredSource = await applyStickerFilter(source, filter);
  const inputMeta = await sharp(filteredSource, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).metadata();
  const inputWidth = inputMeta.width ?? 0;
  const inputHeight = inputMeta.height ?? 0;
  const s = STICKER_SIZE;
  const src = filteredSource;

  const layers: OverlayOptions[] = [];
  if (options.memeTop?.trim() || options.memeBottom?.trim()) {
    const topLines = wrapText((options.memeTop ?? "").toUpperCase(), 17, 2);
    const botLines = wrapText((options.memeBottom ?? "").toUpperCase(), 17, 2);
    const draw = (lines: string[], y0: number) =>
      lines
        .map(
          (l, i) =>
            `<text x="256" y="${y0 + i * 48}" text-anchor="middle" font-family="Impact,Arial Black,DejaVu Sans,sans-serif" font-size="42" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="9" paint-order="stroke">${escXml(l)}</text>`
        )
        .join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${draw(topLines, 66)}${draw(botLines, 482 - Math.max(0, botLines.length - 1) * 48)}</svg>`;
    layers.push({ input: Buffer.from(svg), left: 0, top: 0 });
  }

  let canvasPng: Buffer;
  if (options.fit === "blur") {
    const fg = await sharp(src, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false })
      .rotate()
      .ensureAlpha()
      .resize({ width: s, height: s, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false })
      .png()
      .toBuffer();
    canvasPng = await sharp(src, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false })
      .rotate()
      .resize({ width: s, height: s, fit: "cover", withoutEnlargement: false })
      .blur(18)
      .modulate({ brightness: 0.72 })
      .ensureAlpha()
      .composite([{ input: fg, left: 0, top: 0 }, ...layers])
      .png()
      .toBuffer();
  } else if (options.fit === "circle") {
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><circle cx="256" cy="256" r="242" fill="#fff"/></svg>`);
    const ring = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><circle cx="256" cy="256" r="240" fill="none" stroke="#ffffff" stroke-opacity="0.9" stroke-width="8"/></svg>`);
    canvasPng = await sharp(src, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false })
      .rotate()
      .resize({ width: s, height: s, fit: "cover", position: "attention", withoutEnlargement: false })
      .ensureAlpha()
      .composite([{ input: mask, blend: "dest-in" }, { input: ring, blend: "over" }, ...layers])
      .png()
      .toBuffer();
  } else {
    const resizeOpts: ResizeOptions =
      options.fit === "cover"
        ? { width: s, height: s, fit: "cover", position: "attention", withoutEnlargement: false }
        : options.fit === "fill"
          ? { width: s, height: s, fit: "fill", withoutEnlargement: false }
          : { width: s, height: s, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false };
    const pipe = sharp(src, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false })
      .rotate()
      .ensureAlpha()
      .resize(resizeOpts);
    if (layers.length) pipe.composite(layers);
    canvasPng = await pipe.png().toBuffer();
  }
  if (filter === "vintage") {
    const vignette = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><radialGradient id="v" cx="50%" cy="50%" r="72%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.42"/></radialGradient></defs><rect width="512" height="512" fill="url(#v)"/></svg>`
    );
    canvasPng = await sharp(canvasPng).composite([{ input: vignette, blend: "multiply" }]).png().toBuffer();
  }

  const tPrep = performance.now();
  const ladder = Array.from(new Set([startQuality, 62, 48, 36, 26, 18, 12].filter((q) => q <= startQuality)));
  let finalOut: { buffer: Buffer; hasExif: boolean; hasVp8x: boolean } | null = null;
  let qualityUsed = startQuality;

  for (const q of ladder) {
    const raw = await sharp(canvasPng)
      .webp({ quality: q, effort: 4, alphaQuality: 80, smartSubsample: true })
      .toBuffer();
    const tagged = attachWhatsAppExif(raw, {
      packName: options.packName,
      author: options.author,
      width: s,
      height: s,
    });
    finalOut = tagged;
    qualityUsed = q;
    if (tagged.buffer.length <= maxBytes) break;
  }

  if (!finalOut) throw new Error("Falha ao codificar a figurinha WebP.");
  const outMeta = await sharp(finalOut.buffer).metadata();
  const tEnd = performance.now();

  const outputWidth = outMeta.width ?? s;
  const outputHeight = outMeta.height ?? s;
  const prepMs = Math.max(1, Math.round(tPrep - tStart));
  const encodeMs = Math.max(1, Math.round(tEnd - tPrep));
  const durationMs = Math.max(1, Math.round(tEnd - tStart));

  return {
    buffer: finalOut.buffer,
    inputWidth,
    inputHeight,
    outputWidth,
    outputHeight,
    inputBytes: source.length,
    outputBytes: finalOut.buffer.length,
    prepMs,
    encodeMs,
    durationMs,
    qualityUsed,
    hasExif: finalOut.hasExif,
    hasVp8x: finalOut.hasVp8x,
    isStandard: outputWidth === 512 && outputHeight === 512 && finalOut.hasExif && finalOut.hasVp8x && finalOut.buffer.length <= maxBytes,
  };
}

export async function createQuoteSticker(options: {
  text: string;
  authorName: string;
  packName?: string;
  author?: string;
}): Promise<ConvertStickerResult> {
  const lines = wrapText(options.text, 22, 6);
  const initial = escXml((options.authorName.trim()[0] || "B").toUpperCase());
  const startY = Math.round(256 - ((lines.length - 1) * 42) / 2) + 20;
  const body = lines
    .map(
      (l, i) =>
        `<text x="64" y="${startY + i * 42}" font-family="DejaVu Sans,Arial,sans-serif" font-size="29" font-weight="600" fill="#F8FAFC">${escXml(l)}</text>`
    )
    .join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#0C1312"/>
          <stop offset="1" stop-color="#062B20"/>
        </linearGradient>
      </defs>
      <rect x="18" y="18" width="476" height="476" rx="44" fill="url(#bg)" stroke="#10B981" stroke-opacity="0.6" stroke-width="4"/>
      <circle cx="92" cy="96" r="30" fill="#10B981"/>
      <text x="92" y="106" text-anchor="middle" font-family="DejaVu Sans,Arial,sans-serif" font-size="28" font-weight="700" fill="#042F2E">${initial}</text>
      <text x="138" y="92" font-family="DejaVu Sans,Arial,sans-serif" font-size="23" font-weight="700" fill="#6EE7B7">${escXml(options.authorName.slice(0, 20))}</text>
      <text x="138" y="118" font-family="DejaVu Sans,Arial,sans-serif" font-size="15" fill="#94A3B8">disse no grupo</text>
      ${body}
      <text x="448" y="458" text-anchor="end" font-family="DejaVu Sans,Arial,sans-serif" font-size="14" fill="#64748B">${escXml((options.packName || "Bmax 2.0").slice(0, 24))} · 512×512</text>
    </svg>`
  );
  return convertImageToSticker(svg, {
    fit: "contain",
    quality: 78,
    maxKb: 100,
    packName: options.packName,
    author: options.author,
  });
}

export async function saveStickerFile(slug: string, buffer: Buffer): Promise<string> {
  const safe = slug.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 64);
  if (!safe) throw new Error("Nome de figurinha inválido.");
  await mkdir(STICKER_STORAGE_DIR, { recursive: true });
  const fileName = `${safe}.webp`;
  const full = resolve(STICKER_STORAGE_DIR, fileName);
  if (!full.startsWith(STICKER_STORAGE_DIR + sep)) throw new Error("Caminho inválido.");
  await writeFile(full, buffer);
  return `/api/stickers/file/${fileName}`;
}

export async function readStickerFile(fileName: string): Promise<Buffer | null> {
  if (!/^[a-z0-9-]{1,64}\.webp$/.test(fileName)) return null;
  const full = resolve(STICKER_STORAGE_DIR, fileName);
  if (!full.startsWith(STICKER_STORAGE_DIR + sep)) return null;
  try {
    return await readFile(full);
  } catch {
    return null;
  }
}

export const SAMPLE_STICKER_SOURCES: Record<string, { file: string; title: string; cropAspect?: "wide" | "tall" | "square" }> = {
  cat: { file: join(process.cwd(), "public", "images", "sample-sticker-cat.png"), title: "Gato de óculos", cropAspect: "wide" },
  capybara: { file: join(process.cwd(), "public", "images", "sample-sticker-capybara.png"), title: "Capivara DJ", cropAspect: "square" },
  coffee: { file: join(process.cwd(), "public", "images", "sample-sticker-coffee.png"), title: "Café aprovado", cropAspect: "tall" },
  rocket: { file: join(process.cwd(), "public", "images", "sample-sticker-rocket.png"), title: "Foguete v3.0", cropAspect: "square" },
};
