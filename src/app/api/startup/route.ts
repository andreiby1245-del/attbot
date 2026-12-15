import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { startupRoutines } from "@/db/schema";
import { addLog, ensureSeeded } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().min(5).max(240),
  category: z.enum(["seguranca", "midia", "sistema", "atualizacao", "notificacao"]).default("sistema"),
});

export async function GET() {
  await ensureSeeded();
  const rows = await db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id));
  return NextResponse.json({ routines: rows });
}

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Preencha nome e descrição da rotina." }, { status: 400 });

  const all = await db.select({ sortOrder: startupRoutines.sortOrder }).from(startupRoutines);
  const maxOrder = all.reduce((m, r) => Math.max(m, r.sortOrder), 0);
  const [created] = await db
    .insert(startupRoutines)
    .values({
      key: `custom-${randomUUID().slice(0, 8)}`,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      enabled: true,
      sortOrder: maxOrder + 1,
      lastStatus: "idle",
      lastDurationMs: 0,
      lastDetail: "Aguardando próximo diagnóstico de boot.",
    })
    .returning();

  await addLog("INFO", "startup", `Rotina de inicialização "${created.name}" adicionada.`);
  return NextResponse.json({ routine: created }, { status: 201 });
}
