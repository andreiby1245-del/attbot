import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import https from 'node:https';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOWNLOAD_ADMIN_MESSAGE, redactNetworkInfo } from './privacy.mjs';

const moduleDir = dirname(fileURLToPath(import.meta.url));

export const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // melhor qualidade: até 200 MB (envia como documento se >16 MB)
const MAX_PUBLIC_VIDEO = 50 * 1024 * 1024; // links .mp4 diretos continuam limitados por segurança

const TWITTER_MIRROR_RE = /(^|\.)(fxtwitter\.com|vxtwitter\.com|fixupx\.com|fixvx\.com|twittpr\.com|xcancel\.com)$/i;
const TWITTER_HOST_RE = /(^|\.)(twitter\.com|x\.com|t\.co|fxtwitter\.com|vxtwitter\.com|fixupx\.com|fixvx\.com|twittpr\.com|xcancel\.com)$/i;
const TWIMG_VIDEO_RE = /(^|\.)twimg\.com$/i;

const PLATFORM_PATTERNS = [
  { id: 'instagram', re: /(^|\.)instagram\.com$/i, label: 'Instagram' },
  { id: 'tiktok', re: /(^|\.)(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)$/i, label: 'TikTok' },
  { id: 'youtube', re: /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i, label: 'YouTube' },
  { id: 'twitter', re: TWITTER_HOST_RE, label: 'X/Twitter' },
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

const BARE_PLATFORM_RE = /\b((?:www\.|m\.|mobile\.)?(?:x\.com|twitter\.com|t\.co|fxtwitter\.com|vxtwitter\.com|fixupx\.com|fixvx\.com|twittpr\.com|xcancel\.com|instagram\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch|kwai\.com|reddit\.com|redd\.it|vimeo\.com|streamable\.com|threads\.net|threads\.com|bsky\.app)\/[^\s"'<>]+)/i;

/** Extrai o primeiro link http(s) (ou domínio de plataforma sem https://) de um texto, removendo pontuação colada no final. */
export function extractUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const match = raw.match(/https?:\/\/[^\s"'<>]+/i);
  if (match) return match[0].replace(/[.,;!?)\]}>]+$/, '');
  const bare = raw.match(BARE_PLATFORM_RE);
  if (bare) return `https://${bare[1].replace(/[.,;!?)\]}>]+$/, '')}`;
  return '';
}

export function detectPlatform(rawUrl) {
  try {
    const url = new URL(extractUrl(rawUrl));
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

/**
 * Normaliza links do X/Twitter (mobile.x.com, twitter.com, fxtwitter, fixupx, vxtwitter, http://)
 * para https://x.com/... e extrai { tweetId, user, mediaIndex } quando for um post.
 */
export function parseTwitterStatusUrl(rawUrl) {
  try {
    const url = new URL(extractUrl(rawUrl));
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!TWITTER_HOST_RE.test(host) || /(^|\.)t\.co$/i.test(host)) return null;
    const path = url.pathname;
    let match = path.match(/^\/(?:i\/web\/|i\/)?status(?:es)?\/(\d{1,25})(?:\/video\/(\d{1,2}))?/i);
    if (match) {
      const explicitIdx = match[2] ? Math.max(1, Number(match[2])) : null;
      return {
        user: 'i',
        tweetId: match[1],
        mediaIndex: explicitIdx || 1,
        playlistItem: explicitIdx,
        canonicalUrl: `https://x.com/i/status/${match[1]}${explicitIdx ? `/video/${explicitIdx}` : ''}`,
      };
    }
    match = path.match(/^\/([A-Za-z0-9_]{1,25})\/status(?:es)?\/(\d{1,25})(?:\/video\/(\d{1,2}))?/i);
    if (match) {
      const explicitIdx = match[3] ? Math.max(1, Number(match[3])) : null;
      return {
        user: match[1],
        tweetId: match[2],
        mediaIndex: explicitIdx || 1,
        playlistItem: explicitIdx,
        canonicalUrl: `https://x.com/${match[1]}/status/${match[2]}${explicitIdx ? `/video/${explicitIdx}` : ''}`,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizePlatformUrl(rawUrl) {
  const cleaned = extractUrl(rawUrl);
  const url = new URL(cleaned);
  if (url.protocol === 'http:') url.protocol = 'https:';
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (TWITTER_MIRROR_RE.test(host) || host === 'mobile.twitter.com' || host === 'mobile.x.com') {
    url.hostname = 'x.com';
  }
  return url;
}

function ytDlpPath() {
  if (process.env.YT_DLP_PATH) return process.env.YT_DLP_PATH;
  if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
  const binName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const localBotBin = join(moduleDir, binName);
  if (existsSync(/* turbopackIgnore: true */ localBotBin)) return localBotBin;
  const cwdBin = join(process.cwd(), binName);
  if (existsSync(/* turbopackIgnore: true */ cwdBin)) return cwdBin;

  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || '';
    const profile = process.env.USERPROFILE || process.env.HOME || '';
    const candidates = [
      join(localApp, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'),
      ...['Python314', 'Python313', 'Python312', 'Python311', 'Python310'].map(py => join(localApp, 'Programs', 'Python', py, 'Scripts', 'yt-dlp.exe')),
      profile ? join(profile, 'scoop', 'shims', 'yt-dlp.exe') : '',
      'C:\\ProgramData\\chocolatey\\bin\\yt-dlp.exe',
    ].filter(Boolean);
    for (const c of candidates) {
      if (existsSync(/* turbopackIgnore: true */ c)) return c;
    }
    return 'yt-dlp';
  }
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const candidates = [
    home ? join(home, '.local', 'bin', 'yt-dlp') : '',
    '/opt/homebrew/bin/yt-dlp',
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(/* turbopackIgnore: true */ c)) return c;
  }
  return 'yt-dlp';
}

function ffmpegBin() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

let ffmpegChecked = null;
function hasFfmpeg() {
  if (ffmpegChecked !== null) return ffmpegChecked;
  try {
    const res = spawnSync(/* turbopackIgnore: true */ ffmpegBin(), ['-version'], { stdio: 'ignore', timeout: 4000, windowsHide: true });
    ffmpegChecked = res.status === 0;
  } catch {
    ffmpegChecked = false;
  }
  return ffmpegChecked;
}

function resolveCookiesFile(options = {}) {
  const candidates = [
    options.cookiesFile,
    process.env.YT_DLP_COOKIES,
    process.env.COOKIES_FILE,
    process.env.YOUTUBE_COOKIES,
    process.env.TWITTER_COOKIES,
    process.env.X_COOKIES,
    process.env.TIKTOK_COOKIES,
    process.env.INSTAGRAM_COOKIES,
  ];
  for (const c of candidates) {
    if (c && existsSync(/* turbopackIgnore: true */ c)) return c;
  }
  // padrão no PC do bot: dados/cookies.txt (exportado do navegador ou login pelo painel)
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const localCandidates = [
    join(moduleDir, 'dados', 'cookies.txt'),
    join(process.cwd(), 'dados', 'cookies.txt'),
    join(process.cwd(), 'cookies.txt'),
    home ? join(home, '.config', 'yt-dlp', 'cookies.txt') : null,
  ].filter(Boolean);
  for (const c of localCandidates) {
    if (existsSync(/* turbopackIgnore: true */ c)) return c;
  }
  return null;
}

function buildYtDlpArgs({
  url,
  outTemplate,
  maxBytes,
  cookiesFile,
  playerClient = null,
  format = null,
  audioOnly = false,
  platformId = null,
  playlistItem = null,
}) {
  const resolvedPlatform = platformId || detectPlatform(url)?.id || (String(url).startsWith('ytsearch') ? 'youtube' : null);
  const isYoutube = resolvedPlatform === 'youtube';
  const isTwitter = resolvedPlatform === 'twitter';
  const canMerge = hasFfmpeg();

  const args = [
    // Ignora o yt-dlp.conf do PC: um "--cookies-from-browser chrome" lá quebra todo download.
    '--ignore-config',
    ...(isYoutube ? ['--js-runtimes', `node:${process.execPath}`] : []),
    ...(playlistItem ? ['--playlist-items', String(playlistItem)] : ['--no-playlist']),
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
    '--print', 'after_move:%(title)s',
    '--print', 'after_move:%(height)s',
    '--print', 'after_move:%(fps)s',
    '--print', 'after_move:%(vcodec)s',
    '--print', 'after_move:%(acodec)s',
    '--print', 'after_move:%(format_id)s',
    '--print', 'after_move:%(uploader)s',
    '--print', 'after_move:%(duration)s',
  ];

  if (audioOnly) {
    args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
  } else {
    if (canMerge) {
      args.push('--merge-output-format', 'mp4');
      args.push('--remux-video', 'mp4');
    }
    if (isTwitter) {
      // No X/Twitter, os formatos progressivos http-* (ex.: 1080p 10 Mbps) já vêm com vídeo+áudio e bitrate maior que HLS.
      args.push('--format-sort', 'res,proto:https,tbr,vcodec:h264,acodec:aac');
      args.push('-f', format || (canMerge ? 'b[ext=mp4]/b/bv*+ba' : 'b[ext=mp4]/b'));
    } else {
      // Maior resolução primeiro; na mesma resolução prefere H.264/AAC, que o WhatsApp reproduz.
      args.push('--format-sort', 'res,vcodec:h264,fps,acodec:aac');
      args.push('-f', format || (canMerge ? 'bv*+ba/b' : 'b[ext=mp4]/b'));
    }
  }

  // cookies: yt-dlp ignora clientes android/ios quando há cookies — não forçar player_client nesse caso
  if (cookiesFile && existsSync(/* turbopackIgnore: true */ cookiesFile)) {
    args.push('--cookies', cookiesFile);
  } else if (isYoutube && playerClient) {
    args.push('--extractor-args', `youtube:player_client=${playerClient}`);
  }
  if (isYoutube) {
    // YouTube 2026: ajuda a resolver desafios JS (sem runtime, alguns formatos somem)
    args.push('--remote-components', 'ejs:github');
  }
  args.push(url);
  return args;
}

async function runYtDlpWithFallback({
  url,
  outTemplate,
  maxBytes,
  cookiesFile,
  format = null,
  audioOnly = false,
  timeout = 90_000,
  dir,
  platformId = null,
  playlistItem = null,
}) {
  const resolvedPlatform = platformId || detectPlatform(url)?.id || (String(url).startsWith('ytsearch') ? 'youtube' : null);
  const isYoutube = resolvedPlatform === 'youtube';
  const attempts = isYoutube
    ? [
        ...(cookiesFile ? [{ cookiesFile, playerClient: null }] : []),
        ...[null, 'android', 'ios', 'tv'].map(playerClient => ({ cookiesFile: null, playerClient })),
      ]
    : [
        ...(cookiesFile ? [{ cookiesFile, playerClient: null }] : []),
        { cookiesFile: null, playerClient: null },
      ];

  let firstStderr = '';
  for (const attempt of attempts) {
    let args = buildYtDlpArgs({ url, outTemplate, maxBytes, ...attempt, format, audioOnly, platformId: resolvedPlatform, playlistItem });
    // vídeo + áudio + arquivo mesclado ocupam mais que o final enquanto o ffmpeg junta
    let result = await runYtDlp(args, timeout, { directory: dir, maxBytes: maxBytes * 2.5 });
    if (result.code !== 0 && /no such option:? --(js-runtimes|remote-components)/i.test(result.stderr)) {
      // yt-dlp antigo: tenta sem as opções novas
      args = args.filter((a, i) => !['--js-runtimes', '--remote-components'].includes(a) && !['--js-runtimes', '--remote-components'].includes(args[i - 1]));
      result = await runYtDlp(args, timeout, { directory: dir, maxBytes: maxBytes * 2.5 });
    }
    const { code, stderr, stdout } = result;
    if (code === 0) return { code, stderr, stdout, playerClient: attempt.playerClient };
    const output = stderr || stdout || '';
    firstStderr ||= output;
    if (!/format is not available|no video formats|bot|sign in|login|cookies|csrf|403|forbidden|blocked|only images|javascript/i.test(output)) break;
    for (const f of await readdir(dir).catch(() => [])) await rm(join(dir, f), { force: true, recursive: true }).catch(() => {});
  }
  throw new Error(friendlyYtError(firstStderr, detectPlatform(url)?.label || 'YouTube'));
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

/**
 * Remove de qualquer texto que vá para o WhatsApp dados da máquina do bot:
 * endereços de IP (v4/v6), localhost, portas e caminhos de pastas.
 */
/** Erro de uso (link faltando/inválido): é mostrado a quem pediu, ao contrário das falhas internas. */
export function inputError(message) {
  const error = new Error(message);
  error.userFacing = true;
  return error;
}

export function scrubPrivate(input) {
  return redactNetworkInfo(input);
}

/** Mensagem única que as pessoas veem quando um download falha, qualquer que seja o motivo. */
export const DOWNLOAD_FAIL_PUBLIC = DOWNLOAD_ADMIN_MESSAGE;

/** Classifica o erro do yt-dlp para o aviso privado ao Administrador (sem IP, endereço ou caminho). */
export function classifyDownloadFailure(message) {
  const text = String(message || '');
  if (/pediu login|sign in|login required|not a bot|cookies|private|protected|age-restricted|nsfw/i.test(text)) return { kind: 'login', hint: 'O site pediu login. Envie *!youtube* aqui para conectar a conta (é rápido).' };
  if (/yt-dlp não encontrado|Falha ao executar yt-dlp/i.test(text)) return { kind: 'ytdlp', hint: 'O yt-dlp não está instalado ou não abre no PC do bot.' };
  if (/ffmpeg/i.test(text)) return { kind: 'ffmpeg', hint: 'Falta o FFmpeg no PC do bot.' };
  if (/formato|format|bloque|403|forbidden/i.test(text)) return { kind: 'blocked', hint: 'O site recusou o download. Atualize o yt-dlp e, se for o YouTube, reconecte a conta com *!youtube*.' };
  if (/tempo limite|demorou/i.test(text)) return { kind: 'timeout', hint: 'O download passou do tempo limite (internet lenta ou vídeo muito grande).' };
  if (/limite|MB|grande|excedeu/i.test(text)) return { kind: 'size', hint: 'O vídeo passou do limite de tamanho.' };
  if (/não tem vídeo|nao tem video|apagado|não foi encontrado/i.test(text)) return { kind: 'novideo', hint: 'O post não tem vídeo ou foi apagado.' };
  return { kind: 'other', hint: 'Falha não identificada. Veja o painel do bot (aba de logs).' };
}

function friendlyYtError(stderr, platform) {
  const text = String(stderr || '');
  const site = platform || 'site';
  if (/cookie database|decrypt with DPAPI|app.bound/i.test(text)) {
    return `Não consegui ler a sessão salva do navegador (${site}). Reconecte a conta com !youtube.`;
  }
  if (/no video could be found|does not contain any video|only photos|no media/i.test(text)) {
    return `Esse post do ${site} não tem vídeo (só texto ou foto).`;
  }
  if (/sign in|login|cookies|not a bot|empty media|not granting access|private|protected|not authorized|age-restricted|nsfw|sensitive|login required/i.test(text)) {
    return `O ${site} pediu login para esse vídeo. Conecte a conta do ${site} (comando !youtube ou painel → Login).`;
  }
  if (/requested format is not available|no video formats|format is not available|only images are available/i.test(text)) {
    return `Não achei formato de vídeo disponível nesse link do ${site} (bloqueio temporário ou vídeo com login). Atualize o yt-dlp e reconecte a conta.`;
  }
  if (/unsupported url|is not a valid url|unable to extract/i.test(text)) {
    return 'Esse link não parece ser de Instagram, TikTok, YouTube ou X (Twitter).';
  }
  if (/http error 403|forbidden|blocked/i.test(text)) {
    return `O ${site} bloqueou o download agora.`;
  }
  if (/file is larger than max-filesize|filesize/i.test(text)) {
    return 'Esse vídeo é grande demais mesmo na melhor qualidade (limite de segurança).';
  }
  if (/ffmpeg (is )?not (installed|found)/i.test(text)) {
    return 'Falta o FFmpeg no PC do bot.';
  }
  const short = scrubPrivate(text.split('\n').filter(Boolean).slice(-3).join(' ')).slice(0, 220);
  return short
    ? `Não consegui baixar esse vídeo do ${site}. ${short}`
    : `Não consegui baixar esse vídeo do ${site}.`;
}

/**
 * Testa se a conta conectada realmente libera o YouTube (usa um vídeo público curto).
 * Devolve { ok, message } — o texto nunca traz endereço, IP ou caminho.
 */
export async function testYoutubeAccess({ cookiesFile = null, timeout = 45_000 } = {}) {
  const file = cookiesFile || resolveCookiesFile({});
  if (!file || !existsSync(file)) return { ok: false, message: 'Nenhuma conta conectada ainda.' };
  const args = [
    '--ignore-config', '--js-runtimes', `node:${process.execPath}`,
    '--remote-components', 'ejs:github',
    '--no-playlist', '--no-warnings', '--simulate', '--skip-download', '--socket-timeout', '12',
    '--print', '%(title)s', '--cookies', file,
    'https://www.youtube.com/watch?v=jNQXAC9IVRw',
  ];
  try {
    let result = await runYtDlp(args, timeout);
    if (result.code !== 0 && /no such option:? --(js-runtimes|remote-components)/i.test(result.stderr)) {
      const stripped = args.filter((a, i) => !['--js-runtimes', '--remote-components'].includes(a) && !['--js-runtimes', '--remote-components'].includes(args[i - 1]));
      result = await runYtDlp(stripped, timeout);
    }
    if (result.code === 0) return { ok: true, message: 'Conta funcionando: o YouTube liberou o vídeo de teste.' };
    const out = result.stderr || result.stdout || '';
    if (/sign in|login|not a bot|cookies/i.test(out)) return { ok: false, message: 'O YouTube recusou a sessão (expirada). Conecte a conta de novo.' };
    return { ok: false, message: 'O teste falhou: ' + scrubPrivate(friendlyYtError(out, 'YouTube')).slice(0, 160) };
  } catch (error) {
    return { ok: false, message: scrubPrivate(error?.message || 'Não consegui rodar o teste.').slice(0, 160) };
  }
}

// ───────── Resolução segura de links curtos t.co e fallback FxTwitter para X/Twitter ─────────

function parseDimensionsFromUrl(rawUrl) {
  const match = String(rawUrl || '').match(/\/(\d{2,4})x(\d{2,4})\//);
  if (!match) return { width: null, height: null };
  return { width: Number(match[1]) || null, height: Number(match[2]) || null };
}

function requestHttpsValidated(url, address, { method = 'GET', maxBytes = MAX_PUBLIC_VIDEO, hostRe = null, accept = '*/*', timeout = 45_000, redirects = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const options = {
      protocol: 'https:',
      hostname: url.hostname,
      port: 443,
      method,
      path: url.pathname + url.search,
      agent: false,
      servername: isIP(url.hostname) ? undefined : url.hostname,
      lookup: (_host, opts, callback) => {
        if (opts && typeof opts === 'object' && opts.all) callback(null, [address]);
        else callback(null, address.address, 4);
      },
      headers: { Accept: accept, 'Accept-Encoding': 'identity', 'User-Agent': 'Bmax-2.0-WhatsAppBot/3.2', Connection: 'close' },
    };
    const req = https.request(options, res => {
      const status = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = res.headers.location;
        res.resume();
        if (!location || redirects >= 4) {
          reject(new Error('O servidor redirecionou muitas vezes.'));
          return;
        }
        let next;
        try { next = safeDownloadUrl(new URL(location, url).toString()); } catch (e) { reject(e); return; }
        if (hostRe && !hostRe.test(next.hostname.toLowerCase())) {
          reject(new Error('O redirecionamento saiu do servidor oficial de vídeo.'));
          return;
        }
        resolve(publicLookup(next.hostname).then(nextAddr =>
          requestHttpsValidated(next, nextAddr, { method, maxBytes, hostRe, accept, timeout, redirects: redirects + 1 })
        ));
        return;
      }
      if (method === 'HEAD') {
        res.resume();
        resolve({ status, headers: res.headers, finalUrl: url.toString(), buffer: Buffer.alloc(0) });
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(`HTTP ${status}`));
        return;
      }
      const length = Number(res.headers['content-length'] || 0);
      if (length > maxBytes) {
        res.resume();
        reject(new Error('O vídeo ultrapassa o limite de tamanho permitido.'));
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', chunk => {
        total += chunk.length;
        if (total > maxBytes) {
          req.destroy(new Error('O vídeo ultrapassa o limite de tamanho permitido.'));
          return;
        }
        chunks.push(chunk);
      });
      res.once('error', reject);
      res.once('end', () => resolve({ status, headers: res.headers, finalUrl: url.toString(), buffer: Buffer.concat(chunks, total) }));
    });
    req.setTimeout(timeout, () => req.destroy(new Error('O servidor do vídeo demorou demais para responder.')));
    req.once('error', reject);
    req.end();
  });
}

async function resolveShortLink(rawUrl) {
  let current = safeDownloadUrl(rawUrl);
  for (let hop = 0; hop < 4; hop++) {
    const addr = await publicLookup(current.hostname);
    const res = await new Promise((resolve, reject) => {
      const req = https.request({
        protocol: 'https:', hostname: current.hostname, port: 443, method: 'HEAD',
        path: current.pathname + current.search, agent: false,
        servername: isIP(current.hostname) ? undefined : current.hostname,
        lookup: (_h, opts, cb) => (opts?.all ? cb(null, [addr]) : cb(null, addr.address, 4)),
        headers: { 'User-Agent': 'Bmax-2.0-WhatsAppBot/3.2', Connection: 'close' },
      }, r => { r.resume(); resolve({ status: r.statusCode || 0, location: r.headers.location || null }); });
      req.setTimeout(6000, () => req.destroy(new Error('timeout')));
      req.once('error', reject);
      req.end();
    }).catch(() => null);
    if (!res || ![301, 302, 303, 307, 308].includes(res.status) || !res.location) break;
    current = safeDownloadUrl(new URL(res.location, current).toString());
    if (!/(^|\.)t\.co$/i.test(current.hostname)) break;
  }
  return current.toString();
}

/**
 * Consulta a API pública do FxTwitter (api.fxtwitter.com) para posts do X/Twitter.
 * Devolve metadados + lista de variantes MP4 válidas em *.twimg.com ordenadas da maior qualidade para a menor.
 */
export async function resolveTwitterViaFxApi(rawUrl) {
  const parsed = parseTwitterStatusUrl(rawUrl);
  if (!parsed) return null;
  const apiUrl = `https://api.fxtwitter.com/${encodeURIComponent(parsed.user)}/status/${parsed.tweetId}`;
  let fxErr = null;
  let tweet = null;
  try {
    const res = await fetch(apiUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'Bmax-2.0-WhatsAppBot/3.2' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) throw new Error('Esse post do X (Twitter) não foi encontrado ou foi apagado.');
    if (res.status === 401 || res.status === 403) throw new Error('Esse post do X (Twitter) é privado ou exige login.');
    if (!res.ok) throw new Error(`FxTwitter retornou HTTP ${res.status}.`);
    const json = await res.json();
    tweet = json?.tweet || json?.status || null;
  } catch (err) {
    fxErr = err;
    if (/não foi encontrado|privado ou exige login/i.test(String(err?.message || ''))) throw err;
  }

  // Fallback secundário: api.vxtwitter.com caso api.fxtwitter.com esteja temporariamente indisponível
  if (!tweet) {
    try {
      const vxUrl = `https://api.vxtwitter.com/${encodeURIComponent(parsed.user)}/status/${parsed.tweetId}`;
      const vxRes = await fetch(vxUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'Bmax-2.0-WhatsAppBot/3.2' },
        signal: AbortSignal.timeout(10_000),
      });
      if (vxRes.ok) {
        const vx = await vxRes.json();
        const vxVideos = Array.isArray(vx?.media_extended)
          ? vx.media_extended
              .filter(m => m && (m.type === 'video' || m.type === 'gif'))
              .map(m => ({ type: m.type, url: m.url, width: m.size?.width, height: m.size?.height, formats: [] }))
          : [];
        if (vxVideos.length) {
          tweet = {
            text: vx.text || '',
            author: { name: vx.user_name || '', screen_name: vx.user_screen_name || '' },
            media: { videos: vxVideos },
          };
        }
      }
    } catch {}
  }
  if (!tweet) throw fxErr || new Error('Não consegui ler os dados desse post do X (Twitter).');

  const extractVideos = node => {
    const media = node?.media;
    if (!media) return [];
    if (Array.isArray(media.videos) && media.videos.length) return media.videos;
    if (Array.isArray(media.all)) return media.all.filter(m => m && (m.type === 'video' || m.type === 'gif'));
    return [];
  };

  let videos = extractVideos(tweet);
  let ownerTweet = tweet;
  if (!videos.length && tweet.quote) {
    videos = extractVideos(tweet.quote);
    if (videos.length) ownerTweet = tweet.quote;
  }
  if (!videos.length) {
    throw new Error('Esse post do X (Twitter) não tem vídeo (só texto ou imagem).');
  }

  const chosen = videos[Math.min(videos.length - 1, Math.max(0, parsed.mediaIndex - 1))];
  const seen = new Set();
  const candidates = [];

  const pushCandidate = (urlStr, bitrate = 0, w = null, h = null) => {
    if (!urlStr || typeof urlStr !== 'string' || seen.has(urlStr)) return;
    let u;
    try { u = safeDownloadUrl(urlStr); } catch { return; }
    if (!TWIMG_VIDEO_RE.test(u.hostname.toLowerCase())) return;
    if (!/\.mp4(?:$|\?)/i.test(u.pathname + u.search) && !/\/vid\//i.test(u.pathname)) return;
    seen.add(urlStr);
    const dim = parseDimensionsFromUrl(urlStr);
    const width = Number(w) || dim.width || Number(chosen.width) || null;
    const height = Number(h) || dim.height || Number(chosen.height) || null;
    candidates.push({ url: u, bitrate: Number(bitrate) || 0, width, height });
  };

  if (Array.isArray(chosen.formats)) {
    for (const f of chosen.formats) {
      if (!f || typeof f !== 'object') continue;
      const isMp4 = String(f.container || '').toLowerCase() === 'mp4' || /\.mp4(?:$|\?)/i.test(String(f.url || ''));
      if (isMp4) pushCandidate(f.url, f.bitrate, f.width, f.height);
    }
  }
  pushCandidate(chosen.url, 1, chosen.width, chosen.height);
  if (!candidates.length) {
    throw new Error('Não encontrei um MP4 direto nesse post do X (Twitter).');
  }

  candidates.sort((a, b) => (b.bitrate - a.bitrate) || ((b.height || 0) - (a.height || 0)));

  const author = ownerTweet?.author?.screen_name ? `@${ownerTweet.author.screen_name}` : (ownerTweet?.author?.name || '');
  const textSnippet = String(ownerTweet?.text || '').replace(/https?:\/\/t\.co\/\S+/gi, '').replace(/\s+/g, ' ').trim();
  const title = [author, textSnippet].filter(Boolean).join(' — ').slice(0, 80) || 'Vídeo do X';

  return {
    title,
    author: ownerTweet?.author?.name || author || 'X/Twitter',
    isGif: chosen.type === 'gif',
    canonicalUrl: parsed.canonicalUrl,
    candidates,
  };
}

async function downloadTwitterViaFxApi(rawUrl, maxBytes) {
  const info = await resolveTwitterViaFxApi(rawUrl);
  if (!info) throw new Error('Link do X (Twitter) inválido.');

  let lastError = null;
  for (const cand of info.candidates) {
    try {
      const addr = await publicLookup(cand.url.hostname);
      const head = await requestHttpsValidated(cand.url, addr, {
        method: 'HEAD', maxBytes, hostRe: TWIMG_VIDEO_RE, timeout: 10_000,
      }).catch(() => null);
      const declared = Number(head?.headers?.['content-length'] || 0);
      if (declared > maxBytes) continue;

      const res = await requestHttpsValidated(cand.url, addr, {
        method: 'GET', maxBytes, hostRe: TWIMG_VIDEO_RE, accept: 'video/mp4,*/*', timeout: 90_000,
      });
      const buf = res.buffer;
      if (buf.length < 256 || buf.toString('ascii', 4, 8) !== 'ftyp') {
        lastError = new Error('O arquivo baixado do X não é um MP4 válido.');
        continue;
      }
      const height = cand.height || null;
      const quality = height ? `${height}p${info.isGif ? ' · GIF' : ''}` : (info.isGif ? 'GIF' : 'melhor qualidade');
      return {
        buffer: buf,
        size: buf.length,
        platform: 'X/Twitter',
        platformId: 'twitter',
        title: info.title,
        url: info.canonicalUrl,
        ext: 'mp4',
        quality,
        height,
        fps: null,
        vcodec: 'h264',
        acodec: info.isGif ? 'none' : 'aac',
        formatId: cand.bitrate ? `mp4-${Math.round(cand.bitrate / 1000)}k` : 'fxtwitter',
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error(`Não consegui baixar uma versão desse vídeo do X dentro de ${Math.round(maxBytes / (1024 * 1024))} MB.`);
}

export async function downloadPlatformVideo(rawUrl, options = {}) {
  let targetRaw = extractUrl(rawUrl);
  let platform = detectPlatform(targetRaw);
  if (!platform) {
    throw inputError(
      'Envie um link de *Instagram Reels*, *TikTok*, *YouTube/Shorts* ou *X (Twitter)*.\n' +
      `Exemplo: ${options.prefix || '!'}b https://x.com/usuario/status/...`
    );
  }

  // Expande links curtos t.co antes de normalizar
  if (platform.id === 'twitter' && /(^|\.)t\.co$/i.test(new URL(targetRaw).hostname)) {
    const resolved = await resolveShortLink(targetRaw).catch(() => targetRaw);
    if (resolved) {
      targetRaw = resolved;
      platform = detectPlatform(targetRaw) || platform;
    }
  }

  const url = normalizePlatformUrl(targetRaw);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw inputError('Use um link HTTPS público da plataforma, sem credenciais ou porta alternativa.');
  }

  const dir = await mkdtemp(join(tmpdir(), 'bmax-dl-'));
  const outTemplate = join(dir, 'video.%(ext)s');
  const maxBytes = Math.min(MAX_VIDEO_BYTES, Math.max(1, Number(options.maxBytes) || MAX_VIDEO_BYTES));
  const twitterMeta = platform.id === 'twitter' ? parseTwitterStatusUrl(url.toString()) : null;

  try {
    const cookiesFile = resolveCookiesFile(options);

    if (options.runImpl) {
      const args = buildYtDlpArgs({
        url: url.toString(), outTemplate, maxBytes, cookiesFile, playerClient: null,
        platformId: platform.id, playlistItem: twitterMeta?.mediaIndex || null,
      });
      const result = await options.runImpl(args, platform, dir, outTemplate);
      if (!result || !Buffer.isBuffer(result.buffer) || result.buffer.length > maxBytes || result.size > maxBytes) {
        throw new Error('O vídeo excedeu o limite de segurança.');
      }
      return result;
    }

    // Se a melhor versão não couber no limite, desce um degrau em vez de falhar.
    let stdout = '';
    let videoName = null;
    let ytDlpError = null;
    const canMerge = hasFfmpeg();
    const fits = `[filesize<?${Math.floor(maxBytes * 0.85)}][filesize_approx<?${Math.floor(maxBytes * 0.85)}]`;
    const formatForHeight = height => {
      const h = height ? `[height<=${height}]` : '';
      if (platform.id === 'twitter') {
        return canMerge
          ? `b[ext=mp4]${h}${fits}/b${h}${fits}/bv*${h}${fits}+ba/b${h}`
          : `b[ext=mp4]${h}${fits}/b${h}${fits}`;
      }
      return canMerge
        ? `bv*${h}${fits}+ba/b${h}${fits}`
        : `b[ext=mp4]${h}${fits}/b${h}${fits}`;
    };

    for (const height of [null, 1080, 720, 480, 360]) {
      for (const f of await readdir(dir)) await rm(join(dir, f), { force: true, recursive: true });
      try {
        ({ stdout } = await runYtDlpWithFallback({
          url: url.toString(),
          outTemplate,
          maxBytes,
          cookiesFile,
          platformId: platform.id,
          playlistItem: twitterMeta?.playlistItem || null,
          format: formatForHeight(height),
          timeout: options.timeout || 180_000,
          dir,
        }));
      } catch (error) {
        ytDlpError = error;
        if (/excedeu o limite|grande demais|demorou demais|formato de vídeo/i.test(error.message)) continue;
        break;
      }
      // acima de --max-filesize o yt-dlp sai sem erro e sem o arquivo final
      videoName = (await readdir(dir)).find(f => /^video\.(mp4|mkv|webm|mov|m4v)$/i.test(f));
      if (videoName && (await stat(join(dir, videoName))).size <= maxBytes) break;
      videoName = null;
    }

    if (!videoName) {
      // Fallback específico do X/Twitter: API pública FxTwitter (funciona mesmo sem yt-dlp/ffmpeg e em posts sensíveis/multi-vídeo).
      if (platform.id === 'twitter' && twitterMeta) {
        try {
          return await downloadTwitterViaFxApi(twitterMeta.canonicalUrl, maxBytes);
        } catch (fxError) {
          const fxDown = /FxTwitter retornou HTTP|fetch failed|timeout|aborted/i.test(String(fxError?.message || ''));
          if (fxDown && ytDlpError) throw ytDlpError;
          throw fxError;
        }
      }
      if (ytDlpError) throw ytDlpError;
      throw new Error(`Não consegui uma versão desse vídeo com até ${Math.round(maxBytes / (1024 * 1024))} MB. Tente um vídeo mais curto ou use !musica.`);
    }

    const filePath = join(dir, videoName);
    const info = await stat(filePath);
    if (info.size < 256) {
      throw new Error('O vídeo baixado ficou vazio. Tente outro link público.');
    }
    if (info.size > maxBytes) {
      throw new Error(`O vídeo tem ${(info.size / (1024 * 1024)).toFixed(1)} MB. Limite: ${Math.round(maxBytes / (1024 * 1024))} MB. Tente um vídeo mais curto.`);
    }

    const buffer = await readFile(filePath);
    const lines = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const cleanField = (v, max = 40) => {
      const s = String(v || '').replace(/[\r\n\u0000-\u001f]/g, ' ').trim();
      return !s || s === 'NA' || s === 'none' || s === 'unknown' ? null : s.slice(0, max);
    };
    const title = cleanField(lines[0], 80) || '';
    const height = Number(lines[1] || 0) || null;
    const fps = Number(lines[2] || 0) || null;
    const vcodec = cleanField(lines[3], 30);
    const acodec = cleanField(lines[4], 30);
    const formatId = cleanField(lines[5], 40);
    const durationRaw = Number(String(lines[6] || '').replace(/[^\d.]/g, ''));
    const duration = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : null;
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
      duration,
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
  if (typeof input !== 'string' || input.length > 2048) throw inputError('Envie um link HTTPS público e direto para um arquivo MP4.');
  let url;
  try { url = new URL(input.trim()); } catch { throw inputError('Não reconheci o endereço. Envie um link HTTPS direto terminado em .mp4.'); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !host || /(?:^|\.)(?:localhost|local|internal|test|lan|home|invalid)$/.test(host) || host.endsWith('.localhost')) {
    throw inputError('Por segurança, só aceito links HTTPS públicos, sem login embutido ou portas alternativas.');
  }
  if (isIP(host) === 6) throw inputError('Links IPv6 diretos não são aceitos. Use um domínio HTTPS público.');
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
      headers: { Accept: 'video/mp4', 'Accept-Encoding': 'identity', 'User-Agent': 'Bmax-2.0-WhatsAppBot/3.2', Connection: 'close' },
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
        reject(new Error('Este endereço não é um arquivo MP4 direto. Para Instagram, TikTok, YouTube ou X (Twitter) use !b com o link do post.'));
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
    throw inputError('Use um link direto terminado em .mp4, ou um link de Instagram, TikTok, YouTube ou X (Twitter) com o comando de download.');
  }
  const address = await publicLookup(url.hostname);
  return requestMp4(url, address, 0);
}

export async function downloadAudio(rawUrl, options = {}) {
  const rawText = String(rawUrl || '').trim();
  if (!rawText) {
    throw inputError(`Use ${options.prefix || '!'}musica <link ou nome> para baixar o áudio em MP3.`);
  }
  const extracted = extractUrl(rawText);
  let platform = extracted ? detectPlatform(extracted) : null;

  // Se não for URL, faz busca por nome no YouTube (ytsearch1)
  let target = extracted;
  let isSearch = false;
  let twitterMeta = null;
  if (extracted) {
    try {
      let u = new URL(extracted);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad');
      if (u.username || u.password) throw new Error('bad');
      if (platform?.id === 'twitter' && /(^|\.)t\.co$/i.test(u.hostname)) {
        const resolved = await resolveShortLink(extracted).catch(() => extracted);
        u = new URL(resolved);
        platform = detectPlatform(resolved) || platform;
      }
      if (platform) u = normalizePlatformUrl(u.toString());
      if (u.protocol !== 'https:') throw new Error('bad');
      target = u.toString();
      if (platform?.id === 'twitter') twitterMeta = parseTwitterStatusUrl(target);
    } catch {
      isSearch = true;
      target = `ytsearch1:${rawText.slice(0, 120)}`;
    }
  } else {
    isSearch = true;
    target = `ytsearch1:${rawText.slice(0, 120)}`;
  }

  const dir = await mkdtemp(join(tmpdir(), 'bmax-audio-'));
  const outTemplate = join(dir, 'audio.%(ext)s');
  const maxBytes = Math.min(MAX_VIDEO_BYTES, Math.max(1, Number(options.maxBytes) || MAX_VIDEO_BYTES));

  try {
    const cookiesFile = resolveCookiesFile(options);
    let stdout = '';
    let fxTitle = '';
    let fxAuthor = '';

    try {
      ({ stdout } = await runYtDlpWithFallback({
        url: target,
        outTemplate,
        maxBytes,
        cookiesFile,
        platformId: platform?.id || (isSearch ? 'youtube' : null),
        playlistItem: twitterMeta?.playlistItem || null,
        audioOnly: true,
        timeout: options.timeout || 120_000,
        dir,
      }));
    } catch (ytErr) {
      if (platform?.id === 'twitter' && twitterMeta) {
        const fx = await resolveTwitterViaFxApi(twitterMeta.canonicalUrl);
        const directUrl = fx?.candidates?.[0]?.url?.toString();
        if (!directUrl) throw ytErr;
        fxTitle = fx.title;
        fxAuthor = fx.author;
        ({ stdout } = await runYtDlpWithFallback({
          url: directUrl,
          outTemplate,
          maxBytes,
          cookiesFile: null,
          platformId: 'direct',
          audioOnly: true,
          timeout: options.timeout || 120_000,
          dir,
        }));
      } else {
        throw ytErr;
      }
    }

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
    const title = fxTitle || (lines[0] || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 90);
    const uploader = fxAuthor || (lines[6] || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 60);
    const artist = uploader === 'NA' ? '' : uploader;

    return {
      buffer,
      size: info.size,
      platform: platform?.label || (isSearch ? 'YouTube' : 'Link'),
      platformId: platform?.id || (isSearch ? 'youtube' : 'direct'),
      title: title || 'Áudio',
      artist: artist && artist !== title ? artist : '',
      url: extracted,
      ext: audioName.split('.').pop() || 'mp3',
      mimetype: audioName.endsWith('.m4a') ? 'audio/mp4' : audioName.endsWith('.ogg') || audioName.endsWith('.opus') ? 'audio/ogg; codecs=opus' : 'audio/mpeg',
    };
  } finally {
    try { await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }); } catch {}
  }
}

export async function downloadVideo(rawUrl, options = {}) {
  const text = extractUrl(rawUrl);
  if (!text) {
    throw inputError(
      `Envie o link do vídeo.\n` +
      `Ex.: ${options.prefix || '!'}b https://x.com/usuario/status/...\n` +
      `${options.prefix || '!'}b https://www.instagram.com/reel/...\n` +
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
    const msg = redactNetworkInfo(error?.message || error);
    if (/terminado em \.mp4|HTTPS público/i.test(msg)) {
      throw inputError(`${msg}\n\nPara Instagram, TikTok, YouTube ou X (Twitter), envie o link do vídeo com ${options.prefix || '!'}b`);
    }
    throw new Error(msg);
  }
}

export { ytDlpPath, friendlyYtError, resolveCookiesFile, buildYtDlpArgs };
