import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { stickerJobs } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await ensureSeeded();
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isInteger(numId) || numId <= 0) {
      return NextResponse.json({ error: "ID inválido." }, { status: 400 });
    }
    const [job] = await db.select().from(stickerJobs).where(eq(stickerJobs.id, numId));
    if (!job) return NextResponse.json({ error: "Figurinha não encontrada." }, { status: 404 });

    if (req.nextUrl.searchParams.get("download") === "1") {
      if (!job.previewDataUrl?.startsWith("data:image/webp;base64,")) {
        return NextResponse.json({ error: "Arquivo WebP indisponível." }, { status: 404 });
      }
      const buf = Buffer.from(job.previewDataUrl.slice("data:image/webp;base64,".length), "base64");
      return new NextResponse(buf, {
        status: 200,
        headers: {
          "Content-Type": "image/webp",
          "Content-Length": String(buf.length),
          "Content-Disposition": `attachment; filename="bmax-512-${job.id}.webp"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json({ job });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao buscar figurinha." }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await ensureSeeded();
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isInteger(numId) || numId <= 0) {
      return NextResponse.json({ error: "ID inválido." }, { status: 400 });
    }
    const deleted = await db.delete(stickerJobs).where(eq(stickerJobs.id, numId)).returning({ id: stickerJobs.id });
    if (!deleted.length) return NextResponse.json({ error: "Figurinha não encontrada." }, { status: 404 });
    return NextResponse.json({ ok: true, id: numId });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao excluir." }, { status: 500 });
  }
}
