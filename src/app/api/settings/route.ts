import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { botSettings } from "@/db/schema";
import { addLog, getSettings } from "@/lib/db-helpers";
import { validateRepoParams } from "@/lib/github-sync";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  botName: z.string().trim().min(1).max(40).optional(),
  author: z.string().trim().min(1).max(40).optional(),
  prefix: z.string().trim().min(1).max(3).optional(),
  repoSlug: z.string().trim().min(3).max(140).optional(),
  repoBranch: z.string().trim().min(1).max(80).optional(),
  repoPath: z.string().trim().max(120).optional(),
  updateSource: z.enum(["github", "url"]).optional(),
  autoImport: z.boolean().optional(),
  checkIntervalMin: z.number().int().min(5).max(720).optional(),
  hotReload: z.boolean().optional(),
  preserveSession: z.boolean().optional(),
  autoRollback: z.boolean().optional(),
  notifyGroupsOnUpdate: z.boolean().optional(),
  mentionAllOnUpdate: z.boolean().optional(),
  notifyDelayMs: z.number().int().min(300).max(10000).optional(),
  stickerFit: z.enum(["contain", "cover", "blur", "fill"]).optional(),
  stickerQuality: z.number().int().min(20).max(92).optional(),
  stickerMaxStaticKb: z.number().int().min(40).max(150).optional(),
  stickerMaxAnimKb: z.number().int().min(200).max(900).optional(),
  stickerMaxFps: z.number().int().min(5).max(20).optional(),
  stickerShowTime: z.enum(["always", "ping"]).optional(),
  stickerForceStandard: z.boolean().optional(),
  stickerPackName: z.string().trim().min(1).max(40).optional(),
  stickerAuthor: z.string().trim().min(1).max(40).optional(),
  stickerTextOverlay: z.boolean().optional(),
});

export async function GET() {
  const settings = await getSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados de configuração inválidos.", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const current = await getSettings();
    const data = { ...parsed.data };

    if (data.repoSlug !== undefined || data.repoBranch !== undefined || data.repoPath !== undefined) {
      try {
        const checked = validateRepoParams(
          data.repoSlug ?? current.repoSlug,
          data.repoBranch ?? current.repoBranch,
          data.repoPath ?? current.repoPath
        );
        data.repoSlug = checked.repo;
        data.repoBranch = checked.branch;
        data.repoPath = checked.path;
      } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "Repositório inválido." }, { status: 400 });
      }
    }

    const [updated] = await db
      .update(botSettings)
      .set({ ...data, stickerSize: 512, updatedAt: new Date() })
      .where(eq(botSettings.id, 1))
      .returning();

    await addLog("INFO", "supervisor", `Configurações salvas (${Object.keys(data).join(", ")}).`);
    return NextResponse.json({ settings: updated });
  } catch (err) {
    console.error("PATCH /api/settings error:", err);
    return NextResponse.json({ error: "Erro ao salvar configurações." }, { status: 500 });
  }
}
