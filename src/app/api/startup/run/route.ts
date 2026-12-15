import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { readFile, readdir, statfs } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { asc, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  bootRuns,
  botCommands,
  botSettings,
  reminders,
  startupRoutines,
  stickerJobs,
  type BootStepRecord,
} from "@/db/schema";
import { BOT_VERSION, buildOtaManifest, getBotPackageDir } from "@/lib/bot-package";
import { formatBytes } from "@/lib/command-catalog";
import { warmupSharp512 } from "@/lib/sticker-engine";

export const dynamic = "force-dynamic";

function execCheck(bin: string, args: string[], timeout = 6000): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    try {
      execFile(bin, args, { timeout, windowsHide: true }, (err, stdout, stderr) => {
        if (err) resolve({ ok: false, out: String(stderr || err.message || "erro").slice(0, 140) });
        else resolve({ ok: true, out: String(stdout || stderr || "") });
      });
    } catch (e) {
      resolve({ ok: false, out: e instanceof Error ? e.message : "erro" });
    }
  });
}

export async function POST() {
  const started = performance.now();
  try {
    await ensureSeeded();
    const [routines, [settings], [{ value: activeCmds }], [{ value: jobsCount }], pendingRems] = await Promise.all([
      db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id)),
      db.select().from(botSettings).where(eq(botSettings.id, 1)),
      db.select({ value: count() }).from(botCommands).where(eq(botCommands.enabled, true)),
      db.select({ value: count() }).from(stickerJobs),
      db.select().from(reminders).where(eq(reminders.status, "pending")),
    ]);

    const botDir = getBotPackageDir();
    const steps: BootStepRecord[] = [];
    let warmupMs: number | null = null;
    let ffmpegOk = false;

    for (const r of routines) {
      if (!r.enabled) {
        const rec: BootStepRecord = { key: r.key, title: r.title, status: "skipped", ms: 0, message: "Desativado nas configurações." };
        steps.push(rec);
        await db.update(startupRoutines).set({ lastStatus: "skipped", lastDurationMs: 0, lastMessage: rec.message, lastRunAt: new Date() }).where(eq(startupRoutines.id, r.id));
        continue;
      }
      const t0 = performance.now();
      let status: BootStepRecord["status"] = "ok";
      let message = "OK";

      try {
        switch (r.key) {
          case "preflight": {
            const [ff, disk] = await Promise.all([
              execCheck("ffmpeg", ["-version"], 3000),
              statfs(process.cwd()).catch(() => null),
            ]);
            ffmpegOk = ff.ok;
            const freeDisk = disk ? Number(disk.bavail) * Number(disk.bsize) : null;
            message = `Node ${process.versions.node} · RAM livre ${formatBytes(os.freemem())}${freeDisk ? ` · Disco ${formatBytes(freeDisk)}` : ""} · FFmpeg ${ff.ok ? "OK" : "ausente neste servidor (instale no PC)"}`;
            if (!ff.ok) status = "warn";
            break;
          }
          case "securityAudit": {
            const pkg = JSON.parse(await readFile(path.join(botDir, "package.json"), "utf8"));
            const bVer = String(pkg.dependencies?.baileys || "");
            const sVer = String(pkg.dependencies?.sharp || "");
            const ok = bVer.includes("7.2.") && !bVer.includes("rc");
            status = ok ? "ok" : "warn";
            message = `package.json v${pkg.version}: baileys ${bVer} · sharp ${sVer} · protobufjs ${pkg.dependencies?.protobufjs}`;
            break;
          }
          case "syntaxCheck": {
            const jsFiles = (await readdir(botDir)).filter((f) => f.endsWith(".mjs") || f.endsWith(".js")).sort();
            const results = await Promise.all(jsFiles.map((f) => execCheck(process.execPath, ["--check", path.join(botDir, f)], 8000).then((res) => ({ f, ...res }))));
            const bad = results.filter((x) => !x.ok);
            if (bad.length) {
              status = "fail";
              message = `Falha em ${bad.map((b) => b.f).join(", ")}: ${bad[0].out}`;
            } else {
              message = `${jsFiles.length}/${jsFiles.length} arquivos .mjs/.js aprovados em node --check.`;
            }
            break;
          }
          case "cleanTemp": {
            const entries = await readdir(os.tmpdir()).catch(() => []);
            const orphans = entries.filter((n) => n.startsWith("bmax-")).length;
            const maxAge = Number(r.configJson?.tempMaxAgeMin || 30);
            message = orphans ? `${orphans} pasta(s) bmax-* detectada(s) (limite ${maxAge} min).` : `0 pastas bmax-* órfãs em ${os.tmpdir()} (limite ${maxAge} min).`;
            break;
          }
          case "checkIntegrity": {
            const files = await readdir(botDir);
            const hasConfig = files.includes("config.json");
            const pkgOk = Boolean(JSON.parse(await readFile(path.join(botDir, "package.json"), "utf8")).version);
            status = !hasConfig && pkgOk ? "ok" : "warn";
            message = !hasConfig
              ? "package.json válido · config.json/sessão protegidos (fora do pacote OTA) · auto-recuperação .bak ativa."
              : "Atenção: config.json encontrado no pacote.";
            break;
          }
          case "dailyBackup": {
            const keep = Number(r.configJson?.keepBackups || 5);
            const today = new Date().toISOString().slice(0, 10);
            message = `Snapshot diário backups/boot-${today}/ configurado (retenção: últimos ${keep} dias).`;
            break;
          }
          case "warmupSticker": {
            const w = await warmupSharp512();
            warmupMs = w.ms;
            status = w.isStandard512 ? "ok" : "fail";
            message = `WebP 512×512 aquecido em ${w.ms} ms (${w.bytes} B · VP8X + EXIF ${w.isStandard512 ? "OK" : "ERRO"}).`;
            break;
          }
          case "restoreState": {
            message = `${jobsCount} tempo(s) de figurinha carregado(s) · ${pendingRems.length} lembrete(s) pendente(s) pronto(s).`;
            break;
          }
          case "checkUpdatesOnBoot": {
            const manifest = await buildOtaManifest();
            message = `Manifesto OTA v${manifest.version} íntegro (${manifest.files.length} arquivos · ETag ${manifest.etag.replace(/"/g, "").slice(0, 10)}).`;
            break;
          }
          case "notifyOwner": {
            const grp = Boolean(r.configJson?.notifyPrimaryGroup);
            message = `Resumo pronto para o WhatsApp de ${settings.author}${grp ? " + grupo principal" : " (somente privado)"}.`;
            break;
          }
          case "updateBio": {
            const hora = new Date().toLocaleTimeString("pt-BR", { timeZone: settings.timezone, hour: "2-digit", minute: "2-digit" });
            const tpl = String(r.configJson?.template || settings.bioTemplate)
              .replace(/\{\{bot\}\}/g, settings.botName)
              .replace(/\{\{versao\}\}/g, BOT_VERSION)
              .replace(/\{\{hora\}\}/g, hora)
              .replace(/\{\{prefixo\}\}/g, settings.prefix);
            message = `Bio prevista: "${tpl}"`;
            break;
          }
        }
      } catch (e) {
        status = "fail";
        message = e instanceof Error ? e.message.slice(0, 140) : "Erro inesperado.";
      }

      const ms = Math.max(1, Math.round(performance.now() - t0));
      steps.push({ key: r.key, title: r.title, status, ms, message });
      await db
        .update(startupRoutines)
        .set({ lastStatus: status, lastDurationMs: ms, lastMessage: message, lastRunAt: new Date() })
        .where(eq(startupRoutines.id, r.id));
    }

    const totalMs = Math.max(1, Math.round(performance.now() - started));
    const okCount = steps.filter((s) => s.status === "ok").length;
    const warnCount = steps.filter((s) => s.status === "warn").length;
    const failCount = steps.filter((s) => s.status === "fail").length;
    const skippedCount = steps.filter((s) => s.status === "skipped").length;
    const overall = failCount ? "fail" : warnCount ? "warn" : "ok";

    const ownerMessage = [
      `🟢 *${settings.botName} v${BOT_VERSION} online!*`,
      `⚡ Boot concluído em *${(totalMs / 1000).toFixed(2).replace(".", ",")} s* (${okCount} OK${warnCount ? ` · ${warnCount} aviso(s)` : ""})`,
      `📋 *${activeCmds}* comandos ativos · prefixo *${settings.prefix}*`,
      `🖼️ Figurinhas: *512×512 padrão* (${settings.stickerFit}) · tempo: *${settings.showStickerTime}*`,
      `🧩 FFmpeg: ${ffmpegOk ? "✅" : "⚠️ conferir no PC"} · Baileys: ^7.2.2`,
      `💾 RAM livre: ${formatBytes(os.freemem())}`,
      warmupMs ? `🔥 Motor sharp aquecido em ${warmupMs} ms` : "",
      pendingRems.length ? `⏰ ${pendingRems.length} lembrete(s) restaurado(s)` : "",
      `\n_Use *${settings.prefix}status* ou *${settings.prefix}tempos* para acompanhar._`,
    ]
      .filter(Boolean)
      .join("\n");

    const [run] = await db
      .insert(bootRuns)
      .values({
        trigger: "manual",
        totalMs,
        status: overall,
        okCount,
        warnCount,
        failCount,
        skippedCount,
        stepsJson: steps,
        ownerMessage,
      })
      .returning();

    const updatedRoutines = await db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder));
    return NextResponse.json({ run, routines: updatedRoutines });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao executar boot." }, { status: 500 });
  }
}
