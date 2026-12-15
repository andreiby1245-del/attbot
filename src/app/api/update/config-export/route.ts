import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { botCommands, botSettings, startupRoutines } from "@/db/schema";
import { BOT_VERSION } from "@/lib/bot-package";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeeded();
    const [[settings], routines, commands] = await Promise.all([
      db.select().from(botSettings).where(eq(botSettings.id, 1)),
      db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder)),
      db.select().from(botCommands).orderBy(asc(botCommands.sortOrder)),
    ]);

    const byKey = new Map(routines.map((r) => [r.key, r]));
    const startup = {
      preflight: byKey.get("preflight")?.enabled ?? true,
      securityAudit: byKey.get("securityAudit")?.enabled ?? true,
      cleanTemp: byKey.get("cleanTemp")?.enabled ?? true,
      tempMaxAgeMin: Number(byKey.get("cleanTemp")?.configJson?.tempMaxAgeMin ?? 30),
      checkIntegrity: byKey.get("checkIntegrity")?.enabled ?? true,
      dailyBackup: byKey.get("dailyBackup")?.enabled ?? true,
      keepBackups: Number(byKey.get("dailyBackup")?.configJson?.keepBackups ?? 5),
      warmupSticker: byKey.get("warmupSticker")?.enabled ?? true,
      restoreState: byKey.get("restoreState")?.enabled ?? true,
      checkUpdatesOnBoot: byKey.get("checkUpdatesOnBoot")?.enabled ?? true,
      notifyOwner: byKey.get("notifyOwner")?.enabled ?? true,
      notifyPrimaryGroup: Boolean(byKey.get("notifyOwner")?.configJson?.notifyPrimaryGroup ?? false),
      updateBio: byKey.get("updateBio")?.enabled ?? false,
      bioTemplate: String(byKey.get("updateBio")?.configJson?.template ?? settings.bioTemplate),
    };

    const payload = {
      _info: `Recorte de configurações v${BOT_VERSION} para mesclar em config.json do Bmax 2.0 (não sobrescreve suas chaves de IA nem sessão).`,
      settings: {
        name: settings.botName,
        author: settings.author,
        prefix: settings.prefix,
        timezone: settings.timezone,
        stickerFit: settings.stickerFit,
        stickerSafeMargin: settings.stickerSafeMargin,
        stickerTextOverlay: settings.stickerTextOverlay,
        showStickerTime: settings.showStickerTime,
        stickerReaction: settings.stickerReaction,
        strictCommands: settings.strictCommands,
        welcomeImage: settings.welcomeImage,
        primaryGroupJid: settings.primaryGroupJid,
        update: {
          source: "github",
          repo: settings.repo,
          branch: settings.branch,
          path: settings.repoPath,
          auto: settings.autoUpdate,
          checkMinutes: 15,
        },
        startup,
      },
      disabledCommands: commands.filter((c) => !c.enabled).map((c) => c.name),
      customCommands: commands
        .filter((c) => c.isCustom)
        .map((c) => ({
          id: c.name,
          name: c.name,
          module: c.module,
          enabled: c.enabled,
          description: c.description,
          response: c.response,
        })),
    };

    const json = JSON.stringify(payload, null, 2);
    return new NextResponse(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="bmax-config-v${BOT_VERSION}-patch.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao exportar config." }, { status: 500 });
  }
}
