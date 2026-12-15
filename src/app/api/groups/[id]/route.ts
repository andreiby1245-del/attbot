import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { whatsappGroups } from "@/db/schema";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  memberCount: z.number().int().min(1).max(2048).optional(),
  notifyOnUpdate: z.boolean().optional(),
  mentionAll: z.boolean().optional(),
  welcomeEnabled: z.boolean().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const [updated] = await db.update(whatsappGroups).set(parsed.data).where(eq(whatsappGroups.id, numId)).returning();
  if (!updated) return NextResponse.json({ error: "Grupo não encontrado." }, { status: 404 });
  return NextResponse.json({ group: updated });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  const [deleted] = await db.delete(whatsappGroups).where(eq(whatsappGroups.id, numId)).returning();
  if (!deleted) return NextResponse.json({ error: "Grupo não encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
