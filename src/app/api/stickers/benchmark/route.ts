import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { botSettings, stickerJobs } from "@/db/schema";
import {
  getSampleFilePath,
  processImageSticker,
  processQuoteSticker,
  processTextSticker,
  type ProcessedStickerResult,
} from "@/lib/sticker-engine";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await ensureSeeded();
    const [settings] = await db.select().from(botSettings).where(eq(botSettings.id, 1));
    const packName = settings?.botName || "Bmax 2.0";
    const author = settings?.author || "Andrey";

    const cap = await readFile(getSampleFilePath("capivara-16x9")!.filePath);
    const cat = await readFile(getSampleFilePath("gato-9x16")!.filePath);
    const mini = await readFile(getSampleFilePath("bmax-mini-180")!.filePath);

    const cases: Array<{ cmd: string; label: string; run: () => Promise<ProcessedStickerResult> }> = [
      { cmd: "!f", label: "Bench · 16:9 contain", run: () => processImageSticker(cap, { fit: "contain", packName, author }) },
      { cmd: "!fc", label: "Bench · 16:9 cover", run: () => processImageSticker(cap, { fit: "cover", packName, author }) },
      { cmd: "!f", label: "Bench · 9:16 rounded", run: () => processImageSticker(cat, { fit: "rounded", packName, author }) },
      { cmd: "!fr", label: "Bench · 9:16 circle", run: () => processImageSticker(cat, { fit: "circle", packName, author }) },
      { cmd: "!f", label: "Bench · 180px fill", run: () => processImageSticker(mini, { fit: "fill", packName, author }) },
      { cmd: "!meme", label: "Bench · meme 512", run: () => processImageSticker(cat, { fit: "cover", memeTop: "TESTE REAL", memeBottom: "512×512 WEBP", packName, author }) },
      { cmd: "!ft", label: "Bench · texto neon", run: () => processTextSticker({ text: "Velocidade v2.9.0", theme: "neon", packName, author }) },
      { cmd: "!qc", label: "Bench · citação", run: () => processQuoteSticker({ text: "Benchmark ao vivo no sharp!", quoteAuthor: author, packName, author }) },
    ];

    const rows = [];
    for (const c of cases) {
      const r = await c.run();
      rows.push({
        command: c.cmd,
        label: c.label,
        sourceKind: "benchmark",
        inputWidth: r.inputWidth,
        inputHeight: r.inputHeight,
        inputBytes: r.inputBytes,
        inputFormat: r.inputFormat,
        outputWidth: r.inspection.width || 512,
        outputHeight: r.inspection.height || 512,
        outputBytes: r.inspection.bytes,
        fitMode: r.fitMode,
        safeMargin: r.safeMargin,
        qualityUsed: r.qualityUsed,
        isStandard512: r.inspection.isStandard512,
        hasVp8x: r.inspection.hasVp8x,
        hasExif: r.inspection.hasExif,
        hasAlpha: r.inspection.hasAlpha,
        isAnimated: r.inspection.isAnimated,
        withinLimit: r.inspection.withinLimit,
        decodeMs: r.timings.decodeMs,
        resizeMs: r.timings.resizeMs,
        overlayMs: r.timings.overlayMs,
        encodeMs: r.timings.encodeMs,
        exifMs: r.timings.exifMs,
        totalMs: r.timings.totalMs,
        packName,
        author,
        previewDataUrl: r.dataUrl,
      });
    }

    const inserted = await db.insert(stickerJobs).values(rows).returning();
    const totalMs = Math.round(inserted.reduce((acc, j) => acc + j.totalMs, 0) * 10) / 10;
    return NextResponse.json({
      count: inserted.length,
      totalMs,
      avgMs: Math.round((totalMs / inserted.length) * 10) / 10,
      allStandard512: inserted.every((j) => j.isStandard512 && j.withinLimit),
      jobs: inserted,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao executar benchmark." }, { status: 500 });
  }
}
