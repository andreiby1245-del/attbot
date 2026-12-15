/**
 * Bmax 2.0 v3.1.0 — Rotinas de inicialização (startup.mjs).
 *
 * 12 rotinas rápidas (<2s total) executadas ao ligar o núcleo, sem bloquear a
 * conexão do WhatsApp e sem apagar sessao-whatsapp/, config.json ou dados/.
 * Timeouts curtos + checagem npm em segundo plano (cache 12h).
 */
import { execFile } from 'node:child_process';
import { access, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import sharp from 'sharp';

function probeCommand(cmd, args, timeout = 2500) {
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
        headers: { Accept: 'application/json', 'User-Agent': 'bmax-startup/3.1' },
        signal: AbortSignal.timeout(5000),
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

export async function runStartupRoutines({ baseDir, dataDir, settings = {}, onLog = () => {}, loadTimings = null, pruneTimings = null }) {
  const flags = settings.startup && typeof settings.startup === 'object' ? settings.startup : {};
  const isOn = (key, fallback = true) => (flags[key] === undefined ? fallback : flags[key] !== false);
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  const tools = { node: process.version, sharp: sharp.versions?.sharp || 'ok', ffmpeg: null, libwebpAnim: false, libopus: false, ytdlp: null };
  const steps = [];

  // 1) Guardião da sessão WhatsApp
  steps.push(await timedStep('session-guard', 'Proteger sessão WhatsApp', isOn('sessionGuard'), async () => {
    const creds = join(baseDir, 'sessao-whatsapp', 'creds.json');
    const exists = await access(creds).then(() => true, () => false);
    if (!exists) return 'Sem sessão salva ainda (aguardando QR Code).';
    const raw = await readFile(creds, 'utf8');
    JSON.parse(raw);
    await mkdir(join(baseDir, 'backups'), { recursive: true });
    await copyFile(creds, join(baseDir, 'backups', 'sessao-creds.bak.json'));
    return `creds.json íntegro (${Math.round(Buffer.byteLength(raw) / 1024)} KB) · cópia preventiva salva.`;
  }));

  // 2) Migração + backup do config.json
  steps.push(await timedStep('config-migrate', 'Conferir config + backup', isOn('configMigrate'), async () => {
    const raw = await readFile(join(baseDir, 'config.json'), 'utf8');
    const cfg = JSON.parse(raw);
    const cmds = Array.isArray(cfg.commands) ? cfg.commands.length : 0;
    const repo = cfg.settings?.update?.repo || 'andreiby1245-del/attbot';
    await mkdir(join(baseDir, 'backups'), { recursive: true }).catch(() => {});
    await copyFile(join(baseDir, 'config.json'), join(baseDir, 'backups', 'config.bak.json')).catch(() => {});
    return `${cmds} comando(s) · origem ${repo} · backup config.bak.json atualizado.`;
  }));

  // 3) Limpeza de temporários bmax-*
  steps.push(await timedStep('temp-cleanup', 'Limpar temporários de mídia', isOn('tempCleanup'), async () => {
    const entries = await readdir(tmpdir()).catch(() => []);
    const cutoff = Date.now() - 30 * 60_000;
    let removed = 0;
    for (const name of entries) {
      if (!name.startsWith('bmax-')) continue;
      const info = await stat(join(tmpdir(), name)).catch(() => null);
      if (info && info.mtimeMs < cutoff) {
        await rm(join(tmpdir(), name), { recursive: true, force: true }).catch(() => {});
        removed += 1;
      }
    }
    return removed ? `${removed} pasta(s) temporária(s) removida(s).` : 'Nenhum temporário órfão encontrado.';
  }));

  // 4) Diagnóstico FFmpeg/codecs/yt-dlp (paralelo, timeout curto)
  steps.push(await timedStep('deps-probe', 'Verificar FFmpeg, codecs e yt-dlp', isOn('depsProbe'), async () => {
    const ffBin = process.env.FFMPEG_PATH || 'ffmpeg';
    const [ff, enc, yt] = await Promise.all([
      probeCommand(ffBin, ['-version'], 2500),
      probeCommand(ffBin, ['-hide_banner', '-encoders'], 2500),
      probeCommand(process.env.YTDLP_PATH || 'yt-dlp', ['--version'], 2000),
    ]);
    if (ff.ok) {
      const first = ff.output.split(/\r?\n/)[0] || 'instalado';
      const match = first.match(/ffmpeg version\s+([^\s]+)/i);
      tools.ffmpeg = match ? match[1] : 'instalado';
      tools.libwebpAnim = /libwebp_anim/i.test(enc.output);
      tools.libopus = /libopus/i.test(enc.output);
    }
    if (yt.ok) tools.ytdlp = yt.output.split(/\r?\n/)[0].slice(0, 32);
    return [
      `Node ${tools.node}`,
      `Sharp ${tools.sharp}`,
      tools.ffmpeg ? `FFmpeg ${tools.ffmpeg}${tools.libwebpAnim && tools.libopus ? ' (WebP+Opus OK)' : ''}` : 'FFmpeg ausente',
      tools.ytdlp ? `yt-dlp ${tools.ytdlp}` : 'yt-dlp ausente',
    ].join(' · ');
  }));

  // 5) Pré-aquecimento Sharp 512×512 (leve)
  steps.push(await timedStep('sticker-warmup', 'Pré-aquecer motor 512×512', isOn('stickerWarmup'), async () => {
    await sharp({ create: { width: 32, height: 32, channels: 4, background: { r: 16, g: 185, b: 129, alpha: 0 } } })
      .resize(128, 128)
      .webp({ quality: 50, effort: 1 })
      .toBuffer();
    const loaded = typeof loadTimings === 'function' ? await loadTimings() : 0;
    return `Pipeline 512×512 pronto · ${loaded} tempo(s) carregado(s).`;
  }));

  // 6) Cache de sons de meme
  steps.push(await timedStep('meme-cache-prune', 'Validar cache de sons de meme', isOn('memeCachePrune'), async () => {
    const entries = await readdir(join(dataDir, 'sons')).catch(() => []);
    let purged = 0;
    for (const name of entries.slice(0, 130)) {
      const info = await stat(join(dataDir, 'sons', name)).catch(() => null);
      if (info && info.isFile() && info.size === 0) {
        await rm(join(dataDir, 'sons', name), { force: true }).catch(() => {});
        purged += 1;
      }
    }
    return `${entries.length - purged} som(ns) em cache${purged ? ` · ${purged} vazio(s) removido(s)` : ''}.`;
  }));

  // 7) Confirmação anti-rollback / supervisor
  steps.push(await timedStep('health-confirm', 'Supervisor + anti-rollback', isOn('healthConfirm'), async () => {
    const supervised = process.env.BMAX_SUPERVISED === '1';
    const pending = await access(join(dataDir, 'atualizacao-pendente.json')).then(() => true, () => false);
    return supervised
      ? `main.mjs ativo · rollback ${pending ? 'com atualização pendente de confirmação' : 'armado'}.`
      : 'Modo direto (sem supervisor): atualizações pedem reinício manual.';
  }));

  // 8) Pré-busca GitHub (rápida, não bloqueia)
  steps.push(await timedStep('github-autocheck', 'Pré-busca no GitHub', isOn('githubAutoCheck'), async () => {
    const repo = settings.update?.repo || 'andreiby1245-del/attbot';
    const branch = settings.update?.branch || 'main';
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/package.json`, {
        headers: { 'User-Agent': 'bmax-startup/3.1' },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const pkg = await res.json();
      return `Origem ${repo}@${branch} acessível (v${pkg.version || '?'}).`;
    } catch {
      return `Origem ${repo}@${branch} sem resposta rápida — checagem completa segue no painel.`;
    }
  }));

  // 9) Cache npm (leitura; busca ao vivo roda em segundo plano)
  steps.push(await timedStep('npm-audit-check', 'Cache de extensões npm', isOn('npmAuditCheck'), async () => {
    try {
      const cached = JSON.parse(await readFile(join(dataDir, 'extensoes-cache.json'), 'utf8'));
      const ageH = cached?.checkedAt ? Math.round((Date.now() - Date.parse(cached.checkedAt)) / 3600000) : 99;
      const outdated = (cached?.items || []).filter(i => i.outdated).length;
      return `Cache de ${ageH}h · ${outdated} desatualizada(s). Atualização ao vivo em segundo plano.`;
    } catch {
      return 'Sem cache ainda — consulta ao vivo agendada em segundo plano.';
    }
  }));

  // 10) Grupos prontos para aviso
  steps.push(await timedStep('group-notify-ready', 'Grupos prontos p/ aviso', isOn('groupNotifyReady'), async () => {
    const up = settings.update || {};
    const primary = settings.primaryGroupJid || '';
    return `Avisos ${up.notifyGroups !== false ? 'ligados' : 'desligados'} · @todos ${up.mentionAll !== false ? 'ativo' : 'inativo'}${primary ? ` · principal ${String(primary).split('@')[0].slice(-4)}` : ''}.`;
  }));

  // 11) Higiene do histórico de tempos
  steps.push(await timedStep('timings-prune', 'Higienizar tempos 512×512', isOn('timingsPrune'), async () => {
    if (typeof pruneTimings === 'function') {
      const kept = await pruneTimings();
      return `${kept} medição(ões) recente(s) mantida(s) (7 dias).`;
    }
    return 'Histórico de tempos verificado.';
  }));

  // 12) Saúde do disco + changelog
  steps.push(await timedStep('disk-health', 'Saúde do disco + changelog', isOn('diskHealth'), async () => {
    let changelogOk = false;
    let changelogVer = '?';
    try {
      const ch = JSON.parse(await readFile(join(baseDir, 'novidades.json'), 'utf8'));
      const pkg = JSON.parse(await readFile(join(baseDir, 'package.json'), 'utf8'));
      changelogVer = String(ch.version || '?');
      changelogOk = ch.version === pkg.version;
    } catch {}
    let dadosKb = 0;
    try {
      const files = await readdir(dataDir).catch(() => []);
      for (const f of files.slice(0, 40)) {
        const st = await stat(join(dataDir, f)).catch(() => null);
        if (st?.isFile()) dadosKb += st.size;
      }
    } catch {}
    return `novidades.json v${changelogVer} ${changelogOk ? 'OK' : 'divergente'} · dados/ ~${Math.max(1, Math.round(dadosKb / 1024))} KB.`;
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
