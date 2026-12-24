import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import https from 'node:https';

export const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // melhor qualidade: até 200 MB (envia como documento se >16 MB)
const MAX_PUBLIC_VIDEO = 50 * 1024 * 1024; // links .mp4 diretos continuam limitados por segurança

const PLATFORM_PATTERNS = [
  { id: 'instagram', re: /(^|\.)instagram\.com$/i, label: 'Instagram' },
  { id: 'tiktok', re: /(^|\.)(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)$/i, label: 'TikTok' },
  { id: 'youtube', re: /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i, label: 'YouTube' },
  { id: 'twitter', re: /(^|\.)(twitter\.com|x\.com|t\.co)$/i, label: 'X/Twitter' },
  { id: 'facebook', re: /(^|\.)(facebook\.com|fb\.watch|fb\.com)$/i, label: 'Facebook' },
  { id: 'kwai', re: /(^|\.)(kwai\.com|kwai\.video|kw\.ai)$/i, label: 'Kwai' },
  { id: 'pinterest', re: /(^|\.)(pinterest\.com|pin\.it)$/i, label: 'Pinterest' },
  { id: 'reddit', re: /(^|\.)(reddit\.com|redd\.it)$/i, label: 'Reddit' },
  { id: 'vimeo', re: /(^|\.)(vimeo\.com)$/i, label: 'Vimeo' },
  { id: 'twitch', re: /(^|\.)(twitch\.tv|clips\.twitch\.tv)$/i, label: 'Twitch' },
  { id: 'dailymotion', re: /(^|\.)(dailymotion\.com|dai\.ly)$/i, label: 'Dailymotion' },
  { id: 'streamable', re: /(^|\.)(streamable\.com)$/i, label: 'Streamable' },
  { id: 'threads', re: /(^|\.)(threads\.net|threads\.com)$/i, label: 'Threads' },
  { id: 'tumblr', re: /(^|\.)(tumblr\.com)$/i, label: 'Tumblr' },
  { id: 'bsky', re: /(^|\.)(bsky\.app)$/i, label: 'Bluesky' },
  { id: 'loom', re: /(^|\.)(loom\.com)$/i, label: 'Loom' },
  { id: 'vk', re: /(^|\.)(vk\.com|vkvideo\.ru)$/i, label: 'VK' },
  { id: 'rumble', re: /(^|\.)(rumble\.com)$/i, label: 'Rumble' },
  { id: 'odysee', re: /(^|\.)(odysee\.com)$/i, label: 'Odysee' },
];

export function detectPlatform(rawUrl) {
  try {
    const url = new URL(String(rawUrl).trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    for (const p of PLATFORM_PATTERNS) {
      if (p.re.test(host) || p.re.test(url.hostname.toLowerCase())) return p;
    }
    return null;
  } catch {
    return null;
  }
}

export function isPlatformUrl(rawUrl) {
  return Boolean(detectPlatform(rawUrl));
}

function ytDlpPath() {
  if (process.env.YT_DLP_PATH) return process.env.YT_DLP_PATH;
  if (process.platform === 'win32') {
    const local = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe');
    if (existsSync(/* turbopackIgnore: true */ local)) return local;
    const local2 = join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python312', 'Scripts', 'yt-dlp.exe');
    if (existsSync(/* turbopackIgnore: true */ local2)) return local2;
    return 'yt-dlp';
  }
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const candidates = [
    join(home, '.local', 'bin', 'yt-dlp'),
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
  ];
  for (const c of candidates) {
    if (existsSync(/* turbopackIgnore: true */ c)) return c;
  }
  return 'yt-dlp';
}

function resolveCookiesFile(options = {}) {
  const candidates = [
    options.cookiesFile,
    process.env.YT_DLP_COOKIES,
    process.env.COOKIES_FILE,
    process.env.YOUTUBE_COOKIES,
    process.env.TIKTOK_COOKIES,
    process.env.INSTAGRAM_COOKIES,
  ];
  for (const c of candidates) {
    if (c && existsSync(/* turbopackIgnore: true */ c)) return c;
  }
  // padrão no PC do bot: dados/cookies.txt (exportado do navegador)
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const localCandidates = [
    join(process.cwd(), 'dados', 'cookies.txt'),
    join(process.cwd(), 'cookies.txt'),
    home ? join(home, '.config', 'yt-dlp', 'cookies.txt') : null,
  ].filter(Boolean);
  for (const c of localCandidates) {
    if (existsSync(/* turbopackIgnore: true */ c)) return c;
  }
  return null;
}

const ALLOWED_BROWSERS = new Set(['chrome', 'chromium', 'edge', 'firefox', 'brave', 'opera', 'vivaldi']);
export function resolveCookiesBrowser(options = {}) {
  const raw = String(options.cookiesBrowser || options.cookiesFromBrowser || process.env.YT_DLP_BROWSER || '').trim().toLowerCase();
  if (!raw) return null;
  const [name] = raw.split(':');
  return ALLOWED_BROWSERS.has(name) ? raw : null;
}

export function isCookieLockError(text) {
  return /could not copy.*cookie database|cookie database|issues\/7271/i.test(String(text || ''));
}

export function isCookieDecryptError(text) {
  return /failed to decrypt|could not decrypt|decryption failed|app-bound/i.test(String(text || ''));
}

/** Converte qualquer cookies.txt (espaços/tabs) para Netscape válido, preservando #HttpOnly_. */
export function normalizeNetscapeCookies(rawText) {
  const raw = String(rawText || '').replace(/\r\n?/g, '\n');
  const outLines = [];
  const domains = new Set();
  for (const rawLine of raw.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const isHttpOnly = line.startsWith('#HttpOnly_');
    if (line.startsWith('#') && !isHttpOnly) continue; // comentário normal
    const parts = line.includes('\t') ? line.split('\t') : line.split(/\s+/);
    if (parts.length < 6) continue;
    // Netscape: domain  include  path  secure  expires  name  value
    const domain = parts[0];
    const include = parts[1];
    const path = parts[2] || '/';
    const secure = (parts[3] || 'FALSE').toUpperCase();
    const expires = parts[4] || '0';
    const name = parts[5];
    const value = parts.slice(6).join(' ') || '';
    outLines.push([domain, include || 'FALSE', path, secure, expires, name, value].join('\t'));
    domains.add(domain.replace(/^#HttpOnly_/i, ''));
  }
  const content = '# Netscape HTTP Cookie File\n' + outLines.join('\n') + (outLines.length ? '\n' : '');
  return { content, count: outLines.length, domains: [...domains] };
}

function buildYtDlpArgs({ url, outTemplate, maxBytes, cookiesFile, cookiesBrowser = null, playerClient = null, format = null, audioOnly = false }) {
  const args = [
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--socket-timeout', '12',
    '--retries', '3',
    '--fragment-retries', '3',
    '--concurrent-fragments', '4',
    '--max-filesize', String(Math.floor(maxBytes / (1024 * 1024))) + 'M',
    '-o', outTemplate,
    '--restrict-filenames',
    '--no-part',
  ];
  if (audioOnly) {
    args.push('--print', 'after_move:%(title)s');
    args.push('--print', 'after_move:%(uploader)s');
    args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
  } else {
    args.push('--print', 'after_move:%(title)s');
    args.push('--print', 'after_move:%(height)s');
    args.push('--print', 'after_move:%(fps)s');
    args.push('--print', 'after_move:%(vcodec)s');
    args.push('--print', 'after_move:%(acodec)s');
    args.push('--print', 'after_move:%(format_id)s');
    // Melhor qualidade possível: sem teto de altura, prefere MP4/M4A (compatível com WhatsApp)
    args.push('--merge-output-format', 'mp4');
    args.push('--remux-video', 'mp4');
    args.push('--format-sort', 'res,ext:mp4:m4a,codec:h264,codec:aac');
    args.push('-f', format || 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best');
  }
  // cookies: yt-dlp ignora clientes android/ios quando há cookies — não forçar player_client nesse caso
  const cb = resolveCookiesBrowser({ cookiesBrowser });
  if (cookiesFile && existsSync(/* turbopackIgnore: true */ cookiesFile)) {
    args.push('--cookies', cookiesFile);
  } else if (cb) {
    args.push('--cookies-from-browser', cb);
  } else if (playerClient) {
    args.push('--extractor-args', `youtube:player_client=${playerClient}`);
  }
  // YouTube 2026: ajuda a resolver desafios JS (sem runtime, alguns formatos somem)
  args.push('--remote-components', 'ejs:github');
  args.push(url);
  return args;
}

async function runYtDlpWithFallback({ url, outTemplate, maxBytes, cookiesFile, cookiesBrowser = null, audioOnly = false, timeout = 120_000, dir }) {
  const clients = [null, 'android', 'ios', 'tv', 'web'];
  const cleanDir = async () => {
    try {
      const files = await readdir(dir).catch(() => []);
      for (const f of files) await rm(join(dir, f), { force: true }).catch(() => {});
    } catch {}
  };
  // Se não passou cookiesFile explicitamente, tenta achar cookies.txt válido local para fallback
  const fallbackCookies = resolveCookiesFile({}) || null;
  const currentBrowser = resolveCookiesBrowser({ cookiesBrowser });
  const cookieBrowserLockError = (txt) => isCookieLockError(txt) || isCookieDecryptError(txt);
  let cookieLockSeen = false;

  // Tentativa extra especial: se cookies do navegador falharem por trava (#7271), tenta cookies.txt ou modo anônimo
  const queue = [];
  if (cookiesFile && existsSync(/* turbopackIgnore: true */ cookiesFile)) {
    queue.push({ kind: 'file', value: cookiesFile });
  } else if (currentBrowser) {
    queue.push({ kind: 'browser', value: currentBrowser });
  }
  if (fallbackCookies && !queue.some(q => q.kind === 'file' && q.value === fallbackCookies)) {
    queue.push({ kind: 'file', value: fallbackCookies });
  }
  // Tenta clients sem cookies (ou com cookies.txt se anônimo falhou) para formatos
  for (const c of clients) {
    queue.push({ kind: 'client', value: c, withFile: (c === null && fallbackCookies) ? fallbackCookies : null });
  }

  let lastError = null;
  let lastStderr = '';
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const useFile = item.kind === 'file' ? item.value : item.kind === 'client' ? item.withFile : null;
    const useBrowser = item.kind === 'browser' ? item.value : null;
    const clientArg = useBrowser || useFile ? null : item.value;
    const args = buildYtDlpArgs({ url, outTemplate, maxBytes, cookiesFile: useFile, cookiesBrowser: useBrowser, playerClient: clientArg, audioOnly });
    const { code, stderr, stdout } = await runYtDlp(args, timeout, { directory: dir, maxBytes });
    if (code === 0) return { code, stderr, stdout, playerClient: clientArg, usedCookies: useBrowser || useFile };
    lastStderr = stderr || stdout || '';
    lastError = new Error(friendlyYtError(lastStderr, 'YouTube'));

    // Se cookies do navegador travaram (#7271), pula qualquer outra tentativa com navegador
    if (useBrowser && cookieBrowserLockError(lastStderr)) {
      cookieLockSeen = true;
      await cleanDir();
      continue;
    }
    // Cookies inválidos/expirados: também avança para tentativa sem cookies em vez de insistir neles
    if (useFile && /does not look like a Netscape format cookies file|Invalid cookie file|cookie file.*(invalid|corrupt)/i.test(lastStderr)) {
      await cleanDir();
      continue;
    }
    // Se não é erro de formato/login/bot, não adianta trocar de cliente
    if (!/format is not available|no video formats|requested format|bot|sign in|login|cookies|403|forbidden|blocked|only images|no supported javascript|age-restricted/i.test(lastStderr)) {
      // só continua se ainda tem itens na fila úteis
      if (i + 1 >= queue.length) break;
    }
    await cleanDir();
  }
  if (cookieLockSeen) {
    throw new Error(friendlyYtError('ERROR: Could not copy Chrome cookie database #7271', 'YouTube'));
  }
  throw lastError || new Error('Não consegui baixar esse vídeo. Tente outro link público.');
}

function runYtDlp(args, timeout = 90_000, guard = null) {
  return new Promise((resolve, reject) => {
    const bin = ytDlpPath();
    let child;
    try {
      child = spawn(/* turbopackIgnore: true */ bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch {
      reject(new Error('yt-dlp não encontrado. Windows: winget install yt-dlp.yt-dlp; Linux/macOS: pip install -U yt-dlp.'));
      return;
    }
    let stdout = '';
    let stderr = '';
    let exceeded = false;
    let checking = false;
    const stop = () => { clearTimeout(timer); if (watchdog) clearInterval(watchdog); };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('O download demorou demais (tempo limite). Tente um vídeo mais curto ou aguarde a internet melhorar.'));
    }, timeout);
    const watchdog = guard?.directory ? setInterval(async () => {
      if (checking || exceeded) return;
      checking = true;
      try {
        const files = await readdir(guard.directory);
        let total = 0;
        for (const filename of files) {
          const info = await stat(join(guard.directory, filename)).catch(() => null);
          if (info?.isFile()) total += info.size;
          if (total > guard.maxBytes) {
            exceeded = true;
            child.kill('SIGKILL');
            break;
          }
        }
      } catch {} finally { checking = false; }
    }, 250) : null;
    child.stdout.on('data', c => { if (stdout.length < 100_000) stdout += c.toString(); });
    child.stderr.on('data', c => { if (stderr.length < 30_000) stderr += c.toString(); });
    child.once('error', error => {
      stop();
      reject(error.code === 'ENOENT'
        ? new Error('yt-dlp não encontrado. Windows: winget install yt-dlp.yt-dlp; Linux/macOS: pip install -U yt-dlp.')
        : new Error('Falha ao executar yt-dlp: ' + (error.message || error)));
    });
    child.once('close', code => {
      stop();
      if (exceeded) reject(new Error('O vídeo excedeu o limite de segurança; download interrompido.'));
      else resolve({ code, stdout, stderr });
    });
  });
}

function friendlyYtError(stderr, platform) {
  const text = String(stderr || '');
  if (isCookieLockError(text)) {
    return (
      `O navegador (Chrome/Edge/Brave) bloqueou o arquivo de cookies (erro #7271 do yt-dlp).\n` +
      'No Windows, Chrome mantém a base de cookies trancada enquanto está aberto (mesmo só com ícone perto do relógio) e usa criptografia App-Bound.\n' +
      'Como resolver no painel do bot (127.0.0.1:3001) → aba *Login YouTube*:\n' +
      '• Use o botão *Importar do Firefox* (funciona com ele aberto), OU\n' +
      '• No Chrome: instale a extensão *Get cookies.txt LOCALLY*, copie os cookies no YouTube e cole em *Colar cookies.txt* (funciona 100% com Chrome moderno).'
    );
  }
  if (isCookieDecryptError(text)) {
    return (
      `Não consegui ler os cookies do Chrome porque ele criptografa (Chrome 127+ App-Bound Encryption).\n` +
      'Solução rápida: na aba *Login YouTube* do painel, cole o cookies.txt da extensão *Get cookies.txt LOCALLY* ou use Firefox.'
    );
  }
  if (/sign in|login|not a bot|empty media|not granting access|private|age-restricted|login required/i.test(text)) {
    return (
      `O ${platform || 'site'} pediu login/cookies para esse vídeo.\n` +
      'Tente um vídeo *público* (Reels/TikTok/Shorts abertos) ou, se for seu, exporte os cookies do navegador.\n' +
      'Dica: vídeos privados ou com restrição de idade não baixam sem cookies.'
    );
  }
  if (/requested format is not available|no video formats|format is not available|only images are available/i.test(text)) {
    return (
      `Não achei formato de vídeo disponível nesse link do ${platform || 'site'}.\n` +
      'Isso costuma ser bloqueio do YouTube (IP/bot) ou vídeo com login/+18.\n' +
      'Soluções:\n' +
      '1) Atualize o yt-dlp: `yt-dlp -U`\n' +
      '2) Conecte seus cookies: exporte do navegador (extensão Get cookies.txt) e salve como `dados/cookies.txt` no PC do bot (ou defina YT_DLP_COOKIES no .env)\n' +
      '3) Tente outro link público (Reels/TikTok/Shorts abertos).'
    );
  }
  if (/unsupported url|is not a valid url|unable to extract/i.test(text)) {
    return 'Esse link não parece ser de Instagram, TikTok ou YouTube. Envie o link completo do Reels/TikTok/Shorts.';
  }
  if (/http error 403|forbidden|blocked/i.test(text)) {
    return `O ${platform || 'site'} bloqueou o download agora. Aguarde um pouco e tente outro link público.`;
  }
  if (/file is larger than max-filesize|filesize/i.test(text)) {
    return `Esse vídeo é grande demais mesmo na melhor qualidade (limite de segurança). Tente um vídeo mais curto ou use !musica para só o áudio.`;
  }
  if (/enoent|not found|no such file/i.test(text)) {
    return (
      'yt-dlp não está instalado no PC.\n' +
      'Windows: winget install yt-dlp.yt-dlp\n' +
      'Linux/Mac: pip install -U yt-dlp\n' +
      'Reinicie o bot depois.'
    );
  }
  const short = text.split('\n').filter(Boolean).slice(-3).join(' ').slice(0, 220);
  return short
    ? `Não consegui baixar esse vídeo do ${platform || 'site'}. ${short}`
    : `Não consegui baixar esse vídeo do ${platform || 'site'}. Tente outro link público de Reels/TikTok/Shorts.`;
}

export async function downloadPlatformVideo(rawUrl, options = {}) {
  const platform = detectPlatform(rawUrl);
  if (!platform) {
    throw new Error(
      'Envie um link de *Instagram Reels*, *TikTok* ou *YouTube/Shorts*.\n' +
      `Exemplo: ${options.prefix || '!'}b https://www.instagram.com/reel/...`
    );
  }

  const url = new URL(String(rawUrl).trim());
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('Use um link HTTPS público da plataforma, sem credenciais ou porta alternativa.');
  }

  const dir = await mkdtemp(join(tmpdir(), 'bmax-dl-'));
  const outTemplate = join(dir, 'video.%(ext)s');
  const maxBytes = Math.min(MAX_VIDEO_BYTES, Math.max(1, Number(options.maxBytes) || MAX_VIDEO_BYTES));

  try {
    const cookiesBrowser = resolveCookiesBrowser(options);
    const cookiesFile = resolveCookiesFile(options);

    if (options.runImpl) {
      const args = buildYtDlpArgs({ url: url.toString(), outTemplate, maxBytes, cookiesFile, cookiesBrowser, playerClient: null });
      const result = await options.runImpl(args, platform, dir, outTemplate);
      if (!result || !Buffer.isBuffer(result.buffer) || result.buffer.length > maxBytes || result.size > maxBytes) {
        throw new Error('O vídeo excedeu o limite de segurança.');
      }
      return result;
    }

    const { stderr, stdout } = await runYtDlpWithFallback({
      url: url.toString(),
      outTemplate,
      maxBytes,
      cookiesFile,
      cookiesBrowser,
      audioOnly: false,
      timeout: options.timeout || 120_000,
      dir,
    });

    const files = await readdir(dir);
    const videoName = files.find(f => /\.(mp4|mkv|webm|mov|m4v)$/i.test(f)) || files.find(f => !f.endsWith('.part'));
    if (!videoName) {
      throw new Error(friendlyYtError(stderr || 'Nenhum arquivo foi gerado.', platform.label));
    }

    const filePath = join(dir, videoName);
    const info = await stat(filePath);
    if (info.size < 256) {
      throw new Error('O vídeo baixado ficou vazio. Tente outro link público.');
    }
    if (info.size > maxBytes) {
      throw new Error(`O vídeo tem ${(info.size / (1024 * 1024)).toFixed(1)} MB. Limite: ${Math.round(maxBytes / (1024 * 1024))} MB. Tente um Reels/Shorts mais curto.`);
    }

    const buffer = await readFile(filePath);
    const lines = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const title = (lines[0] || '').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 80);
    const height = Number(lines[1] || 0) || null;
    const fps = Number(lines[2] || 0) || null;
    const vcodec = (lines[3] || '').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 30) || null;
    const acodec = (lines[4] || '').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 30) || null;
    const formatId = (lines[5] || '').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 40) || null;
    const qualityLabel = height ? `${height}p${fps ? ` · ${fps}fps` : ''}` : 'melhor qualidade';

    return {
      buffer,
      size: info.size,
      platform: platform.label,
      platformId: platform.id,
      title,
      url: url.toString(),
      ext: videoName.split('.').pop() || 'mp4',
      quality: qualityLabel,
      height,
      fps,
      vcodec,
      acodec,
      formatId,
    };
  } finally {
    try {
      await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    } catch {}
  }
}

export function isPublicIPv4(address) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 192 && b === 0 && c === 2) || (a === 192 && b === 88 && c === 99) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113)) return false;
  return true;
}

function safeDownloadUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) throw new Error('Envie um link HTTPS público e direto para um arquivo MP4.');
  let url;
  try { url = new URL(input.trim()); } catch { throw new Error('Não reconheci o endereço. Envie um link HTTPS direto terminado em .mp4.'); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !host || /(?:^|\.)(?:localhost|local|internal|test|lan|home|invalid)$/.test(host) || host.endsWith('.localhost')) {
    throw new Error('Por segurança, só aceito links HTTPS públicos, sem login embutido ou portas alternativas.');
  }
  if (isIP(host) === 6) throw new Error('Links IPv6 diretos não são aceitos. Use um domínio HTTPS público.');
  url.hash = '';
  return url;
}

function publicLookup(host) {
  return lookup(host, { family: 4, all: true, verbatim: true }).then(addresses => {
    if (!addresses.length || addresses.some(address => !isPublicIPv4(address.address))) throw new Error('O endereço não aponta para um servidor público seguro.');
    return addresses[0];
  }).catch(error => {
    if (error.message.includes('público seguro')) throw error;
    throw new Error('Não consegui validar o domínio para um download seguro.');
  });
}

function requestMp4(url, address, redirects) {
  return new Promise((resolve, reject) => {
    const options = {
      protocol: 'https:', hostname: url.hostname, port: 443, method: 'GET', path: url.pathname + url.search, agent: false,
      servername: isIP(url.hostname) ? undefined : url.hostname,
      lookup: (_host, opts, callback) => {
        if (opts && typeof opts === 'object' && opts.all) callback(null, [address]);
        else callback(null, address.address, 4);
      },
      headers: { Accept: 'video/mp4', 'Accept-Encoding': 'identity', 'User-Agent': 'Bmax-2.0-WhatsAppBot/2.0', Connection: 'close' },
    };
    const req = https.request(options, res => {
      const status = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = res.headers.location;
        res.resume();
        if (!location || redirects >= 3) {
          reject(new Error('O servidor redirecionou muitas vezes. Use o endereço direto do vídeo.'));
          return;
        }
        let next;
        try { next = safeDownloadUrl(new URL(location, url).toString()); } catch (e) { reject(e); return; }
        resolve(publicLookup(next.hostname).then(nextAddress => requestMp4(next, nextAddress, redirects + 1)));
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(status === 404 ? 'O arquivo MP4 não foi encontrado.' : 'O servidor do vídeo recusou o download (HTTP ' + status + ').'));
        return;
      }
      const mime = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (mime !== 'video/mp4' && mime !== 'application/mp4') {
        res.resume();
        reject(new Error('Este endereço não é um arquivo MP4 direto. Para Instagram/TikTok/YouTube use !b com o link do Reels/TikTok/Shorts.'));
        return;
      }
      const length = Number(res.headers['content-length'] || 0);
      if (length > MAX_PUBLIC_VIDEO) {
        res.resume();
        reject(new Error('O vídeo ultrapassa o limite de 50 MB para links .mp4 diretos.'));
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', chunk => {
        total += chunk.length;
        if (total > MAX_PUBLIC_VIDEO) {
          req.destroy(new Error('O vídeo ultrapassa o limite de 50 MB.'));
          return;
        }
        chunks.push(chunk);
      });
      res.once('error', reject);
      res.once('end', () => {
        const video = Buffer.concat(chunks, total);
        if (video.length < 16 || video.toString('ascii', 4, 8) !== 'ftyp') {
          reject(new Error('O arquivo recebido não passou na validação MP4.'));
        } else {
          resolve({ buffer: video, size: video.length, url: url.hostname, platform: 'Link direto', title: '' });
        }
      });
    });
    req.setTimeout(10_000, () => req.destroy(new Error('O servidor do vídeo demorou demais para responder.')));
    req.once('error', error => reject(
      error.message.includes('50 MB') || error.message.includes('demorou demais')
        ? error
        : new Error('Não consegui baixar este vídeo. Confira o link HTTPS público e tente novamente.')
    ));
    req.end();
  });
}

export async function downloadDirectMp4(input) {
  const url = safeDownloadUrl(input);
  if (!/\.mp4$/i.test(url.pathname)) {
    throw new Error('Use um link direto terminado em .mp4, ou um link de Instagram/TikTok/YouTube com o comando de download.');
  }
  const address = await publicLookup(url.hostname);
  return requestMp4(url, address, 0);
}

export async function downloadAudio(rawUrl, options = {}) {
  const platform = detectPlatform(rawUrl);
  const urlText = String(rawUrl || '').trim().split(/\s/)[0];
  if (!urlText) {
    throw new Error(`Use ${options.prefix || '!'}musica <link ou nome> para baixar o áudio em MP3.`);
  }

  // Se não for URL de plataforma, tenta busca por nome no YouTube (ytsearch1)
  let target = urlText;
  let isSearch = false;
  try {
    const u = new URL(urlText);
    if (u.protocol !== 'https:' || u.username || u.password) throw new Error('bad');
    target = u.toString();
  } catch {
    // busca por texto
    isSearch = true;
    target = `ytsearch1:${String(rawUrl || '').trim().slice(0, 120)}`;
  }

  const dir = await mkdtemp(join(tmpdir(), 'bmax-audio-'));
  const outTemplate = join(dir, 'audio.%(ext)s');
  const maxBytes = Math.min(MAX_VIDEO_BYTES, Math.max(1, Number(options.maxBytes) || MAX_VIDEO_BYTES));

  try {
    const cookiesBrowser = resolveCookiesBrowser(options);
    const cookiesFile = resolveCookiesFile(options);
    const { stderr, stdout } = await runYtDlpWithFallback({
      url: target,
      outTemplate,
      maxBytes,
      cookiesFile,
      cookiesBrowser,
      audioOnly: true,
      timeout: options.timeout || 120_000,
      dir,
    });

    const files = await readdir(dir);
    const audioName = files.find(f => /\.(mp3|m4a|ogg|opus|wav)$/i.test(f));
    if (!audioName) {
      throw new Error('Não consegui extrair o áudio desse link. Tente outro link público.');
    }
    const filePath = join(dir, audioName);
    const info = await stat(filePath);
    if (info.size < 256) throw new Error('O áudio baixado ficou vazio. Tente outro link.');
    if (info.size > maxBytes) {
      throw new Error(`O áudio tem ${(info.size / (1024 * 1024)).toFixed(1)} MB (limite ${Math.round(maxBytes / (1024 * 1024))} MB). Tente um trecho mais curto.`);
    }
    const buffer = await readFile(filePath);
    const lines = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const title = (lines[lines.length - 2] || lines[lines.length - 1] || '').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 90);
    const artist = (lines.length >= 2 ? lines[lines.length - 1] : '').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 60);

    return {
      buffer,
      size: info.size,
      platform: platform?.label || (isSearch ? 'YouTube' : 'Link'),
      platformId: platform?.id || (isSearch ? 'youtube' : 'direct'),
      title: title || 'Áudio',
      artist: artist && artist !== title ? artist : '',
      url: urlText,
      ext: audioName.split('.').pop() || 'mp3',
      mimetype: audioName.endsWith('.m4a') ? 'audio/mp4' : audioName.endsWith('.ogg') || audioName.endsWith('.opus') ? 'audio/ogg; codecs=opus' : 'audio/mpeg',
    };
  } finally {
    try { await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }); } catch {}
  }
}

export async function downloadVideo(rawUrl, options = {}) {
  const text = String(rawUrl || '').trim().split(/\\s/)[0];
  if (!text) {
    throw new Error(
      `Envie o link do vídeo.\n` +
      `Ex.: ${options.prefix || '!'}b https://www.instagram.com/reel/...\n` +
      `${options.prefix || '!'}b https://www.tiktok.com/@user/video/...\n` +
      `${options.prefix || '!'}b https://youtube.com/shorts/...`
    );
  }
  if (isPlatformUrl(text)) {
    return downloadPlatformVideo(text, options);
  }
  try {
    return await downloadDirectMp4(text);
  } catch (error) {
    if (detectPlatform(text)) throw error;
    throw new Error(
      String(error?.message || error) +
      `\n\nPara Instagram, TikTok ou YouTube, envie o link do Reels/TikTok/Shorts com ${options.prefix || '!'}b`
    );
  }
}

export { ytDlpPath, friendlyYtError, resolveCookiesFile, buildYtDlpArgs };
