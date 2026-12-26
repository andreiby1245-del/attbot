/**
 * Conexão fácil e segura do YouTube e X (Twitter).
 *
 * O Google bloqueia janelas controladas por depuração remota com o aviso
 * "This browser or app may not be secure". Por isso, o bot abre um navegador
 * NORMAL, com perfil isolado e sem automação, e o yt-dlp exporta os cookies
 * depois do login. A senha nunca passa pelo bot.
 *
 * Firefox é o método recomendado: permite exportar os cookies do perfil
 * isolado de forma confiável. Chrome/Edge/Brave também podem ser usados,
 * mas podem exigir que a janela seja fechada antes da conclusão.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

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
    }
  } else if (process.platform === 'darwin') {
    addCandidate(candidates, '/Applications/Firefox.app/Contents/MacOS/firefox', 'firefox', 'Mozilla Firefox');
    addCandidate(candidates, join(env.HOME || '', 'Applications', 'Firefox.app', 'Contents', 'MacOS', 'firefox'), 'firefox', 'Mozilla Firefox');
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

function youtubeCookieNames(cookies) {
  return new Set(
    cookies
      .filter(cookie => /(^|\.)youtube\.com$/i.test(cleanDomain(cookie.domain)))
      .map(cookie => cookie.name),
  );
}

export function hasYoutubeSession(cookies) {
  const names = youtubeCookieNames(Array.isArray(cookies) ? cookies : []);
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
    exportUrl: 'https://www.youtube.com/feed/subscriptions',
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

function ytDlpBin() {
  if (process.env.YT_DLP_PATH) return process.env.YT_DLP_PATH;
  if (process.platform === 'win32') {
    const local = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe');
    if (existsSync(local)) return local;
  }
  return 'yt-dlp';
}

function runYtDlp(args, timeoutMs = 30_000) {
  return new Promise(resolve => {
    let child;
    try {
      child = spawn(ytDlpBin(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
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
  pollMs = 4000,
  timeoutMs = 6 * 60_000,
}) {
  const cookiesPath = join(dataDir, 'cookies.txt');
  let state = { phase: 'idle', site: 'youtube', message: '', browser: null, method: null };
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
    const output = ['# Netscape HTTP Cookie File', ...others, ...selected];
    await writeFile(cookiesPath, output.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
    await chmod(cookiesPath, 0o600).catch(() => {});
    return true;
  }

  async function exportFromBrowser(siteDef, browser, profileDir) {
    const tempPath = join(dataDir, `.cookies-${siteDef.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`);
    await rm(tempPath, { force: true }).catch(() => {});
    const profileSpec = browser.id === 'firefox' ? `firefox:${profileDir}` : `${browser.id}:${profileDir}`;
    const args = [
      '--ignore-config',
      '--cookies-from-browser', profileSpec,
      '--cookies', tempPath,
      '--no-warnings',
      '--no-progress',
      '--flat-playlist',
      '--playlist-end', '1',
      '--skip-download',
      '--socket-timeout', '8',
      '--retries', '1',
      siteDef.exportUrl,
    ];
    const result = await runYtDlp(args, 25_000);
    const text = await readFile(tempPath, 'utf8').catch(() => '');
    const selected = cookieLines(text).filter(line => siteDef.matchDomain(line.split('\t')[0]));
    const cookies = cookieRows(selected.join('\n'));
    const valid = selected.length > 0 && siteDef.hasSession(cookies);
    if (valid) await saveCookieLines(selected, siteDef);
    await rm(tempPath, { force: true }).catch(() => {});
    return {
      ok: valid,
      ytDlpMissing: /yt-dlp não encontrado/i.test(result.stderr),
      dbLocked: /could not copy|database|decrypt|DPAPI|app.bound|permission denied/i.test(result.stderr),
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
        const timer = setTimeout(() => { try { proc.kill(); } catch {} finish(); }, 10_000);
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
      if (token === generation) set({ phase: 'error', message: 'Não consegui abrir o navegador. Use a importação do cookies.txt no painel.' });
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
        if (result.ytDlpMissing) {
          set({ phase: 'error', site: siteDef.id, message: 'yt-dlp não encontrado. Instale o yt-dlp ou importe um cookies.txt no painel.' });
          return;
        }
        if (closed && exportAttempts >= 2) {
          // Não interrompe um login que ainda pode estar acontecendo: alguns
          // navegadores abrem a janela em outro processo. O botão "Já entrei"
          // permite concluir manualmente a qualquer momento.
          set({
            site: siteDef.id,
            message: browser.id === 'firefox'
              ? 'Se você já entrou, clique em "Já entrei — concluir". Se ainda não entrou, pode continuar na janela do Firefox.'
              : 'Feche a janela do navegador e clique em "Já entrei — concluir" para salvar a sessão.',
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
        throw new Error('Não encontrei Firefox, Chrome, Edge ou Brave. Instale um navegador ou importe um cookies.txt no painel.');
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
        message: browser.id === 'firefox'
          ? `Faça o login do ${siteDef.label} na janela do Firefox que abriu. Eu detecto e fecho sozinho ao concluir.`
          : `Faça o login do ${siteDef.label} na janela que abriu. Depois feche a janela e clique em "Já entrei — concluir".`,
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
        kill();
      } else if (result.ytDlpMissing) {
        set({ phase: 'error', message: 'yt-dlp não encontrado. Instale o yt-dlp ou importe um cookies.txt no painel.' });
      } else {
        set({
          phase: 'error',
          message: browser.id === 'firefox'
            ? 'Ainda não encontrei o login do YouTube. Confirme que você entrou na janela do Firefox e tente de novo.'
            : 'Não consegui ler a sessão. Feche completamente o navegador e tente de novo, ou use Firefox/importação manual.',
        });
      }
      return { ...state };
    },
    cancel() {
      generation += 1;
      kill();
      set({ phase: 'idle', message: '', browser: null, method: null });
    },
    async test(siteKey = 'youtube') {
      const normalized = siteKey === 'x' || siteKey === 'twitter' ? 'twitter' : 'youtube';
      if (normalized !== 'youtube') return { ok: false, message: 'O teste automático está disponível para o YouTube.' };
      if (!existsSync(cookiesPath)) return { ok: false, message: 'Nenhuma conta do YouTube conectada ainda.' };
      const cookies = cookieRows(await readFile(cookiesPath, 'utf8').catch(() => ''));
      if (!hasYoutubeSession(cookies)) return { ok: false, message: 'A sessão salva está incompleta. Conecte o YouTube novamente.' };
      const result = await runYtDlp([
        '--ignore-config',
        '--cookies', cookiesPath,
        '--flat-playlist',
        '--playlist-end', '1',
        '--no-warnings',
        '--skip-download',
        '--print', '%(title)s',
        'https://www.youtube.com/feed/subscriptions',
      ], 45_000);
      if (result.code === 0) return { ok: true, message: 'Conexão com o YouTube funcionando.' };
      if (/sign in|login|cookie|403|forbidden|not a bot/i.test(result.stderr)) {
        return { ok: false, message: 'O YouTube não aceitou a sessão. Conecte a conta novamente.' };
      }
      if (/yt-dlp não encontrado/i.test(result.stderr)) {
        return { ok: false, message: 'yt-dlp não encontrado. Instale ou atualize o yt-dlp para testar.' };
      }
      return { ok: false, message: 'Não consegui validar agora. Tente novamente em alguns instantes.' };
    },
    async disconnect(siteKey = 'all') {
      generation += 1;
      kill();
      set({ phase: 'idle', message: '', browser: null, method: null });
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