import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { db } from "@/db";
import { stickerJobs } from "@/db/schema";
import { addLog, getSettings } from "@/lib/db-helpers";
import {
  SAMPLE_STICKER_SOURCES,
  convertImageToSticker,
  createQuoteSticker,
  saveStickerFile,
  type StickerFitMode,
} from "@/lib/sticker-engine";
import { formatBytes, formatMs } from "@/lib/format";

export const dynamic = "force-dynamic";

const ALLOWED_FITS = new Set<StickerFitMode>(["contain", "cover", "blur", "fill", "circle"]);
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const settings = await getSettings();
    const form = await req.formData();
    const mode = String(form.get("mode") || "image");
    const rawFit = String(form.get("fit") || settings.stickerFit || "contain") as StickerFitMode;
    const fit: StickerFitMode = ALLOWED_FITS.has(rawFit) ? rawFit : "contain";
    const rawFilter = String(form.get("filter") || "none");
    const allowedFilters = new Set(["none","pb","sepia","negativo","blur","nitidez","vintage"]);
    const filter = (allowedFilters.has(rawFilter) ? rawFilter : "none") as "none"|"pb"|"sepia"|"negativo"|"blur"|"nitidez"|"vintage";
    const quality = Math.max(20, Math.min(92, Number(form.get("quality") || settings.stickerQuality || 72) || 72));
    const memeTop = String(form.get("memeTop") || "").trim().slice(0, 60);
    const memeBottom = String(form.get("memeBottom") || "").trim().slice(0, 60);
    const quoteText = String(form.get("quoteText") || "").trim().slice(0, 180);
    const quoteAuthor = String(form.get("quoteAuthor") || settings.author || "Andrey").trim().slice(0, 30);
    const customTitle = String(form.get("title") || "").trim().slice(0, 60);
    const requestedBy = String(form.get("requestedBy") || settings.author || "Andrey").trim().slice(0, 30);
    const aspect = String(form.get("aspect") || "original");

    let result;
    let title = customTitle;
    let command = "!f";
    let kind = "static";

    if (mode === "quote") {
      if (!quoteText) {
        return NextResponse.json({ error: "Digite uma frase para gerar a figurinha de citação (!fqc)." }, { status: 400 });
      }
      result = await createQuoteSticker({
        text: quoteText,
        authorName: quoteAuthor,
        packName: settings.stickerPackName,
        author: settings.stickerAuthor,
      });
      title = title || `Citação: ${quoteText.slice(0, 32)}`;
      command = "!fqc";
      kind = "quote";
    } else {
      const uploaded = form.get("file");
      const sampleKey = String(form.get("sample") || "cat");
      let inputBuf: Buffer;

      if (uploaded && uploaded instanceof File && uploaded.size > 0) {
        if (uploaded.size > MAX_UPLOAD_BYTES) {
          return NextResponse.json({ error: "A imagem excede o limite de 8 MB." }, { status: 400 });
        }
        const mime = uploaded.type.toLowerCase();
        if (mime && !["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif", "image/avif"].includes(mime)) {
          return NextResponse.json({ error: "Formato inválido. Envie PNG, JPEG ou WebP." }, { status: 400 });
        }
        inputBuf = Buffer.from(await uploaded.arrayBuffer());
        title = title || uploaded.name.replace(/\.[^.]+$/, "").slice(0, 42) || "Figurinha enviada";
      } else {
        const sample = SAMPLE_STICKER_SOURCES[sampleKey] ?? SAMPLE_STICKER_SOURCES.cat;
        inputBuf = await readFile(sample.file);
        title = title || `${sample.title} (${fit})`;
      }

      if (aspect === "wide") {
        inputBuf = await sharp(inputBuf).resize(960, 540, { fit: "cover" }).png().toBuffer();
      } else if (aspect === "tall") {
        inputBuf = await sharp(inputBuf).resize(540, 960, { fit: "cover" }).png().toBuffer();
      }

      result = await convertImageToSticker(inputBuf, {
        fit,
        quality,
        maxKb: settings.stickerMaxStaticKb,
        packName: settings.stickerPackName,
        author: settings.stickerAuthor,
        memeTop,
        memeBottom,
        filter,
      });

      if (memeTop || memeBottom) {
        command = "!fmeme";
        kind = "meme";
      } else if (fit === "circle") {
        command = "!fcirc";
        kind = "circle";
      } else if (fit === "cover") {
        command = "!fcheia";
        kind = "static";
      }
    }

    const slug = `stk-${Date.now()}-${randomUUID().slice(0, 6)}`;
    const previewUrl = await saveStickerFile(slug, result.buffer);

    const [job] = await db
      .insert(stickerJobs)
      .values({
        slug,
        title,
        command,
        kind: (filter !== "none" && kind === "static") ? "filtered" : kind,
        fitMode: mode === "quote" ? "contain" : fit,
        filterMode: mode === "quote" ? "none" : filter,
        inputWidth: result.inputWidth,
        inputHeight: result.inputHeight,
        outputWidth: result.outputWidth,
        outputHeight: result.outputHeight,
        inputBytes: result.inputBytes,
        outputBytes: result.outputBytes,
        durationMs: result.durationMs,
        prepMs: result.prepMs,
        encodeMs: result.encodeMs,
        qualityUsed: result.qualityUsed,
        hasExif: result.hasExif,
        hasVp8x: result.hasVp8x,
        isStandard: result.isStandard,
        previewUrl,
        requestedBy,
        groupName: "Estúdio do Painel",
        status: "ok",
      })
      .returning();

    await addLog(
      "BOT",
      "sticker",
      `${command} "${title}" (${result.inputWidth}×${result.inputHeight} → ${result.outputWidth}×${result.outputHeight}) pronta em ${formatMs(result.durationMs)} · ${formatBytes(result.outputBytes)}.`
    );

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    console.error("POST /api/stickers/convert error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Não foi possível converter a imagem." },
      { status: 400 }
    );
  }
}
