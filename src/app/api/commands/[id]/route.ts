import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { botCommands } from "@/db/schema";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  description: z.string().trim().min(2).max(160).optional(),
  usage: z.string().trim().max(100).optional(),
  response: z.string().trim().min(1).max(1500).optional(),
  cooldownSec: z.number().int().min(0).max(600).optional(),
  adminOnly: z.boolean().optional(),
  module: z.enum(["multimedia", "utilities", "games", "ai", "download", "search", "replies", "core"]).optional(),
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
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
    }
    const [updated] = await db
      .update(botCommands)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(botCommands.id, numId))
      .returning();
    if (!updated) return NextResponse.json({ error: "Comando não encontrado." }, { status: 404 });
    return NextResponse.json({ command: updated });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao atualizar comando." }, { status: 500 });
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
    const [existing] = await db.select().from(botCommands).where(eq(botCommands.id, numId));
    if (!existing) return NextResponse.json({ error: "Comando não encontrado." }, { status: 404 });
    if (!existing.isCustom) {
      return NextResponse.json({ error: "Comandos internos não podem ser excluídos — apenas pausados." }, { status: 400 });
    }
    await db.delete(botCommands).where(eq(botCommands.id, numId));
    return NextResponse.json({ ok: true, id: numId });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao excluir comando." }, { status: 500 });
  }
}
