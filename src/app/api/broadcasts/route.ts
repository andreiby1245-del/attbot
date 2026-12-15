import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { changelogBroadcasts, whatsappGroups } from "@/db/schema";
import { addLog, ensureSeeded, getSettings } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  version: z.string().trim().min(1).max(20).optional(),
  title: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(3800),
  mentionAll: z.boolean().default(true),
  groupIds: z.array(z.number().int().positive()).optional(),
});

export async function GET() {
  await ensureSeeded();
  const rows = await db.select().from(changelogBroadcasts).orderBy(desc(changelogBroadcasts.createdAt), desc(changelogBroadcasts.id)).limit(30);
  return NextResponse.json({ broadcasts: rows });
}

export async function POST(req: Request) {
  try {
    const settings = await getSettings();
    const body = await req.json().catch(() => ({}));
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Preencha título e mensagem do aviso (mín. 10 caracteres)." }, { status: 400 });
    }

    const targets = parsed.data.groupIds?.length
      ? await db.select().from(whatsappGroups).where(inArray(whatsappGroups.id, parsed.data.groupIds))
      : await db.select().from(whatsappGroups).where(eq(whatsappGroups.notifyOnUpdate, true));

    if (!targets.length) {
      return NextResponse.json({ error: "Selecione ao menos um grupo ativo para notificar." }, { status: 400 });
    }

    const membersMentioned = parsed.data.mentionAll
      ? targets.reduce((acc, g) => acc + (g.mentionAll ? g.memberCount : 0), 0)
      : 0;

    const [created] = await db
      .insert(changelogBroadcasts)
      .values({
        broadcastKey: `bc-${Date.now()}-${randomUUID().slice(0, 6)}`,
        version: parsed.data.version || settings.currentVersion,
        title: parsed.data.title,
        message: parsed.data.message,
        mentionAll: parsed.data.mentionAll,
        groupsCount: targets.length,
        membersMentioned,
        targetNames: JSON.stringify(targets.map((t) => t.name)),
        trigger: "manual",
        status: "sent",
      })
      .returning();

    const now = new Date();
    for (const g of targets) {
      await db.update(whatsappGroups).set({ lastNotifiedAt: now }).where(eq(whatsappGroups.id, g.id));
    }

    await addLog(
      "OK",
      "broadcast",
      `Aviso "${created.title}" registrado para ${targets.length} grupo(s)${parsed.data.mentionAll ? ` · ${membersMentioned} menções @todos (hidetag)` : ""}.`
    );

    return NextResponse.json({ broadcast: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/broadcasts error:", err);
    return NextResponse.json({ error: "Erro ao enviar aviso." }, { status: 500 });
  }
}
