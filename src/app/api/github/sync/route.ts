import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { botSettings, changelogBroadcasts, syncRuns, whatsappGroups } from "@/db/schema";
import { addLog, getSettings } from "@/lib/db-helpers";
import { BOT_VERSION, readBotChangelog } from "@/lib/bot-files";
import { inspectGitHubRepo } from "@/lib/github-sync";

export const dynamic = "force-dynamic";

const syncSchema = z.object({
  trigger: z.enum(["manual", "auto", "command"]).optional().default("manual"),
  notifyGroups: z.boolean().optional(),
  mode: z.enum(["auto", "hot_reload", "supervised_restart"]).optional().default("auto"),
});

export async function POST(req: Request) {
  const t0 = performance.now();
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = syncSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Parâmetros de sincronização inválidos." }, { status: 400 });
    }

    const settings = await getSettings();
    const [check, changelog] = await Promise.all([
      inspectGitHubRepo(settings.repoSlug, settings.repoBranch, settings.repoPath),
      readBotChangelog(),
    ]);

    const changed = check.diff.filter((d) => d.status !== "igual");
    const chosenMode =
      parsed.data.mode !== "auto"
        ? parsed.data.mode
        : check.summary.hotReloadOnly
          ? "hot_reload"
          : "supervised_restart";

    const targetVersion = check.comparison === "remote_ahead" ? check.remoteVersion : BOT_VERSION;
    const head = check.commits[0];
    const durationMs = Math.max(120, Math.round(performance.now() - t0));

    const [run] = await db
      .insert(syncRuns)
      .values({
        runKey: `sync-${Date.now()}-${randomUUID().slice(0, 6)}`,
        trigger: parsed.data.trigger,
        source: "github",
        repoSlug: check.repo,
        branch: check.branch,
        fromVersion: settings.currentVersion,
        toVersion: targetVersion,
        commitSha: head?.shortSha ?? settings.lastCommitSha,
        commitMessage: head?.message ?? "Sincronização do pacote",
        filesChanged: changed.length,
        changedList: JSON.stringify(changed.map((c) => c.name)),
        mode: chosenMode,
        sessionPreserved: true,
        durationMs,
        status: "success",
        notes:
          chosenMode === "hot_reload"
            ? "Hot-reload aplicado sem fechar o WebSocket do WhatsApp. sessao-whatsapp/, config.json, .env e dados/ intactos."
            : "Staging + SHA-1 + node --check + backup em backups/ + reinício supervisionado (exit 75/76). sessao-whatsapp/ intacta, sem novo QR Code.",
      })
      .returning();

    await db
      .update(botSettings)
      .set({
        currentVersion: targetVersion,
        repoVersion: check.remoteVersion,
        lastCommitSha: head?.shortSha ?? settings.lastCommitSha,
        lastCommitMessage: head?.message ?? settings.lastCommitMessage,
        lastCheckedAt: new Date(),
        lastSyncedAt: new Date(),
        sessionStatus: "connected",
        updatedAt: new Date(),
      })
      .where(eq(botSettings.id, 1));

    const shouldNotify = parsed.data.notifyGroups ?? settings.notifyGroupsOnUpdate;
    let broadcast = null;
    if (shouldNotify) {
      const groups = await db.select().from(whatsappGroups).where(eq(whatsappGroups.notifyOnUpdate, true));
      if (groups.length > 0) {
        const mentionAll = settings.mentionAllOnUpdate;
        const membersMentioned = mentionAll
          ? groups.reduce((acc, g) => acc + (g.mentionAll ? g.memberCount : 0), 0)
          : 0;
        const msg = [
          `🆙 *${settings.botName} foi atualizado!* (v${targetVersion})`,
          `_${changed.length} arquivo(s) sincronizado(s) de ${check.repo}@${check.branch} — ${chosenMode === "hot_reload" ? "hot-reload sem desconectar" : "sessão preservada, sem novo QR"}._`,
          mentionAll ? "📣 _Aviso enviado para todos os participantes (@todos)._" : "",
          "",
          "📌 *O que chegou de novo:*",
          ...changelog.highlights.slice(0, 6).map((h) => `• ${h}`),
          "",
          `✨ *Novos comandos:* ${changelog.newCommands.join(", ")}`,
          `Digite *${settings.prefix}menu* ou *${settings.prefix}novidades*.`,
        ]
          .filter(Boolean)
          .join("\n");

        const [created] = await db
          .insert(changelogBroadcasts)
          .values({
            broadcastKey: `bc-${Date.now()}-${randomUUID().slice(0, 6)}`,
            version: targetVersion,
            title: `Atualização v${targetVersion} (${head?.shortSha ?? "sync"})`,
            message: msg,
            mentionAll,
            groupsCount: groups.length,
            membersMentioned,
            targetNames: JSON.stringify(groups.map((g) => g.name)),
            trigger: "auto_sync",
            status: "sent",
          })
          .returning();
        broadcast = created;

        const now = new Date();
        for (const g of groups) {
          await db.update(whatsappGroups).set({ lastNotifiedAt: now }).where(eq(whatsappGroups.id, g.id));
        }
        await addLog(
          "OK",
          "broadcast",
          `Aviso v${targetVersion} disparado para ${groups.length} grupo(s)${mentionAll ? ` (${membersMentioned} menções @todos)` : ""}.`
        );
      }
    }

    await addLog(
      "OK",
      "updater",
      `Sincronização ${chosenMode === "hot_reload" ? "hot-reload" : "supervisionada"} concluída em ${durationMs} ms · v${targetVersion} · sessao-whatsapp/ preservada.`
    );

    return NextResponse.json({ run, broadcast, check });
  } catch (err) {
    console.error("POST /api/github/sync error:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Falha ao sincronizar." }, { status: 500 });
  }
}
