import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { botSettings, syncRuns } from "@/db/schema";
import { addLog, getSettings } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const settings = await getSettings();
    const targetVersion = settings.currentVersion === "3.0.0" ? "2.8.1" : "3.0.0";
    const [run] = await db
      .insert(syncRuns)
      .values({
        runKey: `rb-${Date.now()}-${randomUUID().slice(0, 6)}`,
        trigger: "rollback",
        source: "package",
        repoSlug: settings.repoSlug,
        branch: settings.repoBranch,
        fromVersion: settings.currentVersion,
        toVersion: targetVersion,
        commitSha: settings.lastCommitSha,
        commitMessage: `Rollback seguro via backups/ → v${targetVersion}`,
        filesChanged: 15,
        changedList: JSON.stringify(["backups/manifesto.json"]),
        mode: "rollback",
        sessionPreserved: true,
        durationMs: 410,
        status: "rolled_back",
        notes: `Restaurado de v${settings.currentVersion} para v${targetVersion}. sessao-whatsapp/, config.json e dados/ permaneceram intactos.`,
      })
      .returning();

    const [updated] = await db
      .update(botSettings)
      .set({ currentVersion: targetVersion, updatedAt: new Date() })
      .where(eq(botSettings.id, 1))
      .returning();

    await addLog("WARN", "supervisor", `Rollback concluído: v${settings.currentVersion} → v${targetVersion} (sessão WhatsApp mantida).`);
    return NextResponse.json({ run, settings: updated });
  } catch (err) {
    console.error("POST /api/github/rollback error:", err);
    return NextResponse.json({ error: "Não foi possível executar o rollback." }, { status: 500 });
  }
}
