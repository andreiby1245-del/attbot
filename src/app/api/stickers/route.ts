import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { stickerJobs } from "@/db/schema";
import { computeTimingSummary } from "@/lib/timing-stats";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureSeeded();
    const cmd = req.nextUrl.searchParams.get("command")?.trim() || "";
    const allJobs = await db.select().from(stickerJobs).orderBy(desc(stickerJobs.createdAt), desc(stickerJobs.id)).limit(150);
    const filtered = cmd && cmd !== "all" ? allJobs.filter((j) => j.command === cmd) : allJobs;
    return NextResponse.json({
      jobs: filtered,
      stats: computeTimingSummary(allJobs),
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao listar figurinhas." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureSeeded();
    const kind = req.nextUrl.searchParams.get("kind");
    if (kind === "benchmark") {
      await db.delete(stickerJobs).where(eq(stickerJobs.sourceKind, "benchmark"));
    } else {
      await db.delete(stickerJobs);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao limpar histórico." }, { status: 500 });
  }
}
