import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { botSettings } from "@/db/schema";
import { addLog, getSettings } from "@/lib/db-helpers";
import { inspectGitHubRepo } from "@/lib/github-sync";

export const dynamic = "force-dynamic";

async function handleCheck() {
  const settings = await getSettings();
  const result = await inspectGitHubRepo(settings.repoSlug, settings.repoBranch, settings.repoPath);
  const head = result.commits[0];

  await db
    .update(botSettings)
    .set({
      repoVersion: result.remoteVersion,
      lastCommitSha: head?.shortSha ?? settings.lastCommitSha,
      lastCommitMessage: head?.message ?? settings.lastCommitMessage,
      lastCommitAt: head?.date ? new Date(head.date) : settings.lastCommitAt,
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(botSettings.id, 1));

  await addLog(
    result.live ? "SYNC" : "WARN",
    "github",
    result.live
      ? `GitHub ${result.repo}@${result.branch} verificado (v${result.remoteVersion}, commit ${head?.shortSha ?? "—"}) · ${result.summary.newInPackage} novo(s), ${result.summary.modified} alterado(s) no pacote v${result.packageVersion}.`
      : result.warning || "Verificação do GitHub concluída com snapshot local."
  );

  return NextResponse.json(result);
}

export async function GET() {
  try {
    return await handleCheck();
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Falha ao consultar GitHub." }, { status: 400 });
  }
}

export async function POST() {
  try {
    return await handleCheck();
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Falha ao consultar GitHub." }, { status: 400 });
  }
}
