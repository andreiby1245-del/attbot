import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { botSettings } from "@/db/schema";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  botName: z.string().trim().min(1).max(40).optional(),
  author: z.string().trim().min(1).max(40).optional(),
  prefix: z.string().trim().min(1).max(3).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  repo: z.string().trim().min(3).max(140).optional(),
  branch: z.string().trim().min(1).max(80).optional(),
  repoPath: z.string().trim().max(120).optional(),
  stickerFit: z.enum(["contain", "cover", "fill", "rounded", "circle"]).optional(),
  stickerSafeMargin: z.boolean().optional(),
  stickerTextOverlay: z.boolean().optional(),
  showStickerTime: z.enum(["always", "detailed", "slow", "off"]).optional(),
  stickerReaction: z.boolean().optional(),
  strictCommands: z.boolean().optional(),
  welcomeImage: z.boolean().optional(),
  autoUpdate: z.boolean().optional(),
  primaryGroupJid: z.string().trim().max(80).optional(),
  bioTemplate: z.string().trim().min(1).max(130).optional(),
});

export async function GET() {
  try {
    await ensureSeeded();
    const [row] = await db.select().from(botSettings).where(eq(botSettings.id, 1));
    return NextResponse.json({ settings: row });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao ler configurações." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados inválidos.", details: parsed.error.flatten() }, { status: 400 });
    }
    const [updated] = await db
      .update(botSettings)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(botSettings.id, 1))
      .returning();
    return NextResponse.json({ settings: updated });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao salvar configurações." }, { status: 500 });
  }
}
