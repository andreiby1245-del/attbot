import { NextResponse } from "next/server";
import { asc, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLogs,
  botCommands,
  changelogBroadcasts,
  extensions,
  startupRoutines,
  stickerJobs,
  syncRuns,
  whatsappGroups,
} from "@/db/schema";
import { ensureSeeded, getSettings } from "@/lib/db-helpers";
import { listBotPackageFiles, readBotChangelog } from "@/lib/bot-files";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeeded();
    const [
      settings,
      stickers,
      exts,
      commands,
      routines,
      groups,
      runs,
      broadcasts,
      logs,
      changelog,
      pkgFiles,
    ] = await Promise.all([
      getSettings(),
      db.select().from(stickerJobs).orderBy(desc(stickerJobs.createdAt), desc(stickerJobs.id)).limit(100),
      db.select().from(extensions).orderBy(asc(extensions.category), asc(extensions.name)),
      db.select().from(botCommands).orderBy(desc(botCommands.isNew), desc(botCommands.isCustom), asc(botCommands.module), asc(botCommands.name)),
      db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id)),
      db.select().from(whatsappGroups).orderBy(desc(whatsappGroups.isPrimary), desc(whatsappGroups.memberCount)),
      db.select().from(syncRuns).orderBy(desc(syncRuns.createdAt), desc(syncRuns.id)).limit(20),
      db.select().from(changelogBroadcasts).orderBy(desc(changelogBroadcasts.createdAt), desc(changelogBroadcasts.id)).limit(20),
      db.select().from(activityLogs).orderBy(desc(activityLogs.createdAt), desc(activityLogs.id)).limit(40),
      readBotChangelog(),
      listBotPackageFiles(false),
    ]);

    const byCmd = new Map<string, number[]>();
    let standardCount = 0;
    let totalMs = 0;
    let staticMs = 0;
    let staticCount = 0;
    for (const s of stickers) {
      if (s.isStandard && s.outputWidth === 512 && s.outputHeight === 512) standardCount += 1;
      totalMs += s.durationMs;
      if (s.kind === "static" || s.kind === "circle" || s.kind === "meme" || s.kind === "quote") {
        staticMs += s.durationMs;
        staticCount += 1;
      }
      const arr = byCmd.get(s.command) ?? [];
      arr.push(s.durationMs);
      byCmd.set(s.command, arr);
    }

    const timingByCommand = [...byCmd.entries()]
      .map(([command, list]) => {
        const sorted = [...list].sort((a, b) => a - b);
        const avgMs = Math.round(list.reduce((a, b) => a + b, 0) / list.length);
        return {
          command,
          count: list.length,
          avgMs,
          minMs: sorted[0],
          maxMs: sorted[sorted.length - 1],
          lastMs: list[0],
        };
      })
      .sort((a, b) => a.avgMs - b.avgMs);

    const activeGroups = groups.filter((g) => g.notifyOnUpdate);
    const mentionableMembers = activeGroups.reduce((acc, g) => acc + (g.mentionAll ? g.memberCount : 0), 0);

    return NextResponse.json({
      settings,
      kpis: {
        totalStickers: stickers.length,
        avgStickerMs: stickers.length ? Math.round(totalMs / stickers.length) : 0,
        avgStaticMs: staticCount ? Math.round(staticMs / staticCount) : 0,
        standardPct: stickers.length ? Math.round((standardCount / stickers.length) * 100) : 100,
        standardCount,
        extensionsTotal: exts.length,
        extensionsAvailable: exts.filter((e) => e.status === "available").length,
        extensionsCaution: exts.filter((e) => e.status === "caution").length,
        extensionsUpgradedInV3: exts.filter((e) => e.repoVersion !== e.currentVersion && e.category === "npm").length,
        commandsTotal: commands.length,
        commandsEnabled: commands.filter((c) => c.enabled).length,
        commandsNew: commands.filter((c) => c.isNew).length,
        routinesEnabled: routines.filter((r) => r.enabled).length,
        routinesTotal: routines.length,
        bootTotalMs: routines.filter((r) => r.enabled).reduce((a, r) => a + r.lastDurationMs, 0),
        groupsTotal: groups.length,
        groupsNotify: activeGroups.length,
        mentionableMembers,
        packageFilesCount: pkgFiles.length,
      },
      timingByCommand,
      stickers,
      extensions: exts,
      commands,
      routines,
      groups,
      syncRuns: runs,
      broadcasts,
      logs,
      changelog,
    });
  } catch (err) {
    console.error("GET /api/overview error:", err);
    return NextResponse.json({ error: "Não foi possível carregar os dados do painel." }, { status: 500 });
  }
}
