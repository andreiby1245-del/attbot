import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { botSettings, stickerJobs } from "@/db/schema";
import {
  getSampleFilePath,
  MAX_IMAGE_BYTES,
  normalizeFit,
  processImageSticker,
  processQuoteSticker,
  processTextSticker,
  type ProcessedStickerResult,
  type TextThemeId,
  TEXT_THEMES,
} from "@/lib/sticker-engine";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const [settings] = await db.select().from(botSettings).where(eq(botSettings.id, 1));
    const contentType = req.headers.get("content-type") || "";

    let mode = "image"; // image | text | quote | meme
    let fit = settings?.stickerFit || "contain";
    let safeMargin = Boolean(settings?.stickerSafeMargin);
    let packName = settings?.botName || "Bmax 2.0";
    let author = settings?.author || "Andrey";
    let caption = "";
    let text = "";
    let theme = "bmax";
    let quoteAuthor = author;
    let memeTop = "";
    let memeBottom = "";
    let sampleId = "capivara-16x9";
    let maxQuality = 78;
    let uploadBuffer: Buffer | null = null;
    let uploadName = "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      mode = String(form.get("mode") || "image");
      fit = String(form.get("fit") || fit);
      safeMargin = String(form.get("safeMargin") || "false") === "true";
      packName = String(form.get("packName") || packName).trim().slice(0, 60) || "Bmax 2.0";
      author = String(form.get("author") || author).trim().slice(0, 60) || "Andrey";
      caption = String(form.get("caption") || "").slice(0, 80);
      text = String(form.get("text") || "").slice(0, 180);
      theme = String(form.get("theme") || "bmax");
      quoteAuthor = String(form.get("quoteAuthor") || author).slice(0, 32);
      memeTop = String(form.get("memeTop") || "").slice(0, 60);
      memeBottom = String(form.get("memeBottom") || "").slice(0, 60);
      sampleId = String(form.get("sampleId") || "capivara-16x9");
      maxQuality = Number(form.get("maxQuality") || 78);
      const file = form.get("file");
      if (file && typeof file === "object" && "arrayBuffer" in file && file.size > 0) {
        if (file.size > MAX_IMAGE_BYTES) {
          return NextResponse.json({ error: "A imagem ultrapassa o limite de 8 MB." }, { status: 400 });
        }
        uploadBuffer = Buffer.from(await file.arrayBuffer());
        uploadName = ("name" in file && typeof file.name === "string" ? file.name : "upload").slice(0, 48);
      }
    } else {
      const body = await req.json();
      mode = String(body.mode || "image");
      fit = String(body.fit || fit);
      safeMargin = Boolean(body.safeMargin);
      packName = String(body.packName || packName).trim().slice(0, 60) || "Bmax 2.0";
      author = String(body.author || author).trim().slice(0, 60) || "Andrey";
      caption = String(body.caption || "").slice(0, 80);
      text = String(body.text || "").slice(0, 180);
      theme = String(body.theme || "bmax");
      quoteAuthor = String(body.quoteAuthor || author).slice(0, 32);
      memeTop = String(body.memeTop || "").slice(0, 60);
      memeBottom = String(body.memeBottom || "").slice(0, 60);
      sampleId = String(body.sampleId || "capivara-16x9");
      maxQuality = Number(body.maxQuality || 78);
    }

    let result: ProcessedStickerResult;
    let command = "!f";
    let label = "Figurinha 512×512";
    let sourceKind = "sample";

    if (mode === "text") {
      const safeTheme: TextThemeId = theme in TEXT_THEMES ? (theme as TextThemeId) : "bmax";
      result = await processTextSticker({ text, theme: safeTheme, packName, author });
      command = "!ft";
      label = `Texto (${safeTheme}): ${text.trim().slice(0, 26)}`;
      sourceKind = "text";
    } else if (mode === "quote") {
      result = await processQuoteSticker({
        text,
        quoteAuthor,
        theme: theme === "claro" ? "claro" : "dark",
        packName,
        author,
      });
      command = "!qc";
      label = `Citação ${quoteAuthor.slice(0, 14)}: ${text.trim().slice(0, 20)}`;
      sourceKind = "quote";
    } else {
      let srcBuf = uploadBuffer;
      let srcLabel = uploadName || "Upload";
      if (!srcBuf) {
        const sample = getSampleFilePath(sampleId) || getSampleFilePath("capivara-16x9")!;
        srcBuf = await readFile(sample.filePath);
        srcLabel = sample.label;
        sourceKind = mode === "meme" ? "meme" : "sample";
      } else {
        sourceKind = "upload";
      }
      const normFit = normalizeFit(fit);
      if (mode === "meme") {
        if (!memeTop.trim() && !memeBottom.trim()) {
          return NextResponse.json({ error: "Preencha o texto de cima ou de baixo para o !meme." }, { status: 400 });
        }
        result = await processImageSticker(srcBuf, {
          fit: normFit,
          safeMargin: false,
          memeTop,
          memeBottom,
          packName,
          author,
          maxQuality,
        });
        command = "!meme";
        label = `Meme: ${srcLabel}`;
      } else {
        result = await processImageSticker(srcBuf, {
          fit: normFit,
          safeMargin,
          caption,
          packName,
          author,
          maxQuality,
        });
        command = normFit === "cover" ? "!fc" : normFit === "circle" ? "!fr" : "!f";
        label = `${srcLabel} (${normFit})`;
      }
    }

    const [saved] = await db
      .insert(stickerJobs)
      .values({
        command,
        label,
        sourceKind,
        inputWidth: result.inputWidth,
        inputHeight: result.inputHeight,
        inputBytes: result.inputBytes,
        inputFormat: result.inputFormat,
        outputWidth: result.inspection.width || 512,
        outputHeight: result.inspection.height || 512,
        outputBytes: result.inspection.bytes,
        fitMode: result.fitMode,
        safeMargin: result.safeMargin,
        qualityUsed: result.qualityUsed,
        isStandard512: result.inspection.isStandard512,
        hasVp8x: result.inspection.hasVp8x,
        hasExif: result.inspection.hasExif,
        hasAlpha: result.inspection.hasAlpha,
        isAnimated: result.inspection.isAnimated,
        withinLimit: result.inspection.withinLimit,
        decodeMs: result.timings.decodeMs,
        resizeMs: result.timings.resizeMs,
        overlayMs: result.timings.overlayMs,
        encodeMs: result.timings.encodeMs,
        exifMs: result.timings.exifMs,
        totalMs: result.timings.totalMs,
        packName: result.inspection.packName || packName,
        author: result.inspection.author || author,
        previewDataUrl: result.dataUrl,
      })
      .returning();

    return NextResponse.json({ job: saved, inspection: result.inspection });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Não foi possível gerar a figurinha." },
      { status: 400 }
    );
  }
}
