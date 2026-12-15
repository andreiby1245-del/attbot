import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { startupRoutines } from "@/db/schema";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  move: z.enum(["up", "down"]).optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return NextResponse.json({ error: "ID inválido." }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const all = await db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id));
  const idx = all.findIndex((r) => r.id === numId);
  if (idx === -1) return NextResponse.json({ error: "Rotina não encontrada." }, { status: 404 });

  if (parsed.data.enabled !== undefined) {
    await db
      .update(startupRoutines)
      .set({ enabled: parsed.data.enabled, lastStatus: parsed.data.enabled ? all[idx].lastStatus === "skipped" ? "idle" : all[idx].lastStatus : "skipped" })
      .where(eq(startupRoutines.id, numId));
  }

  if (parsed.data.move) {
    const swapIdx = parsed.data.move === "up" ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < all.length) {
      const a = all[idx];
      const b = all[swapIdx];
      await db.update(startupRoutines).set({ sortOrder: b.sortOrder }).where(eq(startupRoutines.id, a.id));
      await db.update(startupRoutines).set({ sortOrder: a.sortOrder }).where(eq(startupRoutines.id, b.id));
    }
  }

  const routines = await db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id));
  return NextResponse.json({ routines });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  const [row] = await db.select().from(startupRoutines).where(eq(startupRoutines.id, numId)).limit(1);
  if (!row) return NextResponse.json({ error: "Rotina não encontrada." }, { status: 404 });
  if (!row.key.startsWith("custom-")) {
    return NextResponse.json({ error: "Rotinas nativas podem ser desativadas, mas não removidas." }, { status: 400 });
  }
  await db.delete(startupRoutines).where(eq(startupRoutines.id, numId));
  return NextResponse.json({ ok: true });
}
