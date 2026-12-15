/**
 * Bmax 2.0 v3.0.0 — Rotinas de inicialização (startup.mjs).
 *
 * Executa tarefas rápidas e seguras ao ligar o núcleo (nucleo.mjs), sem nunca
 * bloquear a conexão do WhatsApp nem apagar sessao-whatsapp/, config.json ou dados/.
 */
import { execFile } from 'node:child_process';
import { access, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import sharp from 'sharp';

function probeCommand(cmd, args, timeout = 5000) {
  return new Promise(resolve => {
    execFile(cmd, args, { timeout, windowsHide: true }, (error, stdout, stderr) => {
      if (error) return resolve({ ok: false, output: '' });
      resolve({ ok: true, output: String(stdout || stderr || '').trim() });
    });
  });
}

async function timedStep(id, label, enabled, fn) {
  if (!enabled) return { id, label, status: 'skipped', durationMs: 0, detail: 'Desativada nas configurações.' };
  const started = performance.now();
  try {
    const detail = await fn();
    return { id, label, status: 'ok', durationMs: Math.max(1, Math.round(performance.now() - started)), detail: String(detail || 'Concluído.') };
  } catch (error) {
    return { id, label, status: 'warn', durationMs: Math.max(1, Math.round(performance.now() - started)), detail: String(error?.message || 'Aviso na rotina.').slice(0, 180) };
  }
}

export async function checkNpmExtensions(baseDir, dataDir) {
  const cachePath = join(dataDir, 'extensoes-cache.json');
  try {
    const cached = JSON.parse(await readFile(cachePath, 'utf8'));
    if (cached?.checkedAt && Date.now() - Date.parse(cached.checkedAt) < 12 * 3600_000) {
      return cached;
    }
  } catch {}
  const pkg = JSON.parse(await readFile(join(baseDir, 'package.json'), 'utf8'));
  const deps = pkg.dependencies || {};
  const items = [];
  for (const [name, spec] of Object.entries(deps)) {
    const current = String(spec).replace(/^[\^~>=< ]+/, '');
    try {
      const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, {
        headers: { Accept: 'application/json', 'User-Agent': 'bmax-startup/3.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const latest = String(json?.version || current);
      items.push({ name, current, latest, outdated: latest !== current });
    } catch {
      items.push({ name, current, latest: null, outdated: false });
    }
  }
  const report = { checkedAt: new Date().toISOString(), items };
  await mkdir(dataDir, { recursive: true }).catch(() => {});
  await writeFile(cachePath, JSON.stringify(report, null, 2), 'utf8').catch(() => {});
  return report;
}

export async function runStartupRoutines({ baseDir, dataDir, settings = {}, onLog = () => {}, loadTimings = null }) {
  const flags = settings.startup && typeof settings.startup === 'object' ? settings.startup : {};
  const isOn = (key, fallback = true) => (flags[key] === undefined ? fallback : flags[key] !== false);
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  const tools = { node: process.version, sharp: sharp.versions?.sharp || 'ok', ffmpeg: null, libwebpAnim: false, libopus: false, ytdlp: null };
  const steps = [];

  // 1) Guardião da sessão WhatsApp (backup preventivo apenas do creds.json válido)
  steps.push(await timedStep('session-guard', 'Proteger sessão WhatsApp', isOn('sessionGuard'), async () => {
    const creds = join(baseDir, 'sessao-whatsapp', 'creds.json');
    const exists = await access(creds).then(() => true, () => false);
    if (!exists) return 'Sem sessão salva ainda (aguardando QR Code).';
    const raw = await readFile(creds, 'utf8');
    JSON.parse(raw); // garante que não está corrompido antes de copiar
    const backupDir = join(baseDir, 'backups');
    await mkdir(backupDir, { recursive: true });
    await copyFile(creds, join(backupDir, 'sessao-creds.bak.json'));
    return `creds.json íntegro (${Math.round(Buffer.byteLength(raw) / 1024)} KB) · cópia preventiva salva.`;
  }));

  // 2) Limpeza de pastas temporárias antigas bmax-*
  steps.push(await timedStep('temp-cleanup', 'Limpar temporários de mídia', isOn('tempCleanup'), async () => {
    const root = tmpdir();
    const entries = await readdir(root).catch(() => []);
    const cutoff = Date.now() - 30 * 60_000;
    let removed = 0;
    for (const name of entries) {
      if (!name.startsWith('bmax-')) continue;
      const full = join(root, name);
      const info = await stat(full).catch(() => null);
      if (info && info.mtimeMs < cutoff) {
        await rm(full, { recursive: true, force: true }).catch(() => {});
        removed += 1;
      }
    }
    return removed ? `${removed} pasta(s) temporária(s) removida(s).` : 'Nenhum temporário órfão encontrado.';
  }));

  // 3) Diagnóstico de extensões do sistema (FFmpeg + codecs + yt-dlp)
  steps.push(await timedStep('deps-probe', 'Verificar FFmpeg, codecs e yt-dlp', isOn('depsProbe'), async () => {
    const ffBin = process.env.FFMPEG_PATH || 'ffmpeg';
    const [ff, enc, yt] = await Promise.all([
      probeCommand(ffBin, ['-version']),
      probeCommand(ffBin, ['-hide_banner', '-encoders']),
      probeCommand(process.env.YTDLP_PATH || 'yt-dlp', ['--version']),
    ]);
    if (ff.ok) {
      const first = ff.output.split(/\r?\n/)[0] || 'instalado';
      const match = first.match(/ffmpeg version\s+([^\s]+)/i);
      tools.ffmpeg = match ? match[1] : 'instalado';
      tools.libwebpAnim = /libwebp_anim/i.test(enc.output);
      tools.libopus = /libopus/i.test(enc.output);
    }
    if (yt.ok) tools.ytdlp = yt.output.split(/\r?\n/)[0].slice(0, 32);
    const parts = [
      `Node ${tools.node}`,
      `Sharp ${tools.sharp}`,
      tools.ffmpeg ? `FFmpeg ${tools.ffmpeg}${tools.libwebpAnim && tools.libopus ? ' (WebP+Opus OK)' : ''}` : 'FFmpeg ausente',
      tools.ytdlp ? `yt-dlp ${tools.ytdlp}` : 'yt-dlp ausente',
    ];
    return parts.join(' · ');
  }));

  // 4) Pré-aquecimento do motor Sharp 512×512 + carga de tempos persistidos
  steps.push(await timedStep('sticker-warmup', 'Pré-aquecer motor 512×512', isOn('stickerWarmup'), async () => {
    await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 16, g: 185, b: 129, alpha: 0 } } })
      .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 60, effort: 2 })
      .toBuffer();
    const loaded = typeof loadTimings === 'function' ? await loadTimings() : 0;
    return `Pipeline 512×512 pronto · ${loaded} tempo(s) de figurinha carregado(s).`;
  }));

  // 5) Higienização do cache de áudios de meme (dados/sons)
  steps.push(await timedStep('meme-cache-prune', 'Validar cache de sons de meme', isOn('memeCachePrune'), async () => {
    const soundsDir = join(dataDir, 'sons');
    const entries = await readdir(soundsDir).catch(() => []);
    let purged = 0;
    for (const name of entries) {
      const full = join(soundsDir, name);
      const info = await stat(full).catch(() => null);
      if (info && info.isFile() && info.size === 0) {
        await rm(full, { force: true }).catch(() => {});
        purged += 1;
      }
    }
    return `${entries.length - purged} som(ns) em cache${purged ? ` · ${purged} arquivo(s) vazio(s) removido(s)` : ''}.`;
  }));

  const report = {
    startedAt,
    totalMs: Math.max(1, Math.round(performance.now() - t0)),
    tools,
    steps,
    extensions: null,
  };

  for (const step of steps) {
    if (step.status === 'skipped') continue;
    onLog({ level: step.status === 'ok' ? 'INFO' : 'WARN', text: `[boot] ${step.label} (${step.durationMs} ms): ${step.detail}` });
  }

  // 6) Checagem de extensões npm em segundo plano (não atrasa o boot)
  if (isOn('npmAuditCheck')) {
    void checkNpmExtensions(baseDir, dataDir).then(ext => {
      report.extensions = ext;
      const outdated = (ext.items || []).filter(item => item.outdated);
      if (outdated.length) {
        onLog({ level: 'INFO', text: `[boot] Extensões com versão mais nova no npm: ${outdated.map(i => `${i.name} ${i.current}→${i.latest}`).join(', ')}.` });
      }
    }).catch(() => {});
  }

  return report;
}
