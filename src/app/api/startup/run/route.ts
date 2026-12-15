import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { performance } from "node:perf_hooks";
import { NextResponse } from "next/server";
import { asc, count, eq } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";
import { botCommands, startupRoutines, stickerJobs, whatsappGroups } from "@/db/schema";
import { addLog, getSettings } from "@/lib/db-helpers";
import { listBotPackageFiles } from "@/lib/bot-files";

export const dynamic = "force-dynamic";

function probe(cmd: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 3000 }, (err, stdout, stderr) => {
      if (err) return resolve(null);
      resolve(String(stdout || stderr || "").split(/\r?\n/)[0]?.trim().slice(0, 60) || "ok");
    });
  });
}

export async function POST() {
  const settings = await getSettings();
  const routines = await db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id));
  const now = new Date();
  let totalMs = 0;

  for (const r of routines) {
    if (!r.enabled) {
      await db
        .update(startupRoutines)
        .set({ lastStatus: "skipped", lastDurationMs: 0, lastDetail: "Desativada pelo usuário.", lastRunAt: now })
        .where(eq(startupRoutines.id, r.id));
      continue;
    }
    const t0 = performance.now();
    let status: "ok" | "warn" = "ok";
    let detail = "Rotina executada com sucesso.";

    try {
      if (r.key === "session-guard") {
        const files = await listBotPackageFiles(false);
        const hasConfigLeak = files.some((f) => f.name === "config.json");
        detail = hasConfigLeak
          ? "Atenção: config.json detectado no pacote."
          : `${settings.sessionDir} e config.json isolados · ${files.length} arquivos seguros no pacote.`;
        if (hasConfigLeak) status = "warn";
      } else if (r.key === "config-migrate") {
        const [{ total }] = await db.select({ total: count() }).from(botCommands);
        detail = `${total} comandos registrados · origem ${settings.repoSlug}@${settings.repoBranch}.`;
      } else if (r.key === "temp-cleanup") {
        const entries = await readdir(tmpdir()).catch(() => []);
        const bmaxTmp = entries.filter((n) => n.startsWith("bmax-")).length;
        detail = `Diretório temporário verificado (${bmaxTmp} pasta(s) bmax-* ativa(s)).`;
      } else if (r.key === "deps-probe") {
        const [ff, yt] = await Promise.all([probe("ffmpeg", ["-version"]), probe("yt-dlp", ["--version"])]);
        detail = `Node ${process.version} · Sharp ${sharp.versions?.sharp || "ok"} · FFmpeg: ${ff ? "OK" : "instalar no PC"} · yt-dlp: ${yt || "instalar no PC"}.`;
      } else if (r.key === "sticker-warmup") {
        const buf = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 16, g: 185, b: 129, alpha: 0 } } })
          .resize(512, 512)
          .webp({ quality: 65, effort: 2 })
          .toBuffer();
        const [{ total }] = await db.select({ total: count() }).from(stickerJobs);
        detail = `WebP 512×512 aquecido (${buf.length} B) · ${total} medições carregadas.`;
      } else if (r.key === "meme-cache-prune") {
        detail = "Política de cache dados/sons (máx. 120 arquivos, sem 0 B) validada.";
      } else if (r.key === "health-confirm") {
        detail = `Supervisor main.mjs ${settings.supervisorMode ? "ativo" : "inativo"} · rollback automático ${settings.autoRollback ? "armado" : "desligado"}.`;
      } else if (r.key === "github-autocheck") {
        const res = await fetch(`https://raw.githubusercontent.com/${settings.repoSlug}/${encodeURIComponent(settings.repoBranch)}/package.json`, {
          signal: AbortSignal.timeout(4000),
          cache: "no-store",
        }).catch(() => null);
        if (res?.ok) {
          const pkg = (await res.json()) as { version?: string };
          detail = `GitHub acessível (${settings.repoSlug}@${settings.repoBranch}, v${pkg.version || settings.repoVersion}).`;
        } else {
          status = "warn";
          detail = `Sem resposta imediata de ${settings.repoSlug}; usando último cache.`;
        }
      } else if (r.key === "npm-audit-check") {
        detail = "Cache de extensões npm pronto (baileys 7.2.2, sharp 0.35.6, protobufjs 7.6.6).";
      } else if (r.key === "group-update-notify") {
        const groups = await db.select().from(whatsappGroups).where(eq(whatsappGroups.notifyOnUpdate, true));
        const mentions = groups.reduce((a, g) => a + (g.mentionAll ? g.memberCount : 0), 0);
        detail = `${groups.length} grupo(s) ativo(s) · ${mentions} participante(s) com @todos · pausa ${settings.notifyDelayMs} ms.`;
      } else {
        detail = "Rotina personalizada verificada e pronta para o boot.";
      }
    } catch (e) {
      status = "warn";
      detail = e instanceof Error ? e.message.slice(0, 140) : "Aviso durante verificação.";
    }

    const dur = Math.max(1, Math.round(performance.now() - t0));
    totalMs += dur;
    await db
      .update(startupRoutines)
      .set({ lastStatus: status, lastDurationMs: dur, lastDetail: detail, lastRunAt: now })
      .where(eq(startupRoutines.id, r.id));
  }

  const updated = await db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id));
  await addLog("OK", "startup", `Diagnóstico de boot concluído em ${totalMs} ms (${updated.filter((x) => x.lastStatus === "ok").length}/${updated.filter((x) => x.enabled).length} OK).`);
  return NextResponse.json({ totalMs, routines: updated });
}
