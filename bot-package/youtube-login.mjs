/**
 * Login do YouTube e X (Twitter) pelo navegador do próprio PC.
 *
 * Abre o Chrome/Edge num perfil separado (dados/perfil-youtube), o dono faz o
 * login na página oficial e o bot lê somente os cookies daquela plataforma para
 * o yt-dlp. A senha nunca passa pelo bot.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanDomain = domain => String(domain || '').replace(/^#HttpOnly_/, '').replace(/^\./, '');
const isGoogle = domain => /(^|\.)(youtube\.com|google\.com)$/i.test(cleanDomain(domain));
const isTwitter = domain => /(^|\.)(x\.com|twitter\.com)$/i.test(cleanDomain(domain));

export function findBrowser() {
  const env = process.env;
  if (env.BROWSER_PATH && existsSync(env.BROWSER_PATH)) return env.BROWSER_PATH;
  const list = [];
  if (process.platform === 'win32') {
    for (const root of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)) {
      list.push(join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      list.push(join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
      list.push(join(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'));
    }
  } else if (process.platform === 'darwin') {
    list.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    list.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge');
  }
  return list.find(path => existsSync(path)) || null;
}

export function hasYoutubeSession(cookies) {
  const names = new Set(cookies.filter(c => /youtube\.com$/i.test(c.domain)).map(c => c.name));
  return names.has('LOGIN_INFO') && (names.has('SAPISID') || names.has('__Secure-3PSID') || names.has('SID'));
}

export function hasTwitterSession(cookies) {
  const names = new Set(cookies.filter(c => /(^|\.)(x\.com|twitter\.com)$/i.test(cleanDomain(c.domain))).map(c => c.name));
  return names.has('auth_token') && names.has('ct0');
}

const SITES = {
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    loginUrl: 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F',
    matchDomain: isGoogle,
    hasSession: hasYoutubeSession,
  },
  twitter: {
    id: 'twitter',
    label: 'X (Twitter)',
    loginUrl: 'https://x.com/i/flow/login',
    matchDomain: isTwitter,
    hasSession: hasTwitterSession,
  },
};

export function toNetscape(cookies) {
  return cookies.map(c => [
    (c.httpOnly ? '#HttpOnly_' : '') + c.domain,
    c.domain.startsWith('.') ? 'TRUE' : 'FALSE',
    c.path || '/',
    c.secure ? 'TRUE' : 'FALSE',
    c.expires > 0 ? Math.floor(c.expires) : 0,
    c.name,
    c.value,
  ].join('\t'));
}

/** Linhas de cookie de um arquivo Netscape (inclui as marcadas com #HttpOnly_). */
export function cookieLines(text) {
  return String(text || '').split(/\r?\n/).filter(line => (line.startsWith('#HttpOnly_') || !line.startsWith('#')) && line.split('\t').length >= 7);
}

async function connectCdp(url) {
  const Socket = globalThis.WebSocket || (await import('ws')).default;
  const ws = new Socket(url);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('Não consegui conversar com o navegador.')); });
  let seq = 0;
  const waiting = new Map();
  ws.onmessage = event => {
    const msg = JSON.parse(String(event.data));
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  };
  ws.onclose = () => { for (const done of waiting.values()) done({ error: { message: 'Navegador fechado.' } }); waiting.clear(); };
  return {
    send: (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('O navegador não respondeu.')); }, 8000);
      waiting.set(id, msg => { clearTimeout(timer); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); });
      ws.send(JSON.stringify({ id, method, params }));
    }),
    close: () => { try { ws.close(); } catch {} },
  };
}

export function createYoutubeLogin({ dataDir, onLog = () => {}, browserPath = null, extraArgs = [], startUrl = null, pollMs = 2000, timeoutMs = 5 * 60_000, onBrowser = null }) {
  const profileDir = join(dataDir, 'perfil-youtube');
  const cookiesPath = join(dataDir, 'cookies.txt');
  let state = { phase: 'idle', site: 'youtube', message: '' };
  let child = null;

  const set = (phase, message, site = state.site) => { state = { phase, site, message }; };
  const kill = () => { try { child?.kill(); } catch {} child = null; };

  async function saveCookies(cookies, siteDef) {
    const old = await readFile(cookiesPath, 'utf8').catch(() => '');
    // Mantém cookies de outras plataformas intactos.
    const others = cookieLines(old).filter(line => !siteDef.matchDomain(line.split('\t')[0]));
    const lines = ['# Netscape HTTP Cookie File', ...others, ...toNetscape(cookies.filter(c => siteDef.matchDomain(c.domain)))];
    await writeFile(cookiesPath, lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
    await chmod(cookiesPath, 0o600).catch(() => {});
  }

  async function watch(proc, siteDef) {
    const portFile = join(profileDir, 'DevToolsActivePort');
    const deadline = Date.now() + timeoutMs;
    let cdp = null;
    const alive = () => child === proc && proc.exitCode === null;
    try {
      let lines = null;
      for (let i = 0; i < 80 && alive() && !lines; i++) {
        const parts = (await readFile(portFile, 'utf8').catch(() => '')).split('\n');
        if (parts[0] && parts[1]) lines = parts;
        else await sleep(250);
      }
      if (!lines) throw new Error('O navegador não abriu. Feche a janela de login anterior e tente de novo.');
      cdp = await connectCdp(`ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`);
      if (onBrowser) await onBrowser(cdp);
      while (alive() && Date.now() < deadline) {
        const { cookies } = await cdp.send('Storage.getCookies');
        if (siteDef.hasSession(cookies)) {
          await sleep(pollMs); // deixa o site terminar de gravar a sessão
          await saveCookies((await cdp.send('Storage.getCookies')).cookies, siteDef);
          set('connected', `Login concluído. Conta do ${siteDef.label} conectada.`, siteDef.id);
          onLog({ level: 'OK', text: `${siteDef.label} conectado pelo navegador.` });
          await cdp.send('Browser.close').catch(() => {});
          return;
        }
        await sleep(pollMs);
      }
      if (child === proc) set('error', Date.now() >= deadline ? 'O tempo de login acabou. Tente novamente.' : 'A janela foi fechada antes de concluir o login.', siteDef.id);
    } catch (error) {
      if (child === proc) set('error', alive() ? String(error.message || error) : 'A janela foi fechada antes de concluir o login.', siteDef.id);
    } finally {
      cdp?.close();
      if (child === proc) setTimeout(() => { if (child === proc) kill(); }, 1500).unref?.();
    }
  }

  return {
    status: () => ({ ...state }),
    async start(siteKey = 'youtube') {
      const normalized = siteKey === 'x' || siteKey === 'twitter' ? 'twitter' : 'youtube';
      const siteDef = SITES[normalized];
      if (state.phase === 'waiting') return { ...state };
      const bin = browserPath || findBrowser();
      if (!bin) throw new Error('Não encontrei Chrome, Edge ou Brave neste PC. Instale um deles ou defina BROWSER_PATH no .env.');
      kill();
      set('waiting', `Faça o login do ${siteDef.label} na janela do navegador que abriu no PC do bot.`, siteDef.id);
      await mkdir(profileDir, { recursive: true });
      await rm(join(profileDir, 'DevToolsActivePort'), { force: true });
      const url = startUrl || siteDef.loginUrl;
      const proc = spawn(bin, [`--user-data-dir=${profileDir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', ...extraArgs, url], { stdio: 'ignore' });
      child = proc;
      proc.on('error', () => { if (child === proc) set('error', 'Não consegui abrir o navegador.', siteDef.id); });
      void watch(proc, siteDef);
      return { ...state };
    },
    cancel() { kill(); set('idle', ''); },
    async disconnect(siteKey = 'all') {
      kill();
      set('idle', '');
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
      await rm(profileDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
    },
  };
}

// ───────── v3.3.0 — conexão fácil (WhatsApp, painel e arquivo) ─────────

/** Linux sem tela (servidor/Termux) não consegue abrir janela de login; Windows e macOS sempre conseguem. */
export function canOpenBrowser() {
  if (!findBrowser()) return false;
  if (process.platform === 'linux') return Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  return true;
}

/** Diz quais plataformas têm sessão válida nas linhas de um cookies.txt. */
export function analyzeCookieLines(lines) {
  const rows = lines.map(line => line.split('\t'));
  const names = (test) => new Set(rows.filter(r => test(cleanDomain(r[0]))).map(r => r[5]));
  const yt = names(d => /(^|\.)(youtube\.com|google\.com)$/i.test(d));
  const tw = names(d => /(^|\.)(x\.com|twitter\.com)$/i.test(d));
  return {
    count: rows.length,
    youtube: yt.has('LOGIN_INFO') && (yt.has('SAPISID') || yt.has('__Secure-3PSID') || yt.has('SID')),
    twitter: tw.has('auth_token') && tw.has('ct0'),
  };
}

/** Estado atual dos cookies salvos em dados/cookies.txt. */
export async function readCookiesStatus(dataDir) {
  const text = await readFile(join(dataDir, 'cookies.txt'), 'utf8').catch(() => '');
  return analyzeCookieLines(cookieLines(text));
}

/**
 * Importa um cookies.txt (colado no painel ou enviado como arquivo no WhatsApp).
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
