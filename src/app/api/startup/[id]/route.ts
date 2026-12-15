import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { startupRoutines } from "@/db/schema";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(1).max(100).optional(),
  configJson: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await ensureSeeded();
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isInteger(numId) || numId <= 0) {
      return NextResponse.json({ error: "ID inválido." }, { status: 400 });
    }
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }
    const [existing] = await db.select().from(startupRoutines).where(eq(startupRoutines.id, numId));
    if (!existing) return NextResponse.json({ error: "Rotina não encontrada." }, { status: 404 });

    const nextConfig = parsed.data.configJson
      ? { ...existing.configJson, ...parsed.data.configJson }
      : existing.configJson;

    const [updated] = await db
      .update(startupRoutines)
      .set({
        ...(parsed.data.enabled !== undefined ? { enabled: parsed.data.enabled } : {}),
        ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
        configJson: nextConfig,
      })
      .where(eq(startupRoutines.id, numId))
      .returning();

    return NextResponse.json({ routine: updated });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao atualizar rotina." }, { status: 500 });
  }
}
