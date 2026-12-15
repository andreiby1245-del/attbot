import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { whatsappGroups } from "@/db/schema";
import { addLog, ensureSeeded } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  jid: z
    .string()
    .trim()
    .refine((v) => /^\d{10,24}@g\.us$/.test(v), "Use o formato JID de grupo do WhatsApp (ex.: 120363413798618201@g.us)."),
  memberCount: z.number().int().min(1).max(2048).default(25),
  notifyOnUpdate: z.boolean().default(true),
  mentionAll: z.boolean().default(true),
  welcomeEnabled: z.boolean().default(true),
});

export async function GET() {
  await ensureSeeded();
  const rows = await db.select().from(whatsappGroups).orderBy(desc(whatsappGroups.isPrimary), desc(whatsappGroups.memberCount));
  return NextResponse.json({ groups: rows });
}

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados do grupo inválidos." }, { status: 400 });
  }
  const exists = await db.select({ id: whatsappGroups.id }).from(whatsappGroups).where(eq(whatsappGroups.jid, parsed.data.jid)).limit(1);
  if (exists.length) return NextResponse.json({ error: "Este grupo já está cadastrado." }, { status: 409 });

  const [created] = await db
    .insert(whatsappGroups)
    .values({
      ...parsed.data,
      adminCount: Math.max(1, Math.min(parsed.data.memberCount, 2)),
      isPrimary: false,
      stickersCount: 0,
    })
    .returning();

  await addLog("INFO", "broadcast", `Grupo "${created.name}" (${created.memberCount} membros) cadastrado para avisos.`);
  return NextResponse.json({ group: created }, { status: 201 });
}
