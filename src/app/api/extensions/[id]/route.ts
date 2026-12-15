import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { extensions } from "@/db/schema";
import { addLog } from "@/lib/db-helpers";
import { classifyUpdate } from "@/lib/npm-check";

export const dynamic = "force-dynamic";

const schema = z.object({
  target: z.enum(["recommended", "latest"]).optional().default("recommended"),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  }
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Parâmetro inválido." }, { status: 400 });
  }
  const [row] = await db.select().from(extensions).where(eq(extensions.id, numId)).limit(1);
  if (!row) return NextResponse.json({ error: "Extensão não encontrada." }, { status: 404 });

  const nextVersion = parsed.data.target === "latest" ? row.latestVersion : row.recommendedVersion;
  const nextType = classifyUpdate(nextVersion, row.latestVersion);
  const nextStatus = nextType === "up_to_date" ? "updated" : nextType === "major" ? "caution" : "available";

  const [updated] = await db
    .update(extensions)
    .set({
      currentVersion: nextVersion,
      updateType: nextType,
      status: nextStatus,
      updatedAt: new Date(),
    })
    .where(eq(extensions.id, numId))
    .returning();

  await addLog("OK", "updater", `Extensão ${row.name} marcada como atualizada: ${row.currentVersion} → ${nextVersion}.`);
  return NextResponse.json({ extension: updated });
}
