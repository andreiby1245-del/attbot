/**
 * Conexão fácil e segura do YouTube e X (Twitter).
 *
 * O Google bloqueia janelas abertas com depuração remota/automação exibindo
 * "This browser or app may not be secure". Por isso, o bot abre um navegador
 * NORMAL, em perfil isolado e sem nenhuma flag de automação.
 *
 * - Firefox (recomendado): lê os cookies do perfil isolado automaticamente
 *   (inclusive com a janela ainda aberta via snapshot de cookies.sqlite + WAL)
 *   e fecha a janela assim que o login termina.
 * - Chrome / Edge / Brave: abre sem bloqueio do Google; depois de entrar, o
 *   dono fecha a janela e clica em "Já entrei — concluir" (ou usa !youtube concluir).
 *   Se o Windows bloquear a leitura do Chrome/Edge (App-Bound/DPAPI), orienta
 *   a usar Firefox ou importar o cookies.txt pelo painel/WhatsApp.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { testYoutubeAccess, ytDlpPath } from './download.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const cleanDomain = domain => String(domain || '').replace(/^#HttpOnly_/, '').replace(/^\./, '');
const isGoogle = domain => /(^|\.)(youtube\.com|google\.com)$/i.test(cleanDomain(domain));
const isTwitter = domain => /(^|\.)(x\.com|twitter\.com)$/i.test(cleanDomain(domain));

function which(binary) {
  try {
    const command = process.platform === 'win32' ? 'where' : 'which';
    const result = spawnSync(command, [binary], { encoding: 'utf8', timeout: 3000, windowsHide: true });
    if (result.status !== 0) return null;
    return result.stdout.split(/\r?\n/).map(line => line.trim()).find(Boolean) || null;
  } catch {
    return null;
  }
}

function addCandidate(list, path, id, label) {
  if (path && existsSync(path) && !list.some(item => item.path === path)) list.push({ path, id, label });
}

export function findFirefox() {
  const env = process.env;
  const candidates = [];
  if (env.FIREFOX_PATH) addCandidate(candidates, env.FIREFOX_PATH, 'firefox', 'Mozilla Firefox');
  if (process.platform === 'win32') {
    for (const root of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)) {
      addCandidate(candidates, join(root, 'Mozilla Firefox', 'firefox.exe'), 'firefox', 'Mozilla Firefox');
      addCandidate(candidates, join(root, 'Firefox Developer Edition', 'firefox.exe'), 'firefox', 'Firefox Developer');
    }
  } else if (process.platform === 'darwin') {
    addCandidate(candidates, '/Applications/Firefox.app/Contents/MacOS/firefox', 'firefox', 'Mozilla Firefox');
    addCandidate(candidates, join(env.HOME || '', 'Applications', 'Firefox.app', 'Contents/MacOS/firefox'), 'firefox', 'Mozilla Firefox');
  } else {
    addCandidate(candidates, '/usr/bin/firefox', 'firefox', 'Mozilla Firefox');
    addCandidate(candidates, '/usr/bin/firefox-esr', 'firefox', 'Mozilla Firefox ESR');
    addCandidate(candidates, '/snap/bin/firefox', 'firefox', 'Mozilla Firefox');
    addCandidate(candidates, '/usr/lib/firefox/firefox', 'firefox', 'Mozilla Firefox');
  }
  if (!candidates.length) {
    const found = which(process.platform === 'win32' ? 'firefox.exe' : 'firefox');
    addCandidate(candidates, found, 'firefox', 'Mozilla Firefox');
  }
  return candidates[0] || null;
}

export function findBrowsers() {
  const env = process.env;
  const list = [];
  const firefox = findFirefox();
  if (firefox) list.push(firefox);
  if (env.BROWSER_PATH) addCandidate(list, env.BROWSER_PATH, 'chrome', 'Navegador configurado');
  if (process.platform === 'win32') {
    for (const root of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)) {
      addCandidate(list, join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'), 'chrome', 'Google Chrome');
      addCandidate(list, join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), 'edge', 'Microsoft Edge');
      addCandidate(list, join(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'), 'brave', 'Brave');
      addCandidate(list, join(root, 'Chromium', 'Application', 'chrome.exe'), 'chromium', 'Chromium');
    }
    for (const [bin, id, label] of [['chrome.exe', 'chrome', 'Google Chrome'], ['msedge.exe', 'edge', 'Microsoft Edge'], ['brave.exe', 'brave', 'Brave']]) {
      const found = which(bin);
      addCandidate(list, found, id, label);
    }
  } else if (process.platform === 'darwin') {
    addCandidate(list, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'chrome', 'Google Chrome');
    addCandidate(list, '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', 'edge', 'Microsoft Edge');
    addCandidate(list, '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', 'brave', 'Brave');
    addCandidate(list, '/Applications/Chromium.app/Contents/MacOS/Chromium', 'chromium', 'Chromium');
  } else {
    addCandidate(list, '/usr/bin/google-chrome', 'chrome', 'Google Chrome');
    addCandidate(list, '/usr/bin/google-chrome-stable', 'chrome', 'Google Chrome');
    addCandidate(list, '/usr/bin/chromium', 'chromium', 'Chromium');
    addCandidate(list, '/usr/bin/chromium-browser', 'chromium', 'Chromium');
    addCandidate(list, '/usr/bin/microsoft-edge', 'edge', 'Microsoft Edge');
    addCandidate(list, '/usr/bin/brave-browser', 'brave', 'Brave');
    addCandidate(list, '/snap/bin/chromium', 'chromium', 'Chromium');
  }
  return list;
}

export function findBrowser() {
  return findBrowsers()[0]?.path || null;
}

/** Linux sem interface gráfica não consegue abrir janela; Windows e macOS sempre conseguem. */
export function canOpenBrowser() {
  if (!findBrowser()) return false;
  if (process.platform === 'linux') return Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  return true;
}

function youtubeCookieNames(cookies) {
  return new Set(
    (Array.isArray(cookies) ? cookies : [])
      .filter(cookie => /(^|\.)(youtube\.com|google\.com)$/i.test(cleanDomain(cookie.domain)))
      .map(cookie => cookie.name),
  );
}

export function hasYoutubeSession(cookies) {
  const names = youtubeCookieNames(cookies);
  if (names.has('LOGIN_INFO')) return true;
  const identity = names.has('SID') || names.has('__Secure-1PSID') || names.has('__Secure-3PSID');
  const token = names.has('SAPISID') || names.has('__Secure-3PAPISID') || names.has('APISID') || names.has('HSID') || names.has('SSID');
  return identity && token;
}

export function hasTwitterSession(cookies) {
  const names = new Set(
    (Array.isArray(cookies) ? cookies : [])
      .filter(cookie => /(^|\.)(x\.com|twitter\.com)$/i.test(cleanDomain(cookie.domain)))
      .map(cookie => cookie.name),
  );
  return names.has('auth_token') && names.has('ct0');
}

const SITES = {
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    loginUrl: 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F',
    exportUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    matchDomain: isGoogle,
    hasSession: hasYoutubeSession,
  },
  twitter: {
    id: 'twitter',
    label: 'X (Twitter)',
    loginUrl: 'https://x.com/i/flow/login',
    exportUrl: 'https://x.com/',
    matchDomain: isTwitter,
    hasSession: hasTwitterSession,
  },
};

export function toNetscape(cookies) {
  return cookies.map(cookie => [
    (cookie.httpOnly ? '#HttpOnly_' : '') + cookie.domain,
    cookie.domain.startsWith('.') ? 'TRUE' : 'FALSE',
    cookie.path || '/',
    cookie.secure ? 'TRUE' : 'FALSE',
    cookie.expires > 0 ? Math.floor(cookie.expires) : 0,
    cookie.name,
    cookie.value,
  ].join('\t'));
}

/** Linhas de cookie de um arquivo Netscape (inclui as marcadas com #HttpOnly_). */
export function cookieLines(text) {
  return String(text || '').split(/\r?\n/).filter(line => (line.startsWith('#HttpOnly_') || !line.startsWith('#')) && line.split('\t').length >= 7);
}

export function cookieRows(text) {
  return cookieLines(text).map(line => {
    const parts = line.split('\t');
    return {
      domain: parts[0].replace(/^#HttpOnly_/, ''),
      httpOnly: parts[0].startsWith('#HttpOnly_'),
      path: parts[2],
      secure: parts[3] === 'TRUE',
      expires: Number(parts[4]) || 0,
      name: parts[5],
      value: parts[6],
    };
  });
}

/** Diz quais plataformas têm sessão válida nas linhas de um cookies.txt. */
export function analyzeCookieLines(lines) {
  const cookies = cookieRows(lines.join('\n'));
  return {
    count: cookies.length,
    youtube: hasYoutubeSession(cookies),
    twitter: hasTwitterSession(cookies),
  };
}

/** Estado atual dos cookies salvos em dados/cookies.txt. */
export async function readCookiesStatus(dataDir) {
  const text = await readFile(join(dataDir, 'cookies.txt'), 'utf8').catch(() => '');
  return analyzeCookieLines(cookieLines(text));
}

/**
 * Importa um cookies.txt (colado/enviado no painel ou WhatsApp).
 * Mantém os cookies de outras plataformas que não vieram no arquivo novo.
 */
export async function importCookiesText(dataDir, text) {
  const incoming = cookieLines(text);
  if (!incoming.length) throw new Error('Nenhum cookie válido no arquivo. Exporte no formato Netscape (cookies.txt).');
  const domains = new Set(incoming.map(line => cleanDomain(line.split('\t')[0])));
  const path = join(dataDir, 'cookies.txt');
  const old = cookieLines(await readFile(path, 'utf8').catch(() => ''));
  const kept = old.filter(line => !domains.has(cleanDomain(line.split('\t')[0])));
  await mkdir(dataDir, { recursive: true });
  await writeFile(path, ['# Netscape HTTP Cookie File', ...kept, ...incoming].join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
  await chmod(path, 0o600).catch(() => {});
  return readCookiesStatus(dataDir);
}

let sqliteLoader = null;
async function loadNodeSqlite() {
  if (!sqliteLoader) {
    sqliteLoader = import('node:sqlite').catch(() => null);
  }
  return sqliteLoader;
}

/**
 * Lê cookies direto de um perfil do Firefox copiando cookies.sqlite (+ -wal/-shm)
 * para uma pasta temporária. Funciona mesmo com o Firefox aberto e sem depender do yt-dlp.
 */
async function readFirefoxSqliteSnapshot(profileDir, siteDef) {
  const dbPath = join(profileDir, 'cookies.sqlite');
  if (!existsSync(dbPath)) return null;
  const sqliteMod = await loadNodeSqlite();
  if (!sqliteMod?.DatabaseSync) return null;

  const snapDir = await mkdtemp(join(tmpdir(), 'bmax-ff-'));
  let db = null;
  try {
    for (const suffix of ['', '-wal', '-shm']) {
      if (existsSync(dbPath + suffix)) {
        await copyFile(dbPath + suffix, join(snapDir, 'cookies.sqlite' + suffix)).catch(() => {});
      }
    }
    db = new sqliteMod.DatabaseSync(join(snapDir, 'cookies.sqlite'), { readOnly: true });
    const rows = db.prepare('SELECT host, isHttpOnly, path, isSecure, expiry, name, value FROM moz_cookies').all();
    const mapped = rows
      .map(row => ({
        domain: String(row.host || ''),
        httpOnly: Boolean(row.isHttpOnly),
        path: String(row.path || '/'),
        secure: Boolean(row.isSecure),
        expires: Number(row.expiry || 0),
        name: String(row.name || ''),
        value: String(row.value || ''),
      }))
      .filter(cookie => cookie.name && siteDef.matchDomain(cookie.domain));
    if (!mapped.length || !siteDef.hasSession(mapped)) return null;
    return toNetscape(mapped);
  } catch {
    return null;
  } finally {
    try { db?.close(); } catch {}
    await rm(snapDir, { recursive: true, force: true }).catch(() => {});
  }
}

function runYtDlp(args, timeoutMs = 25_000) {
  return new Promise(resolve => {
    let child;
    try {
      child = spawn(ytDlpPath(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch {
      resolve({ code: -1, stdout: '', stderr: 'yt-dlp não encontrado' });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      done({ code: -1, stdout, stderr: 'tempo esgotado' });
    }, timeoutMs);
    child.stdout.on('data', chunk => { if (stdout.length < 20_000) stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { if (stderr.length < 20_000) stderr += chunk.toString(); });
    child.once('error', () => done({ code: -1, stdout, stderr: 'yt-dlp não encontrado' }));
    child.once('close', code => done({ code, stdout, stderr }));
  });
}

export function createYoutubeLogin({
  dataDir,
  onLog = () => {},
  pollMs = 3000,
  timeoutMs = 6 * 60_000,
}) {
  const cookiesPath = join(dataDir, 'cookies.txt');
  let state = { phase: 'idle', site: 'youtube', message: '', browser: null, method: null, canAutoDetect: false };
  let child = null;
  let generation = 0;

  const set = patch => {
    state = { ...state, ...patch };
  };

  const kill = () => {
    try { child?.kill(); } catch {}
    child = null;
  };

  async function saveCookieLines(lines, siteDef) {
    const old = await readFile(cookiesPath, 'utf8').catch(() => '');
    const others = cookieLines(old).filter(line => !siteDef.matchDomain(line.split('\t')[0]));
    const selected = lines.filter(line => siteDef.matchDomain(line.split('\t')[0]));
    if (!selected.length) return false;
    await mkdir(dataDir, { recursive: true });
    const output = ['# Netscape HTTP Cookie File', ...others, ...selected];
    await writeFile(cookiesPath, output.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
    await chmod(cookiesPath, 0o600).catch(() => {});
    return true;
  }

  async function exportFromBrowser(siteDef, browser, profileDir) {
    if (browser.id === 'firefox') {
      const sqliteLines = await readFirefoxSqliteSnapshot(profileDir, siteDef);
      if (sqliteLines && sqliteLines.length) {
        await saveCookieLines(sqliteLines, siteDef);
        return { ok: true, ytDlpMissing: false, dbLocked: false };
      }
    }

    const specs = browser.id === 'firefox'
      ? [`firefox:${profileDir}`]
      : [`${browser.id}:${join(profileDir, 'Default')}`, `${browser.id}:${profileDir}`];

    let lastStderr = '';
    for (const profileSpec of specs) {
      const tempPath = join(dataDir, `.cookies-${siteDef.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`);
      await rm(tempPath, { force: true }).catch(() => {});
      const args = [
        '--ignore-config',
        '--cookies-from-browser', profileSpec,
        '--cookies', tempPath,
        '--no-warnings',
        '--no-progress',
        '--simulate',
        '--skip-download',
        '--socket-timeout', '8',
        '--retries', '1',
        siteDef.exportUrl,
      ];
      const result = await runYtDlp(args, 25_000);
      lastStderr = result.stderr || lastStderr;
      const text = await readFile(tempPath, 'utf8').catch(() => '');
      await rm(tempPath, { force: true }).catch(() => {});
      const selected = cookieLines(text).filter(line => siteDef.matchDomain(line.split('\t')[0]));
      const cookies = cookieRows(selected.join('\n'));
      const valid = selected.length > 0 && siteDef.hasSession(cookies);
      if (valid) {
        await saveCookieLines(selected, siteDef);
        return { ok: true, ytDlpMissing: false, dbLocked: false };
      }
    }

    return {
      ok: false,
      ytDlpMissing: /yt-dlp não encontrado/i.test(lastStderr),
      dbLocked: /could not copy|database|decrypt|DPAPI|app.bound|v20|permission denied/i.test(lastStderr),
    };
  }

  async function prepareFirefoxProfile(binary, profileDir) {
    await mkdir(profileDir, { recursive: true });
    if (existsSync(join(profileDir, 'cookies.sqlite'))) return;
    const name = `bmax-${basename(profileDir).replace(/[^a-z0-9]/gi, '')}`;
    await new Promise(resolve => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      try {
        const proc = spawn(binary, ['-CreateProfile', `${name} ${profileDir}`], { stdio: 'ignore', windowsHide: true });
        const timer = setTimeout(() => { try { proc.kill(); } catch {} finish(); }, 8000);
        proc.once('error', () => { clearTimeout(timer); finish(); });
        proc.once('close', () => { clearTimeout(timer); finish(); });
      } catch {
        finish();
      }
    });
  }

  async function watchLogin({ token, siteDef, browser, profileDir, proc }) {
    const deadline = Date.now() + timeoutMs;
    let closed = false;
    let exportAttempts = 0;
    proc.once('exit', () => { closed = true; });
    proc.once('error', () => {
      if (token === generation) {
        set({ phase: 'error', site: siteDef.id, message: 'Não consegui abrir o navegador. Use a importação do cookies.txt no painel.' });
      }
    });

    while (token === generation && state.phase === 'waiting' && Date.now() < deadline) {
      const canExport = browser.id === 'firefox' || closed;
      if (canExport) {
        exportAttempts += 1;
        const result = await exportFromBrowser(siteDef, browser, profileDir);
        if (token !== generation) return;
        if (result.ok) {
          set({
            phase: 'connected',
            site: siteDef.id,
            message: `Login concluído. Conta do ${siteDef.label} conectada.`,
            browser: browser.label,
            method: browser.id === 'firefox' ? 'firefox' : 'browser',
          });
          onLog({ level: 'OK', text: `${siteDef.label} conectado pelo navegador (${browser.label}).` });
          kill();
          return;
        }
        if (closed && exportAttempts >= 2 && browser.id !== 'firefox') {
          set({
            site: siteDef.id,
            message: result.dbLocked
              ? `O ${browser.label} bloqueou a leitura automática no Windows. Instale o Firefox (1 clique automático) ou exporte o cookies.txt e envie aqui no painel.`
              : `Feche todas as janelas abertas do login e clique em "Já entrei — concluir" (ou importe o cookies.txt).`,
          });
        }
        if (closed && exportAttempts >= 2 && browser.id === 'firefox') {
          set({
            site: siteDef.id,
            message: 'Se você já entrou no Firefox, clique em "Já entrei — concluir". Se ainda não terminou, abra novamente com Conectar.',
          });
        }
      }
      await sleep(pollMs);
    }
    if (token === generation && state.phase === 'waiting') {
      set({ phase: 'error', site: siteDef.id, message: 'O tempo de login acabou. Tente novamente ou importe um cookies.txt.' });
    }
  }

  return {
    status: () => ({ ...state }),
    browsers: () => findBrowsers().map(item => item.label),
    hasFirefox: () => Boolean(findFirefox()),
    async start(siteKey = 'youtube') {
      const normalized = siteKey === 'x' || siteKey === 'twitter' ? 'twitter' : 'youtube';
      const siteDef = SITES[normalized];
      if (state.phase === 'waiting') return { ...state };
      const browsers = findBrowsers();
      const browser = browsers.find(item => item.id === 'firefox') || browsers[0];
      if (!browser) {
        throw new Error('Não encontrei Firefox, Chrome, Edge ou Brave neste PC. Instale o Firefox ou importe um cookies.txt.');
      }
      kill();
      const token = ++generation;
      const profileDir = join(dataDir, browser.id === 'firefox' ? 'perfil-firefox' : `perfil-${browser.id}`);
      await mkdir(profileDir, { recursive: true });
      if (browser.id === 'firefox') await prepareFirefoxProfile(browser.path, profileDir);

      const args = browser.id === 'firefox'
        ? ['-profile', profileDir, '-no-remote', '-new-instance', siteDef.loginUrl]
        : [
            `--user-data-dir=${profileDir}`,
            '--profile-directory=Default',
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-session-crashed-bubble',
            '--new-window',
            siteDef.loginUrl,
          ];

      set({
        phase: 'waiting',
        site: normalized,
        browser: browser.label,
        method: browser.id === 'firefox' ? 'firefox' : 'browser',
        canAutoDetect: browser.id === 'firefox',
        message: browser.id === 'firefox'
          ? `Abri o ${browser.label}. Faça o login do ${siteDef.label}: eu detecto e fecho sozinho ao concluir.`
          : `Abri o ${browser.label} em modo normal (sem aviso do Google). Entre na conta, feche a janela e clique em "Já entrei — concluir".`,
      });
      let proc;
      try {
        proc = spawn(browser.path, args, { stdio: 'ignore', detached: false });
      } catch {
        set({ phase: 'error', site: normalized, message: 'Não consegui abrir o navegador. Use a importação do cookies.txt no painel.' });
        return { ...state };
      }
      child = proc;
      void watchLogin({ token, siteDef, browser, profileDir, proc });
      return { ...state };
    },
    async finish() {
      if (state.phase === 'connected') return { ...state };
      generation += 1;
      kill();
      const siteDef = SITES[state.site] || SITES.youtube;
      const browsers = findBrowsers();
      const browser = browsers.find(item => item.label === state.browser) || browsers.find(item => item.id === 'firefox') || browsers[0];
      if (!browser) {
        set({ phase: 'error', message: 'Nenhum navegador encontrado para concluir a conexão.' });
        return { ...state };
      }
      const profileDir = join(dataDir, browser.id === 'firefox' ? 'perfil-firefox' : `perfil-${browser.id}`);
      const result = await exportFromBrowser(siteDef, browser, profileDir);
      if (result.ok) {
        set({ phase: 'connected', message: `Login concluído. Conta do ${siteDef.label} conectada.`, browser: browser.label, method: browser.id });
        onLog({ level: 'OK', text: `${siteDef.label} conectado pelo navegador (${browser.label}).` });
      } else if (result.ytDlpMissing) {
        set({ phase: 'error', message: 'yt-dlp não encontrado no PC. Instale o yt-dlp ou importe um cookies.txt pelo painel/WhatsApp.' });
      } else if (result.dbLocked && browser.id !== 'firefox') {
        set({
          phase: 'error',
          message: `O ${browser.label} no Windows bloqueou a leitura automática dos cookies. Instale o Firefox (funciona em 1 clique) ou exporte o cookies.txt na extensão "Get cookies.txt LOCALLY" e envie aqui.`,
        });
      } else {
        set({
          phase: 'error',
          message: browser.id === 'firefox'
            ? 'Ainda não encontrei o login do YouTube no Firefox. Confirme que você entrou na conta e clique em Conectar novamente.'
            : 'Não encontrei a sessão salva. Feche todas as janelas abertas do login e tente novamente, ou use Firefox / cookies.txt.',
        });
      }
      return { ...state };
    },
    cancel() {
      generation += 1;
      kill();
      set({ phase: 'idle', message: '', browser: null, method: null, canAutoDetect: false });
    },
    async test(siteKey = 'youtube') {
      const normalized = siteKey === 'x' || siteKey === 'twitter' ? 'twitter' : 'youtube';
      if (normalized !== 'youtube') return { ok: false, message: 'O teste automático está disponível para o YouTube.' };
      if (!existsSync(cookiesPath)) return { ok: false, message: 'Nenhuma conta do YouTube conectada ainda.' };
      const cookies = cookieRows(await readFile(cookiesPath, 'utf8').catch(() => ''));
      if (!hasYoutubeSession(cookies)) return { ok: false, message: 'A sessão salva está incompleta. Conecte o YouTube novamente.' };
      return testYoutubeAccess({ cookiesFile: cookiesPath });
    },
    async disconnect(siteKey = 'all') {
      generation += 1;
      kill();
      set({ phase: 'idle', message: '', browser: null, method: null, canAutoDetect: false });
      if (siteKey === 'youtube' || siteKey === 'twitter' || siteKey === 'x') {
        const siteDef = SITES[siteKey === 'x' ? 'twitter' : siteKey];
        const old = await readFile(cookiesPath, 'utf8').catch(() => '');
        const kept = cookieLines(old).filter(line => !siteDef.matchDomain(line.split('\t')[0]));
        if (kept.length) {
          await writeFile(cookiesPath, ['# Netscape HTTP Cookie File', ...kept].join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
        } else {
          await rm(cookiesPath, { force: true });
        }
        return;
      }
      await rm(cookiesPath, { force: true });
    },
  };
}