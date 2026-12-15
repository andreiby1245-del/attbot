import { readFile } from "node:fs/promises";
import { count } from "drizzle-orm";
import { db } from "./index";
import {
  botCommands,
  botSettings,
  bootRuns,
  dependencyChecks,
  reminders,
  startupRoutines,
  stickerJobs,
} from "./schema";
import { SEED_COMMANDS, SEED_DEPENDENCIES, SEED_STARTUP_ROUTINES } from "@/lib/command-catalog";
import {
  getSampleFilePath,
  processImageSticker,
  processQuoteSticker,
  processTextSticker,
  type ProcessedStickerResult,
} from "@/lib/sticker-engine";

const globalForSeed = globalThis as typeof globalThis & {
  __bmaxSeedPromise?: Promise<void> | null;
  __bmaxSeeded?: boolean;
};

function toJobRow(command: string, label: string, sourceKind: string, res: ProcessedStickerResult) {
  return {
    command,
    label,
    sourceKind,
    inputWidth: res.inputWidth,
    inputHeight: res.inputHeight,
    inputBytes: res.inputBytes,
    inputFormat: res.inputFormat,
    outputWidth: res.inspection.width || 512,
    outputHeight: res.inspection.height || 512,
    outputBytes: res.inspection.bytes,
    fitMode: res.fitMode,
    safeMargin: res.safeMargin,
    qualityUsed: res.qualityUsed,
    isStandard512: res.inspection.isStandard512,
    hasVp8x: res.inspection.hasVp8x,
    hasExif: res.inspection.hasExif,
    hasAlpha: res.inspection.hasAlpha,
    isAnimated: res.inspection.isAnimated,
    withinLimit: res.inspection.withinLimit,
    decodeMs: res.timings.decodeMs,
    resizeMs: res.timings.resizeMs,
    overlayMs: res.timings.overlayMs,
    encodeMs: res.timings.encodeMs,
    exifMs: res.timings.exifMs,
    totalMs: res.timings.totalMs,
    packName: res.inspection.packName || "Bmax 2.0",
    author: res.inspection.author || "Andrey",
    previewDataUrl: res.dataUrl,
  };
}

async function runSeed() {
  // 1. Settings singleton
  await db
    .insert(botSettings)
    .values({ id: 1 })
    .onConflictDoNothing({ target: botSettings.id });

  // 2. Commands (49 = 29 originais + 20 novos v2.9.0)
  const [{ value: cmdCount }] = await db.select({ value: count() }).from(botCommands);
  if (cmdCount === 0) {
    await db
      .insert(botCommands)
      .values(
        SEED_COMMANDS.map((c, idx) => ({
          name: c.name,
          aliases: c.aliases,
          module: c.module,
          description: c.description,
          usage: c.usage,
          response: c.response,
          cooldownSec: c.cooldownSec,
          enabled: true,
          isNew: c.isNew,
          isCustom: false,
          adminOnly: Boolean(c.adminOnly),
          sinceVersion: c.sinceVersion,
          sortOrder: idx + 1,
        }))
      )
      .onConflictDoNothing({ target: botCommands.name });
  }

  // 3. Startup routines
  const [{ value: routineCount }] = await db.select({ value: count() }).from(startupRoutines);
  if (routineCount === 0) {
    await db
      .insert(startupRoutines)
      .values(
        SEED_STARTUP_ROUTINES.map((r) => ({
          key: r.key,
          title: r.title,
          description: r.description,
          category: r.category,
          enabled: r.enabled,
          sortOrder: r.sortOrder,
          configJson: r.configJson,
          lastStatus: r.enabled ? "ok" : "skipped",
          lastDurationMs: r.enabled ? 18 + r.sortOrder * 9 : 0,
          lastMessage: r.enabled ? "Pronto para rodar na inicialização (v2.9.0)." : "Desativado por padrão.",
        }))
      )
      .onConflictDoNothing({ target: startupRoutines.key });
  }

  // 4. Dependencies
  const [{ value: depCount }] = await db.select({ value: count() }).from(dependencyChecks);
  if (depCount === 0) {
    await db
      .insert(dependencyChecks)
      .values(SEED_DEPENDENCIES)
      .onConflictDoNothing({ target: dependencyChecks.packageName });
  }

  // 5. Sample reminders
  const [{ value: remCount }] = await db.select({ value: count() }).from(reminders);
  if (remCount === 0) {
    const now = Date.now();
    await db.insert(reminders).values([
      { message: "Subir Bmax 2.0 v2.9.0 para andreiby1245-del/attbot", delayLabel: "2h", dueAt: new Date(now + 2 * 3600_000), status: "pending" },
      { message: "Testar !tempos e !fc no grupo principal", delayLabel: "45m", dueAt: new Date(now + 45 * 60_000), status: "pending" },
    ]);
  }

  // 6. Real measured 512×512 sticker jobs (generated with sharp right now!)
  const [{ value: jobCount }] = await db.select({ value: count() }).from(stickerJobs);
  if (jobCount === 0) {
    const capPath = getSampleFilePath("capivara-16x9");
    const catPath = getSampleFilePath("gato-9x16");
    const miniPath = getSampleFilePath("bmax-mini-180");
    if (capPath && catPath && miniPath) {
      const [capBuf, catBuf, miniBuf] = await Promise.all([
        readFile(capPath.filePath),
        readFile(catPath.filePath),
        readFile(miniPath.filePath),
      ]);
      const r1 = await processImageSticker(capBuf, { fit: "contain", packName: "Bmax 2.0", author: "Andrey" });
      const r2 = await processImageSticker(capBuf, { fit: "cover", packName: "Bmax 2.0", author: "Andrey" });
      const r3 = await processImageSticker(catBuf, { fit: "circle", packName: "Bmax 2.0", author: "Andrey" });
      const r4 = await processImageSticker(catBuf, { fit: "rounded", safeMargin: true, packName: "Bmax 2.0", author: "Andrey" });
      const r5 = await processImageSticker(miniBuf, { fit: "contain", packName: "Bmax 2.0", author: "Andrey" });
      const r6 = await processImageSticker(capBuf, { fit: "cover", memeTop: "QUANDO A FIGURINHA", memeBottom: "SAI 512×512 NA HORA", packName: "Bmax 2.0", author: "Andrey" });
      const r7 = await processTextSticker({ text: "Bmax 2.0 v2.9 online!", theme: "bmax", packName: "Bmax 2.0", author: "Andrey" });
      const r8 = await processQuoteSticker({ text: "Agora todas saem 512×512 e com o tempo certinho!", quoteAuthor: "Andrey", packName: "Bmax 2.0", author: "Andrey" });

      await db.insert(stickerJobs).values([
        toJobRow("!f", "Capivara 16:9 → inteira", "sample", r1),
        toJobRow("!fc", "Capivara 16:9 → cheia", "sample", r2),
        toJobRow("!fr", "Gato 9:16 → redonda", "sample", r3),
        toJobRow("!f", "Gato 9:16 → arredondada + 16px", "sample", r4),
        toJobRow("!roubar", "Mascote 180px → upscale 512", "sample", r5),
        toJobRow("!meme", "Meme Capivara 512×512", "meme", r6),
        toJobRow("!ft", "Texto Bmax v2.9", "text", r7),
        toJobRow("!qc", "Citação Andrey", "quote", r8),
      ]);
    }
  }

  // 7. Initial boot run snapshot
  const [{ value: bootCount }] = await db.select({ value: count() }).from(bootRuns);
  if (bootCount === 0) {
    await db.insert(bootRuns).values({
      trigger: "seed",
      totalMs: 412,
      status: "ok",
      okCount: 10,
      warnCount: 0,
      failCount: 0,
      skippedCount: 1,
      stepsJson: [
        { key: "preflight", title: "Diagnóstico de ambiente (Preflight)", status: "ok", ms: 42, message: `Node ${process.versions.node} · pronto para Bmax 2.0 v2.9.0` },
        { key: "securityAudit", title: "Auditoria de segurança do Baileys", status: "ok", ms: 8, message: "Pacote v2.9.0 configurado com baileys ^7.2.2 e sharp ^0.35.6." },
        { key: "syntaxCheck", title: "Validação de sintaxe & SHA do pacote", status: "ok", ms: 265, message: "30/30 arquivos .mjs/.js aprovados no node --check." },
        { key: "cleanTemp", title: "Limpeza de temporários órfãos (bmax-*)", status: "ok", ms: 12, message: "Nenhuma pasta temporária órfã encontrada." },
        { key: "checkIntegrity", title: "Integridade da sessão & dados (.bak)", status: "ok", ms: 14, message: "Manifesto e JSONs íntegros (config.json protegido)." },
        { key: "dailyBackup", title: "Backup diário automático no boot", status: "ok", ms: 11, message: "Política ativa: manter últimos 5 backups diários." },
        { key: "warmupSticker", title: "Pré-aquecimento do motor 512×512 (sharp)", status: "ok", ms: 34, message: "Motor WebP 512×512 pronto (VP8X + EXIF verificados)." },
        { key: "restoreState", title: "Restaurar tempos e lembretes pendentes", status: "ok", ms: 10, message: "8 tempos registrados · 2 lembretes pendentes." },
        { key: "checkUpdatesOnBoot", title: "Checar atualizações ao iniciar", status: "ok", ms: 9, message: "Origem OTA /api/update pronta na v2.9.0." },
        { key: "notifyOwner", title: "Resumo de boot no WhatsApp do dono", status: "ok", ms: 7, message: "Mensagem de inicialização pronta para envio ao conectar." },
        { key: "updateBio", title: "Atualizar recado (bio) com hora online", status: "skipped", ms: 0, message: "Desativado por padrão." },
      ],
      ownerMessage:
        "🟢 *Bmax 2.0 v2.9.0 online!*\n⚡ Boot concluído em *0,41 s* (10 OK)\n📋 *49* comandos ativos · prefixo *!*\n🖼️ Figurinhas: *512×512 padrão* (contain) · tempo: *always*\n🔥 Motor sharp aquecido em 34 ms\n⏰ 2 lembrete(s) restaurado(s)",
    });
  }

  globalForSeed.__bmaxSeeded = true;
}

export async function ensureSeeded(): Promise<void> {
  if (globalForSeed.__bmaxSeeded) return;
  if (!globalForSeed.__bmaxSeedPromise) {
    globalForSeed.__bmaxSeedPromise = runSeed().catch((err) => {
      globalForSeed.__bmaxSeedPromise = null;
      throw err;
    });
  }
  return globalForSeed.__bmaxSeedPromise;
}
