import { rm } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stickerJobs } from "@/db/schema";
import { STICKER_STORAGE_DIR } from "@/lib/sticker-engine";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  }
  const [deleted] = await db.delete(stickerJobs).where(eq(stickerJobs.id, numId)).returning();
  if (!deleted) {
    return NextResponse.json({ error: "Figurinha não encontrada." }, { status: 404 });
  }
  const filePath = resolve(STICKER_STORAGE_DIR, `${deleted.slug}.webp`);
  if (filePath.startsWith(STICKER_STORAGE_DIR + sep)) {
    await rm(filePath, { force: true }).catch(() => {});
  }
  return NextResponse.json({ ok: true, id: numId });
}
