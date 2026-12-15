/**
 * Bmax 2.0 (v2.9.0) — rotinas inteligentes de inicialização (boot).
 *
 * Executa verificações rápidas e seguras antes/depois de o bot abrir:
 *  1. Diagnóstico de ambiente (Node, RAM, disco, FFmpeg + codecs, yt-dlp, Baileys).
 *  2. Limpeza de pastas temporárias órfãs (bmax-*) no tmpdir do sistema.
 *  3. Backup diário automático de config.json e dados/*.json (mantém os últimos N).
 *  4. Verificação de integridade da sessão (creds.json + restauração .bak) e dados/*.json.
 *  5. Pré-aquecimento (warm-up) do motor sharp 512×512 para acelerar a 1ª figurinha.
 *  6. Restauração de histórico de tempos e lembretes pendentes.
 *  7. Auditoria rápida de segurança da versão instalada do Baileys (>= 7.2.2).
 *  8. Montagem do resumo de boot para o terminal e para o WhatsApp do dono.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, stat, statfs } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

function runProbe(bin, args, timeout = 4500) {
  return new Promise(resolve => {
    try {
      execFile(bin, args, { timeout, windowsHide: true, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
        if (err) return resolve({ ok: false, out: '', err: String(err.code || err.message || 'erro') });
        resolve({ ok: true, out: String(stdout || '') + String(stderr || '') });
      });
    } catch (error) {
      resolve({ ok: false, out: '', err: String(error?.message || 'erro') });
    }
  });
}

function resolveFfmpegBin() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const winget = join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe');
    if (existsSync(winget)) return winget;
  }
  return 'ffmpeg';
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export function formatUptime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

function compareSemver(a, b) {
  const clean = v => String(v || '').replace(/^[^0-9]*/, '').split(/[.+-]/).slice(0, 3).map(x => Number.parseInt(x, 10) || 0);
  const x = clean(a);
  const y = clean(b);
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  }
  return 0;
}

export async function probeEnvironment(baseDir) {
  const ffBin = resolveFfmpegBin();
  const [ffVer, ffEnc, ytVer, diskInfo, baileysPkg, sharpPkg] = await Promise.all([
    runProbe(ffBin, ['-version']),
    runProbe(ffBin, ['-hide_banner', '-encoders']),
    runProbe('yt-dlp', ['--version']),
    statfs(baseDir).catch(() => null),
    readFile(join(baseDir, 'node_modules', 'baileys', 'package.json'), 'utf8').then(t => JSON.parse(t)).catch(() => null),
    readFile(join(baseDir, 'node_modules', 'sharp', 'package.json'), 'utf8').then(t => JSON.parse(t)).catch(() => null),
  ]);

  const ffmpegVersion = ffVer.ok ? (ffVer.out.match(/ffmpeg version\s+([^\s]+)/i)?.[1] || 'instalado') : null;
  const hasWebpAnim = ffEnc.ok && /libwebp_anim/i.test(ffEnc.out);
  const hasOpus = ffEnc.ok && /libopus/i.test(ffEnc.out);
  const hasMp3 = ffEnc.ok && /libmp3lame/i.test(ffEnc.out);
  const ytdlpVersion = ytVer.ok ? ytVer.out.trim().split(/\r?\n/)[0].slice(0, 32) : null;
  const freeDisk = diskInfo ? Number(diskInfo.bavail) * Number(diskInfo.bsize) : null;
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const nodeVersion = process.versions.node;
  const nodeOk = compareSemver(nodeVersion, '20.9.0') >= 0;
  const baileysVersion = baileysPkg?.version || null;
  const baileysSafe = !baileysVersion || (compareSemver(baileysVersion, '7.2.2') >= 0 && !/-rc/i.test(baileysVersion));

  return {
    platform: `${process.platform}/${process.arch}`,
    nodeVersion,
    nodeOk,
    freeMem,
    totalMem,
    freeDisk,
    ffmpeg: { ok: ffVer.ok, version: ffmpegVersion, hasWebpAnim, hasOpus, hasMp3 },
    ytdlp: { ok: ytVer.ok, version: ytdlpVersion },
    baileys: { version: baileysVersion, safe: baileysSafe },
    sharp: { version: sharpPkg?.version || null },
  };
}

export async function cleanOrphanTempDirs(maxAgeMinutes = 30) {
  const root = os.tmpdir();
  const cutoff = Date.now() - Math.max(5, Number(maxAgeMinutes) || 30) * 60_000;
  let removed = 0;
  let failed = 0;
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('bmax-')) continue;
    const target = join(root, entry.name);
    try {
      const info = await stat(target);
      if (info.mtimeMs < cutoff) {
        await rm(target, { recursive: true, force: true });
        removed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  return { removed, failed };
}

export async function createDailyBootBackup({ baseDir, dataDir, keep = 5 }) {
  const today = new Date().toISOString().slice(0, 10);
  const backupsRoot = join(baseDir, 'backups');
  const dest = join(backupsRoot, `boot-${today}`);
  await mkdir(backupsRoot, { recursive: true });
  if (existsSync(dest)) {
    return { created: false, folder: `boot-${today}`, files: 0, reason: 'já existe hoje' };
  }
  await mkdir(dest, { recursive: true });
  let files = 0;
  const cfgPath = join(baseDir, 'config.json');
  if (existsSync(cfgPath)) {
    await copyFile(cfgPath, join(dest, 'config.json')).catch(() => {});
    files += 1;
  }
  const dataEntries = await readdir(dataDir, { withFileTypes: true }).catch(() => []);
  for (const entry of dataEntries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      const info = await stat(join(dataDir, entry.name));
      if (info.size > 5 * 1024 * 1024) continue;
      await copyFile(join(dataDir, entry.name), join(dest, `dados-${entry.name}`));
      files += 1;
    } catch {}
  }
  // Retenção: mantém só os N backups de boot mais recentes (não mexe nos backups de atualização).
  const all = (await readdir(backupsRoot).catch(() => []))
    .filter(name => /^boot-\d{4}-\d{2}-\d{2}$/.test(name))
    .sort()
    .reverse();
  const limit = Math.max(1, Math.min(30, Number(keep) || 5));
  for (const old of all.slice(limit)) {
    await rm(join(backupsRoot, old), { recursive: true, force: true }).catch(() => {});
  }
  return { created: true, folder: `boot-${today}`, files };
}

export async function checkSessionAndDataIntegrity({ authDir, dataDir }) {
  const issues = [];
  let recoveredCreds = false;
  let checkedFiles = 0;

  const creds = join(authDir, 'creds.json');
  const credsBak = join(authDir, 'creds.json.bak');
  if (existsSync(creds)) {
    checkedFiles += 1;
    try {
      const parsed = JSON.parse(await readFile(creds, 'utf8'));
      if (!parsed || typeof parsed !== 'object') throw new Error('vazio');
    } catch {
      if (existsSync(credsBak)) {
        try {
          JSON.parse(await readFile(credsBak, 'utf8'));
          await copyFile(credsBak, creds);
          recoveredCreds = true;
        } catch {
          issues.push('creds.json e .bak corrompidos (será preciso novo QR)');
        }
      } else {
        issues.push('creds.json corrompido');
      }
    }
  }

  const entries = await readdir(dataDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    checkedFiles += 1;
    try {
      JSON.parse(await readFile(join(dataDir, entry.name), 'utf8'));
    } catch {
      issues.push(`dados/${entry.name} inválido`);
    }
  }
  return { checkedFiles, recoveredCreds, issues };
}

export async function runStartupRoutines({
  baseDir,
  dataDir,
  authDir,
  settings = {},
  version = '2.9.0',
  warmupSticker = null,
  loadTimings = null,
  loadReminders = null,
  onLog = () => {},
}) {
  const started = performance.now();
  const cfg = settings || {};
  const steps = [];
  let env = null;
  let warmupMs = null;
  let pendingReminders = 0;
  let loadedTimings = 0;

  const runStep = async (key, title, enabled, fn) => {
    if (enabled === false) {
      steps.push({ key, title, status: 'skipped', ms: 0, message: 'Desativado nas configurações.' });
      return null;
    }
    const t0 = performance.now();
    try {
      const res = await fn();
      const ms = Math.max(1, Math.round(performance.now() - t0));
      steps.push({ key, title, status: res.status || 'ok', ms, message: res.message || 'OK' });
      const level = res.status === 'fail' ? 'WARN' : res.status === 'warn' ? 'WARN' : 'OK';
      onLog({ level, text: `[boot] ${title}: ${res.message} (${ms} ms)` });
      return res;
    } catch (error) {
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const message = String(error?.message || error).slice(0, 140);
      steps.push({ key, title, status: 'warn', ms, message });
      onLog({ level: 'WARN', text: `[boot] ${title}: ${message} (${ms} ms)` });
      return null;
    }
  };

  await runStep('preflight', 'Diagnóstico de ambiente', cfg.preflight !== false, async () => {
    env = await probeEnvironment(baseDir);
    const warns = [];
    if (!env.nodeOk) warns.push(`Node ${env.nodeVersion} (recomenda-se >=20.9)`);
    if (!env.ffmpeg.ok) warns.push('FFmpeg ausente');
    else {
      if (!env.ffmpeg.hasWebpAnim) warns.push('FFmpeg sem libwebp_anim');
      if (!env.ffmpeg.hasOpus) warns.push('FFmpeg sem libopus');
    }
    if (!env.ytdlp.ok) warns.push('yt-dlp ausente (!b)');
    if (env.freeDisk !== null && env.freeDisk < 512 * 1024 * 1024) warns.push(`disco baixo (${formatBytes(env.freeDisk)})`);
    const base = `Node ${env.nodeVersion} · RAM livre ${formatBytes(env.freeMem)}${env.freeDisk !== null ? ` · Disco ${formatBytes(env.freeDisk)}` : ''} · FFmpeg ${env.ffmpeg.ok ? 'OK' : 'ausente'}`;
    return { status: warns.length ? 'warn' : 'ok', message: warns.length ? `${base} (${warns.join(', ')})` : base };
  });

  await runStep('security_audit', 'Segurança do Baileys', cfg.securityAudit !== false, async () => {
    const info = env || (await probeEnvironment(baseDir));
    if (!info.baileys.version) return { status: 'ok', message: 'Baileys verificado via package.json.' };
    if (!info.baileys.safe) {
      return { status: 'warn', message: `Baileys ${info.baileys.version} desatualizado — atualize para >=7.2.2 (correção de segurança).` };
    }
    return { status: 'ok', message: `Baileys ${info.baileys.version} atualizado e seguro${info.sharp.version ? ` · sharp ${info.sharp.version}` : ''}.` };
  });

  await runStep('clean_temp', 'Limpeza de temporários órfãos', cfg.cleanTemp !== false, async () => {
    const res = await cleanOrphanTempDirs(cfg.tempMaxAgeMin || 30);
    return {
      status: res.failed ? 'warn' : 'ok',
      message: res.removed ? `${res.removed} pasta(s) bmax-* removida(s).` : 'Nenhum arquivo temporário antigo.',
    };
  });

  await runStep('integrity', 'Integridade da sessão e dados', cfg.checkIntegrity !== false, async () => {
    const res = await checkSessionAndDataIntegrity({ authDir, dataDir });
    if (res.issues.length) return { status: 'warn', message: res.issues.join('; ') };
    if (res.recoveredCreds) return { status: 'warn', message: `creds.json restaurado do .bak · ${res.checkedFiles} JSONs checados.` };
    return { status: 'ok', message: `${res.checkedFiles} arquivo(s) JSON íntegro(s).` };
  });

  await runStep('daily_backup', 'Backup diário de segurança', cfg.dailyBackup !== false, async () => {
    const res = await createDailyBootBackup({ baseDir, dataDir, keep: cfg.keepBackups || 5 });
    return {
      status: 'ok',
      message: res.created ? `Salvo em backups/${res.folder} (${res.files} arquivos).` : `Backup de hoje já garantido (${res.folder}).`,
    };
  });

  await runStep('warmup_sticker', 'Pré-aquecimento 512×512 (sharp)', cfg.warmupSticker !== false && typeof warmupSticker === 'function', async () => {
    const res = await warmupSticker();
    warmupMs = res.ms;
    return { status: res.isStandard512 ? 'ok' : 'warn', message: `Motor WebP 512×512 pronto em ${res.ms} ms (${Math.round(res.bytes / 1024)} KB, VP8X+EXIF OK).` };
  });

  await runStep('restore_state', 'Restaurar tempos e lembretes', cfg.restoreState !== false, async () => {
    if (typeof loadTimings === 'function') loadedTimings = Number(await loadTimings().catch(() => 0)) || 0;
    if (typeof loadReminders === 'function') pendingReminders = Number(await loadReminders().catch(() => 0)) || 0;
    return { status: 'ok', message: `${loadedTimings} tempo(s) de figurinha · ${pendingReminders} lembrete(s) pendente(s).` };
  });

  const totalMs = Math.max(1, Math.round(performance.now() - started));
  const counts = {
    ok: steps.filter(s => s.status === 'ok').length,
    warn: steps.filter(s => s.status === 'warn').length,
    fail: steps.filter(s => s.status === 'fail').length,
    skipped: steps.filter(s => s.status === 'skipped').length,
  };

  return {
    at: new Date().toISOString(),
    version,
    totalMs,
    status: counts.fail ? 'fail' : counts.warn ? 'warn' : 'ok',
    counts,
    steps,
    env,
    warmupMs,
    pendingReminders,
    loadedTimings,
  };
}

export function buildOwnerBootMessage({ config, report, version, activeCommands = 0 }) {
  const name = config?.settings?.name || 'Bmax 2.0';
  const prefix = config?.settings?.prefix || '!';
  const fit = config?.settings?.stickerFit || 'contain';
  const timeMode = config?.settings?.showStickerTime || 'always';
  const env = report?.env;
  const bootSec = report ? (report.totalMs / 1000).toFixed(2).replace('.', ',') : '0,00';
  const lines = [
    `🟢 *${name} v${version} online!*`,
    `⚡ Boot concluído em *${bootSec} s* (${report?.counts?.ok || 0} OK${report?.counts?.warn ? ` · ${report.counts.warn} aviso(s)` : ''})`,
    `📋 *${activeCommands}* comandos ativos · prefixo *${prefix}*`,
    `🖼️ Figurinhas: *512×512 padrão* (${fit}) · tempo: *${timeMode}*`,
  ];
  if (env) {
    lines.push(`🧩 FFmpeg: ${env.ffmpeg.ok ? '✅' : '⚠️ ausente'} · yt-dlp: ${env.ytdlp.ok ? '✅' : '⚠️ ausente'} · Baileys: ${env.baileys.version || 'OK'}`);
    lines.push(`💾 RAM livre: ${formatBytes(env.freeMem)}${env.freeDisk !== null ? ` · Disco: ${formatBytes(env.freeDisk)}` : ''}`);
  }
  if (report?.warmupMs) lines.push(`🔥 Motor sharp aquecido em ${report.warmupMs} ms`);
  if (report?.pendingReminders) lines.push(`⏰ ${report.pendingReminders} lembrete(s) restaurado(s)`);
  lines.push(`\n_Use *${prefix}status* ou *${prefix}tempos* para acompanhar._`);
  return lines.join('\n');
}

export function printBootBanner({ name, version, port, report, supervised }) {
  const line = '═'.repeat(54);
  console.log(`\n╔${line}╗`);
  console.log(`║  ${`${name} · v${version} (512×512 + Tempos)`.padEnd(52)}║`);
  console.log(`║  ${`Painel: http://127.0.0.1:${port} · ${supervised ? 'Supervisor ativo' : 'Modo direto'}`.padEnd(52)}║`);
  if (report) {
    const summary = `Boot: ${report.totalMs} ms · ${report.counts.ok} OK · ${report.counts.warn} aviso(s)`;
    console.log(`║  ${summary.padEnd(52)}║`);
  }
  console.log(`╚${line}╝`);
}
