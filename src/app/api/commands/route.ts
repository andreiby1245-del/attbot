import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { botCommands } from "@/db/schema";
import { addLog, ensureSeeded } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/^[!/]+/, ""))
    .refine((v) => /^[a-z0-9][a-z0-9_-]{0,23}$/.test(v), "Use apenas letras minúsculas, números, _ ou - (máx. 24)."),
  module: z.enum(["multimedia", "games", "ai", "download", "search", "utilities", "replies", "core"]).default("replies"),
  emoji: z.string().trim().min(1).max(6).optional().default("✨"),
  description: z.string().trim().min(3).max(180),
  usage: z.string().trim().max(80).optional(),
  response: z.string().trim().min(1).max(800),
  aliases: z.string().trim().max(120).optional().default(""),
  adminOnly: z.boolean().optional().default(false),
  cooldownSec: z.number().int().min(0).max(300).optional().default(3),
});

export async function GET() {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(botCommands)
    .orderBy(desc(botCommands.isNew), desc(botCommands.isCustom), asc(botCommands.module), asc(botCommands.name));
  return NextResponse.json({ commands: rows });
}

export async function POST(req: Request) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados do comando inválidos." },
        { status: 400 }
      );
    }
    const existing = await db.select({ id: botCommands.id }).from(botCommands).where(eq(botCommands.name, parsed.data.name)).limit(1);
    if (existing.length) {
      return NextResponse.json({ error: `O comando !${parsed.data.name} já existe.` }, { status: 409 });
    }
    const [created] = await db
      .insert(botCommands)
      .values({
        name: parsed.data.name,
        module: parsed.data.module,
        emoji: parsed.data.emoji,
        description: parsed.data.description,
        usage: parsed.data.usage?.trim() || `!${parsed.data.name}`,
        response: parsed.data.response,
        aliases: parsed.data.aliases,
        enabled: true,
        isNew: true,
        isCustom: true,
        adminOnly: parsed.data.adminOnly,
        hotReloadable: true,
        cooldownSec: parsed.data.cooldownSec,
        usageCount: 0,
      })
      .returning();

    await addLog("OK", "supervisor", `Novo comando personalizado !${created.name} adicionado (hot-reload).`);
    return NextResponse.json({ command: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/commands error:", err);
    return NextResponse.json({ error: "Erro ao criar comando." }, { status: 500 });
  }
}
