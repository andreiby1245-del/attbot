import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { botCommands } from "@/db/schema";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{0,23}$/, "Use apenas letras minúsculas, números, _ ou - (sem prefixo)."),
  aliases: z.array(z.string().trim().toLowerCase().max(24)).max(6).optional().default([]),
  module: z.enum(["multimedia", "utilities", "games", "ai", "download", "search", "replies", "core"]).default("replies"),
  description: z.string().trim().min(2).max(160),
  usage: z.string().trim().max(100).optional().default(""),
  response: z.string().trim().min(1).max(1500),
  cooldownSec: z.number().int().min(0).max(600).optional().default(0),
  adminOnly: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    await ensureSeeded();
    const commands = await db
      .select()
      .from(botCommands)
      .orderBy(asc(botCommands.sortOrder), asc(botCommands.name));
    return NextResponse.json({ commands });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao listar comandos." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Dados inválidos.";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    const existing = await db.select({ id: botCommands.id }).from(botCommands).where(eq(botCommands.name, parsed.data.name));
    if (existing.length) {
      return NextResponse.json({ error: `O comando !${parsed.data.name} já existe.` }, { status: 409 });
    }
    const [created] = await db
      .insert(botCommands)
      .values({
        name: parsed.data.name,
        aliases: parsed.data.aliases.filter(Boolean),
        module: parsed.data.module,
        description: parsed.data.description,
        usage: parsed.data.usage || `!${parsed.data.name}`,
        response: parsed.data.response,
        cooldownSec: parsed.data.cooldownSec,
        enabled: true,
        isNew: false,
        isCustom: true,
        adminOnly: parsed.data.adminOnly,
        sinceVersion: "custom",
        sortOrder: 500,
      })
      .returning();
    return NextResponse.json({ command: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao criar comando." }, { status: 500 });
  }
}
