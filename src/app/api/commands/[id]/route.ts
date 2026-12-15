import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { botCommands } from "@/db/schema";
import { addLog } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  description: z.string().trim().min(3).max(180).optional(),
  response: z.string().trim().max(800).optional(),
  usage: z.string().trim().max(80).optional(),
  adminOnly: z.boolean().optional(),
  cooldownSec: z.number().int().min(0).max(300).optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return NextResponse.json({ error: "ID inválido." }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const [updated] = await db.update(botCommands).set(parsed.data).where(eq(botCommands.id, numId)).returning();
  if (!updated) return NextResponse.json({ error: "Comando não encontrado." }, { status: 404 });

  if (parsed.data.enabled !== undefined) {
    await addLog("INFO", "supervisor", `Comando !${updated.name} ${updated.enabled ? "ativado" : "pausado"}.`);
  }
  return NextResponse.json({ command: updated });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return NextResponse.json({ error: "ID inválido." }, { status: 400 });

  const [existing] = await db.select().from(botCommands).where(eq(botCommands.id, numId)).limit(1);
  if (!existing) return NextResponse.json({ error: "Comando não encontrado." }, { status: 404 });
  if (!existing.isCustom) {
    return NextResponse.json({ error: "Comandos nativos do bot podem ser pausados, mas não excluídos." }, { status: 400 });
  }
  await db.delete(botCommands).where(eq(botCommands.id, numId));
  await addLog("INFO", "supervisor", `Comando personalizado !${existing.name} removido.`);
  return NextResponse.json({ ok: true, id: numId });
}
