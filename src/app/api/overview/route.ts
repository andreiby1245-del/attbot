import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  botCommands,
  botSettings,
  bootRuns,
  dependencyChecks,
  reminders,
  startupRoutines,
  stickerJobs,
} from "@/db/schema";
import { computeTimingSummary } from "@/lib/timing-stats";
import { listBotPackageFiles, BOT_VERSION, BASE_REPO_VERSION, BASE_COMMIT, BASE_REPO } from "@/lib/bot-package";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeeded();
    const [settingsRows, jobs, commands, routines, latestBoot, deps, pendingReminders, files] = await Promise.all([
      db.select().from(botSettings).where(eq(botSettings.id, 1)),
      db.select().from(stickerJobs).orderBy(desc(stickerJobs.createdAt), desc(stickerJobs.id)).limit(120),
      db.select().from(botCommands).orderBy(asc(botCommands.sortOrder), asc(botCommands.name)),
      db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder)),
      db.select().from(bootRuns).orderBy(desc(bootRuns.createdAt), desc(bootRuns.id)).limit(1),
      db.select().from(dependencyChecks).orderBy(asc(dependencyChecks.id)),
      db.select().from(reminders).where(eq(reminders.status, "pending")).orderBy(asc(reminders.dueAt)),
      listBotPackageFiles(),
    ]);

    const stats = computeTimingSummary(jobs);
    const modifiedFiles = files.filter((f) => f.status === "modified").length;
    const newFiles = files.filter((f) => f.status === "new").length;
    const otaFiles = files.filter((f) => f.otaEligible).length;

    return NextResponse.json({
      settings: settingsRows[0],
      release: {
        repo: BASE_REPO,
        baseCommit: BASE_COMMIT,
        fromVersion: BASE_REPO_VERSION,
        toVersion: BOT_VERSION,
        totalFiles: files.length,
        otaFiles,
        modifiedFiles,
        newFiles,
      },
      timings: stats,
      recentStickers: jobs.slice(0, 8),
      commandsSummary: {
        total: commands.length,
        enabled: commands.filter((c) => c.enabled).length,
        newCount: commands.filter((c) => c.isNew).length,
        customCount: commands.filter((c) => c.isCustom).length,
      },
      startupSummary: {
        total: routines.length,
        enabled: routines.filter((r) => r.enabled).length,
        latestBoot: latestBoot[0] || null,
        pendingReminders: pendingReminders.length,
      },
      dependenciesSummary: {
        total: deps.length,
        updated: deps.filter((d) => d.status === "updated").length,
        critical: deps.filter((d) => d.severity === "critical").length,
        items: deps,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao carregar visão geral." }, { status: 500 });
  }
}
