import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  Browsers,
  extractMessageContent,
  isJidBroadcast,
  isJidNewsletter,
  isJidStatusBroadcast,
  prepareWAMessageMedia,
  generateWAMessageFromContent,
  proto,
} from 'baileys';
import QRCode from 'qrcode';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { reply } from './engine.mjs';
import { searchWeb, searchWebResults } from './search.mjs';
import {
  makeSticker,
  makeAnimatedCardFromImage,
  makeAnimatedTextSticker,
  makeAnimatedSticker,
  makeChimeOgg,
  encodeOggOpusForSoundSticker,
  textToSpeechMp3,
  extractVideoAudio,
  makeVoiceCardSticker,
  trimVideoClip,
  parseClipRange,
  formatClock,
  extractVideoFrame,
} from './media.mjs';
import {
  downloadVideo, downloadAudio, isPlatformUrl, detectPlatform, resolveCookiesFile, extractUrl,
  scrubPrivate, DOWNLOAD_FAIL_PUBLIC, classifyDownloadFailure, testYoutubeAccess,
} from './download.mjs';
import { canOpenBrowser, importCookiesText, readCookiesStatus } from './youtube-login.mjs';
import { installSoundStickerCodec, buildSoundStickerEnvelope } from './sound-sticker.mjs';
import { runAiAssistant, detectIntent, summarizeForWhatsApp, buildResearchQuery, matchCustomCommand, stickerCaptionFromRequest } from './ai.mjs';
import { forwardToChannels } from './channel.mjs';
import { createDataStore, formatDuration, LEVELS } from './store.mjs';
import { createGameEngine, parseDifficulty, GAME_LIST } from './games.mjs';
import { describeImageForVoice, localFunLine, hasLlmProvider, hasVisionProvider, askLlm, planImageReply, chatSystemPrompt, tidyChatReply } from './llm.mjs';
import { createMemeMatcher } from './matcher.mjs';
import { detectImageRequest, findImage } from './images.mjs';
import { createTasteMemory } from './taste.mjs';
import { createSoundMenu, parseMenuCommand } from './sound-menu.mjs';
import { createGroupGreeter, buildUpdateNotice, buildWelcomeImage, buildReminderFire } from './greeter.mjs';
import { stickerTimings, formatStickerTime, normalizeFit, prepareWhatsAppVideo, WA_VIDEO_TARGET_BYTES } from './media.mjs';
import { performance } from 'node:perf_hooks';
import { createMemeCatalog } from './memes.mjs';
import { createAiMemory, parseMemoryCommand, buildProfilePrompt, PROFILE_SYSTEM } from './memory.mjs';
import { resolveIntervals, resolvePoints, resolveLimits } from './defaults.mjs';

installSoundStickerCodec(proto);

const silentLogger = {
  level: 'silent',
  child() { return silentLogger; },
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
};

const FEATURES = {
  f: { module: 'multimedia', aliases: ['f', 'figurinha'] },
  fs: { module: 'multimedia', aliases: ['fs', 'figsom'] },
  fst: { module: 'multimedia', aliases: ['fst', 'figsomtext', 'fstext'] },
  fsa: { module: 'multimedia', aliases: ['fsa', 'figsomaleatorio', 'memesom'] },
  fsw: { module: 'multimedia', aliases: ['fsw', 'somde', 'memede'] },
  a: { module: 'multimedia', aliases: ['a', 'animar'] },
  b: { module: 'download', aliases: ['b', 'baixar'] },
  p: { module: 'search', aliases: ['p', 'pesquisar'] },
  ia: { module: 'ai', aliases: ['ia', 'ai', 'chat'] },
  rank: { module: 'games', aliases: ['rank', 'ranking', 'top'] },
  pontos: { module: 'games', aliases: ['pontos', 'perfil', 'pts'] },
  jogos: { module: 'games', aliases: ['jogos', 'jogo', 'games'] },
  quiz: { module: 'games', aliases: ['quiz'] },
  forca: { module: 'games', aliases: ['forca'] },
  conta: { module: 'games', aliases: ['conta', 'math', 'matematica'] },
  numero: { module: 'games', aliases: ['numero', 'adivinha'] },
  anagrama: { module: 'games', aliases: ['anagrama'] },
  parar: { module: 'games', aliases: ['parar', 'desistir'] },
  r: { module: 'games', aliases: ['r', 'resposta', 'resp'] },
  fcirc: { module: 'multimedia', aliases: ['fcirc', 'fcircular', 'fredonda'] },
  fcheia: { module: 'multimedia', aliases: ['fcheia', 'fcover', 'ffull'] },
  fqc: { module: 'multimedia', aliases: ['fqc', 'qc', 'citacao'] },
  fmeme: { module: 'multimedia', aliases: ['fmeme', 'meme'] },
  toimg: { module: 'multimedia', aliases: ['toimg', 'parafoto', 'img'] },
  tempos: { module: 'utilities', aliases: ['tempos', 'latencia'] },
  novidades: { module: 'core', aliases: ['novidades', 'changelog', 'att'] },
  status: { module: 'utilities', aliases: ['status', 'info', 'diag'] },
  atualizar: { module: 'core', aliases: ['atualizar', 'update'] },
  todos: { module: 'utilities', aliases: ['todos', 'hidetag', 'marcar'] },
  sorteio: { module: 'games', aliases: ['sorteio', 'sortear'] },
  enquete: { module: 'utilities', aliases: ['enquete', 'poll'] },
  dado: { module: 'games', aliases: ['dado', 'dados', 'roll'] },
  moeda: { module: 'games', aliases: ['moeda', 'caracoroa'] },
  clima: { module: 'utilities', aliases: ['clima', 'previsao', 'tempo'] },
  cotacao: { module: 'utilities', aliases: ['cotacao', 'dolar', 'moedas'] },
  resumo: { module: 'utilities', aliases: ['resumo', 'grupo'] },
  calc: { module: 'utilities', aliases: ['calc', 'calcular'] },
  traduz: { module: 'utilities', aliases: ['traduz', 'traduzir', 'tr'] },
  senha: { module: 'utilities', aliases: ['senha', 'password', 'pass'] },
  qrcode: { module: 'utilities', aliases: ['qrcode', 'qr', 'qrc'] },
  lembrete: { module: 'utilities', aliases: ['lembrete', 'lembrar', 'remind'] },
  filtro: { module: 'multimedia', aliases: ['filtro', 'fx', 'effect'] },
  audio: { module: 'multimedia', aliases: ['audio', 'voz', 'tts', 'falar'] },
  level: { module: 'games', aliases: ['level', 'nivel', 'xp'] },
  musica: { module: 'download', aliases: ['musica', 'music', 'song', 'mp3', 'play'] },
  revelar: { module: 'utilities', aliases: ['revelar', 'viewonce', 'vo', 'abrir'] },
  linkgrupo: { module: 'utilities', aliases: ['linkgrupo', 'link', 'convite'] },
  // v3.3.0 / v3.3.2
  youtube: { module: 'download', aliases: ['youtube', 'loginyoutube', 'conectaryoutube'] },
  yt: { module: 'download', aliases: ['yt', 'shorts'] },
  ig: { module: 'download', aliases: ['ig', 'instagram', 'reels'] },
  ttk: { module: 'download', aliases: ['ttk', 'tiktok', 'tt'] },
  x: { module: 'download', aliases: ['x', 'twitter'] },
  fb: { module: 'download', aliases: ['fb', 'facebook'] },
  admin: { module: 'core', aliases: ['admin', 'adm', 'suporte', 'administrador'] },
  ppt: { module: 'games', aliases: ['ppt', 'jokenpo'] },
  ship: { module: 'games', aliases: ['ship', 'casal', 'par'] },
  decide: { module: 'games', aliases: ['decide', 'decidir', 'escolhe'] },
  frase: { module: 'utilities', aliases: ['frase', 'motivacao', 'pensamento'] },
  piada: { module: 'utilities', aliases: ['piada', 'piadinha'] },
  morse: { module: 'utilities', aliases: ['morse'] },
  cep: { module: 'utilities', aliases: ['cep'] },
  wiki: { module: 'search', aliases: ['wiki', 'wikipedia'] },
};

// Comandos do módulo "games" que NÃO são jogos de rodada (tratados no bloco de extras).
const NON_ROUND_GAME_FEATURES = new Set(['sorteio', 'dado', 'moeda', 'level', 'ppt', 'ship', 'decide']);

// Objetos sem protótipo: um comando chamado "constructor" não pode virar recurso por engano.
const FEATURE_BY_ALIAS = Object.create(null);
const FEATURE_MODULES = Object.create(null);
const COMMAND_ALIASES = Object.create(null);
for (const [feature, info] of Object.entries(FEATURES)) {
  for (const alias of info.aliases) {
    FEATURE_BY_ALIAS[alias] = feature;
    FEATURE_MODULES[alias] = info.module;
    COMMAND_ALIASES[alias] = info.aliases;
  }
}

const COOLDOWN_LABELS = {
  sticker: 'criar outra figurinha',
  soundSticker: 'criar outra figurinha animada ou com som',
  download: 'baixar outro vídeo',
  search: 'fazer outra pesquisa',
  ai: 'perguntar de novo para a IA',
  game: 'começar outro jogo',
};
const MEDIA_STATS = { sticker: 'stickers', animated: 'stickers', soundSticker: 'stickers', download: 'downloads' };
const MAX_PARALLEL_TASKS = 3;
// !fs aceita vídeos longos: até 64 MB entram e são cortados; até 15 MB seguem direto para a conversão.
const FS_VIDEO_MAX_BYTES = 64 * 1024 * 1024;
const DIRECT_VIDEO_BYTES = 15 * 1024 * 1024;

function resolveFeatureName(name) {
  return FEATURE_BY_ALIAS[name] || name;
}
function formatPhoneFromJid(jid) {
  if (!jid || typeof jid !== 'string') return null;
  const digits = jid.split('@')[0].split(':')[0].replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    const ddd = digits.slice(2, 4);
    const rest = digits.slice(4);
    const split = rest.length === 9 ? 5 : 4;
    return `+55 (${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`;
  }
  return '+' + digits;
}

export function parseCommandText(prefix, rawText) {
  const value = String(rawText || '').trim();
  if (!prefix || !value.startsWith(prefix)) return null;
  const remainder = value.slice(prefix.length).trim();
  if (!remainder) return null;
  const split = remainder.search(/\s/);
  const name = (split < 0 ? remainder : remainder.slice(0, split)).toLowerCase();
  const args = (split < 0 ? '' : remainder.slice(split)).trim();
  return name ? { name, args, text: value } : null;
}

function isViewOnceWrapper(rawMessage) {
  return Boolean(
    rawMessage?.viewOnceMessage ||
    rawMessage?.viewOnceMessageV2 ||
    rawMessage?.viewOnceMessageV2Extension
  );
}

export function extractIncomingPayload(rawMsg) {
  if (!rawMsg?.message || isViewOnceWrapper(rawMsg.message)) return null;
  const content = extractMessageContent(rawMsg.message);
  if (!content) return null;

  const text = (
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    ''
  ).trim();

  let mediaTarget = null;
  if (content.imageMessage) {
    mediaTarget = { kind: 'image', media: content.imageMessage, downloadable: rawMsg };
  } else if (content.videoMessage) {
    mediaTarget = { kind: 'video', media: content.videoMessage, downloadable: rawMsg };
  } else {
    const ctx = content.extendedTextMessage?.contextInfo;
    const quotedRaw = ctx?.quotedMessage;
    if (quotedRaw && !isViewOnceWrapper(quotedRaw)) {
      const quoted = extractMessageContent(quotedRaw);
      const key = {
        remoteJid: rawMsg.key?.remoteJid,
        id: ctx.stanzaId || 'quoted-media',
        participant: ctx.participant || undefined,
      };
      if (quoted?.imageMessage) {
        mediaTarget = { kind: 'image', media: quoted.imageMessage, downloadable: { key, message: quoted } };
      } else if (quoted?.videoMessage) {
        mediaTarget = { kind: 'video', media: quoted.videoMessage, downloadable: { key, message: quoted } };
      }
    }
  }
  return { text, mediaTarget };
}

export function createWhatsAppController({
  authDir,
  getConfig,
  onLog,
  onQr,
  onStateChange,
  onChannelForward,
  socketFactory,
  mediaDownloader,
  ttsGenerator,
  visionDescriber,
  store: injectedStore,
  memes: injectedMemes,
  aiMemory: injectedMemory,
  memeMatcher: injectedMatcher,
  taste: injectedTaste,
  getStartupReport = () => null,
  onRequestUpdate = null,
  greeter: injectedGreeter,
  // Mensagens de grupo (boas-vindas, aviso de atualização). `null` desliga tudo (testes).
  groupAnnouncements = true,
  dataDir,
  youtubeLogin = null,
}) {
  let sock = null;
  let manualStop = false;
  let reconnectTimer = null;
  let connectPromise = null;
  let pairingPromise = null;
  let pairRequestedForSocket = false;
  let desiredPhone = '';
  const sentIds = new Set();
  const processedIds = new Map();
  const rateBuckets = new Map();
  const recentMediaByJid = new Map();
  const topicByJid = new Map();
  const recentEvents = [];
  const cooldowns = new Map();
  const chatChains = new Map();
  const slotWaiters = [];
  const gameTimers = new Map();
  const chatMemory = new Map();
  let runningSlots = 0;
  let reconnectAttempts = 0;
  let liveIntervals = resolveIntervals({});
  let liveGamePoints = { easy: 10, medium: 20, hard: 35 };
  let liveTimezone = 'America/Sao_Paulo';
  const store = injectedStore || createDataStore({ dir: dataDir || null, getTimezone: () => liveTimezone });
  const games = createGameEngine({ getPoints: () => liveGamePoints });
  const memeMatcher = injectedMatcher || createMemeMatcher();
  const memeRecent = new Map();
  const taste = injectedTaste || createTasteMemory({ dir: dataDir || null });
  const soundMenu = createSoundMenu();
  const greeter = injectedGreeter || createGroupGreeter();
  const stickerSounds = new Map(); // id da figurinha enviada → { file, mood } (para 👍/👎 respondendo a ela)
  const memes = injectedMemes || createMemeCatalog({ dir: dataDir || null, log: (level, text) => emitLog(level, text) });
  let liveSettingsForMemory = {};
  const aiMemory = injectedMemory || createAiMemory({
    dir: dataDir || null,
    log: (level, text) => emitLog(level, text),
    summarize: async ({ messages, previousProfile, chatName }) => {
      const result = await askLlm({
        prompt: buildProfilePrompt({ messages, previousProfile, chatName }),
        system: PROFILE_SYSTEM,
        settings: liveSettingsForMemory,
        maxTokens: 320,
        temperature: 0.3,
        timeoutMs: 25_000,
      });
      return result?.text || null;
    },
  });

  const state = {
    status: 'disconnected',
    qr: null,
    qrDataUrl: null,
    qrUpdatedAt: null,
    pairingCode: null,
    pairingPhone: null,
    pairingError: null,
    phone: null,
    userName: null,
    connectedAt: null,
    messagesHandled: 0,
    lastError: null,
  };

  function emitLog(level, text) {
    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: new Date().toISOString(), level, text: scrubPrivate(text).slice(0, 1000) };
    recentEvents.push(entry);
    if (recentEvents.length > 80) recentEvents.splice(0, recentEvents.length - 80);
    if (onLog) {
      Promise.resolve(onLog(entry)).catch(() => {});
    }
  }

  function notifyState() {
    if (onStateChange) {
      try { onStateChange(snapshot()); } catch {}
    }
  }

  function snapshot() {
    return { ...state, recentEvents: [...recentEvents] };
  }

  function rememberSent(id) {
    if (!id) return;
    sentIds.add(id);
    if (sentIds.size > 600) {
      const first = sentIds.values().next().value;
      if (first) sentIds.delete(first);
    }
  }

  function normalizeUserId(value) {
    const raw = String(value || '');
    if (!raw) return '';
    const [user, server = 's.whatsapp.net'] = raw.split('@');
    return `${user.split(':')[0]}@${server}`;
  }

  function cleanName(value, fallback) {
    const text = String(value || '').replace(/[*_~`\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
    return text || fallback;
  }

  function senderOf(activeSock, rawMsg, jid) {
    const fromMe = rawMsg.key?.fromMe === true;
    const own = normalizeUserId(activeSock.user?.id);
    const id = (fromMe && own) || normalizeUserId(rawMsg.key?.participant || jid);
    const fallback = 'Jogador ' + (id.split('@')[0].replace(/\D/g, '').slice(-4) || '0000');
    return { id, fromMe, name: cleanName(fromMe ? activeSock.user?.name : rawMsg.pushName, fallback) };
  }

  /**
   * Intervalo por pessoa e por tipo de comando (configurável no painel), mais um
   * teto de rajada por minuto. O aviso sai uma única vez por espera, para o bot
   * não ficar repetindo mensagem. O dono do bot não tem espera.
   */
  function checkCooldown(sender, kind) {
    if (sender.fromMe) return { ok: true };
    const now = Date.now();
    const key = `${sender.id}|${kind}`;
    const entry = cooldowns.get(key);
    if (entry && entry.until > now) {
      const warn = !entry.warned;
      entry.warned = true;
      return { ok: false, wait: Math.max(1, Math.ceil((entry.until - now) / 1000)), warn };
    }

    const burstKey = `${sender.id}|rajada`;
    const recent = (rateBuckets.get(burstKey) || []).filter(at => now - at < 60_000);
    if (recent.length >= liveIntervals.burstPerMinute) {
      const until = recent[0] + 60_000;
      cooldowns.set(key, { until, warned: true });
      return { ok: false, wait: Math.max(1, Math.ceil((until - now) / 1000)), warn: true };
    }
    recent.push(now);
    rateBuckets.set(burstKey, recent);

    const seconds = Number(liveIntervals[kind] || 0);
    if (seconds > 0) cooldowns.set(key, { until: now + seconds * 1000, warned: false });
    else cooldowns.delete(key);

    if (cooldowns.size > 3000) {
      for (const [k, value] of cooldowns) if (value.until <= now) cooldowns.delete(k);
    }
    if (rateBuckets.size > 3000) {
      for (const [k, list] of rateBuckets) if (!list.length || now - list[list.length - 1] > 60_000) rateBuckets.delete(k);
    }
    return { ok: true };
  }

  async function withSlot(task) {
    if (runningSlots >= MAX_PARALLEL_TASKS) await new Promise(resolve => slotWaiters.push(resolve));
    runningSlots += 1;
    try {
      return await task();
    } finally {
      runningSlots -= 1;
      const next = slotWaiters.shift();
      if (next) next();
    }
  }

  /**
   * Fila por conversa: mensagens do mesmo chat seguem em ordem, mas um download
   * demorado em um grupo não trava mais as respostas dos outros.
   */
  function enqueueMessage(chatId, task) {
    const previous = chatChains.get(chatId) || Promise.resolve();
    const next = previous.then(() => withSlot(task)).catch(() => {});
    chatChains.set(chatId, next);
    void next.then(() => { if (chatChains.get(chatId) === next) chatChains.delete(chatId); });
    return next;
  }

  /** "Digitando..." + pequena pausa aleatória antes de textos: resposta com ritmo humano. */
  async function humanPause(activeSock, jid) {
    if (typeof activeSock.sendPresenceUpdate !== 'function') return;
    try { await activeSock.sendPresenceUpdate('composing', jid); } catch {}
    const min = liveIntervals.replyDelayMin;
    const max = Math.max(min, liveIntervals.replyDelayMax);
    const wait = min + Math.random() * (max - min);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  }
  async function downloadBoundedMedia(activeSock, target, maxBytes) {
    const declared = Number(target.media?.fileLength || 0);
    if (declared > maxBytes) {
      throw new Error(maxBytes <= 5 * 1024 * 1024
        ? 'A imagem ultrapassa 5 MB. Envie uma foto menor.'
        : `O vídeo ultrapassa ${Math.round(maxBytes / (1024 * 1024))} MB. Envie um arquivo menor.`);
    }
    if (mediaDownloader) {
      const buf = await mediaDownloader(target, maxBytes);
      if (!Buffer.isBuffer(buf) || buf.length > maxBytes) throw new Error('Arquivo de mídia inválido ou acima do limite.');
      return buf;
    }
    const stream = await downloadMediaMessage(
      target.downloadable,
      'stream',
      {},
      { logger: silentLogger, reuploadRequest: activeSock.updateMediaMessage }
    );
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        stream.destroy();
        throw new Error('O arquivo enviado ultrapassa o limite de segurança.');
      }
      chunks.push(buf);
    }
    return Buffer.concat(chunks, total);
  }

  async function sendSafe(activeSock, jid, content, quotedMsg) {
    if (content && typeof content.text === 'string') await humanPause(activeSock, jid);
    const safeContent = content && typeof content === 'object' ? { ...content } : content;
    if (safeContent && typeof safeContent.text === 'string') safeContent.text = scrubPrivate(safeContent.text);
    if (safeContent && typeof safeContent.caption === 'string') safeContent.caption = scrubPrivate(safeContent.caption);
    const opts = quotedMsg ? { quoted: quotedMsg } : undefined;
    const sent = await activeSock.sendMessage(jid, safeContent, opts);
    if (sent?.key?.id) rememberSent(sent.key.id);
    return sent;
  }
  function isCommandActive(config, name, expectedModule) {
    const aliases = COMMAND_ALIASES[name] || [name];
    const cmd = config.commands.find(item => aliases.includes(item.name) && item.enabled && (!expectedModule || item.module === expectedModule));
    return Boolean(cmd && config.modules.some(mod => mod.id === cmd.module && mod.enabled));
  }

  async function sendNativeSoundSticker(activeSock, jid, { webpBuffer, opusResult, quoted }) {
    if (typeof activeSock.waUploadToServer === 'function' && typeof activeSock.relayMessage === 'function') {
      const uploadOpts = { upload: activeSock.waUploadToServer, logger: silentLogger };
      const [{ stickerMessage }, { audioMessage }] = await Promise.all([
        prepareWAMessageMedia({ sticker: webpBuffer }, uploadOpts),
        prepareWAMessageMedia({ audio: opusResult.ogg, mimetype: 'audio/ogg; codecs=opus' }, uploadOpts),
      ]);

      const fullAudio = {
        ...audioMessage,
        mimetype: 'audio/ogg; codecs=opus',
        seconds: opusResult.seconds,
        ptt: false,
        waveform: opusResult.waveform,
        mediaKeyTimestamp: audioMessage.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
      };

      const fullSticker = {
        ...stickerMessage,
        mimetype: 'image/webp',
        isAnimated: true,
        width: 512,
        height: 512,
      };

      const me = activeSock.user || {};
      const userJid = jid.endsWith('@lid') && me.lid ? me.lid : me.id;
      const waMsg = buildSoundStickerEnvelope({
        proto,
        generateWAMessageFromContent,
        jid,
        stickerMessage: fullSticker,
        audioMessage: fullAudio,
        quoted,
        userJid,
      });

      rememberSent(waMsg.key?.id);
      await activeSock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id });
      return waMsg;
    }

    return sendSafe(activeSock, jid, {
      sticker: webpBuffer,
      isAnimated: true,
      soundSticker: true,
      audio: opusResult.ogg,
      mimetype: 'audio/ogg; codecs=opus',
      seconds: opusResult.seconds,
    }, quoted);
  }

  async function publishToChannels(activeSock, { kind, config, rawMsg, jid, sendContent }) {
    const channels = Array.isArray(config.channels) ? config.channels : [];
    if (!channels.length) return;

    const fromGroup = /@g\.us$/i.test(jid);
    let groupName = null;
    if (fromGroup && typeof activeSock.groupMetadata === 'function') {
      groupName = await activeSock.groupMetadata(jid).then(m => m?.subject || null).catch(() => null);
    }

    const result = await forwardToChannels({
      sock: activeSock,
      channels,
      event: {
        kind,
        fromGroup,
        sourceGroupJid: fromGroup ? jid : undefined,
        primaryGroupJid: config.settings?.primaryGroupJid,
        senderName: rawMsg?.pushName || null,
        groupName,
      },
      settings: config.settings,
      sendContent,
      logger: (level, text) => emitLog(level, text),
    });

    if (result.sent > 0) {
      for (const entry of result.results) {
        if (entry.ok && onChannelForward) {
          await Promise.resolve(onChannelForward({ id: entry.id, jid: entry.jid })).catch(() => {});
        }
      }
      state.messagesHandled += result.sent;
      emitLog('OK', `Encaminhado para ${result.sent} canal(is).`);
      notifyState();
    }
  }

  let extrasMod = null;
  let extrasRev = 0;
  async function loadExtras() {
    if (!extrasMod) {
      extrasMod = await import(`./extras.mjs?v=${extrasRev}`);
    }
    return extrasMod;
  }
  async function reloadExtras() {
    extrasRev = Date.now();
    extrasMod = await import(`./extras.mjs?v=${extrasRev}`);
    return true;
  }

  // ───────── v3.1.0 — Lembretes agendados (!lembrete) ─────────
  const reminders = new Map(); // id -> { id, jid, senderId, senderName, text, fireAt, status, timer }
  let reminderSeq = 0;
  function remindersFile() {
    return join(dataDir || process.cwd(), 'lembretes.json');
  }
  async function persistReminders() {
    if (!dataDir) return;
    try {
      await mkdir(dataDir, { recursive: true });
      const rows = [...reminders.values()].map(r => ({
        id: r.id, jid: r.jid, senderId: r.senderId, senderName: r.senderName,
        text: r.text, fireAt: r.fireAt, status: r.status, createdAt: r.createdAt,
      }));
      await writeFile(remindersFile(), JSON.stringify(rows.slice(-100), null, 2), 'utf8');
    } catch {}
  }
  function fireReminder(rem) {
    if (!rem || rem.status !== 'pending') return;
    rem.status = 'sent';
    void persistReminders();
    if (!sock) return;
    Promise.resolve(getConfig()).then(config => {
      const prefix = config?.settings?.prefix || '!';
      const text = buildReminderFire({ text: rem.text, requesterName: rem.senderName, prefix });
      const mentions = rem.senderId ? [rem.senderId] : undefined;
      return sendSafe(sock, rem.jid, mentions ? { text, mentions } : { text }, null);
    }).then(() => {
      emitLog('BOT', `Lembrete disparado para ${rem.senderName || 'membro'}.`);
      state.messagesHandled += 1;
      notifyState();
    }).catch(() => {});
  }
  function scheduleReminder(rem) {
    const delay = Math.max(0, rem.fireAt - Date.now());
    if (rem.timer) clearTimeout(rem.timer);
    rem.timer = setTimeout(() => fireReminder(rem), Math.min(delay, 2_147_483_647));
    if (rem.timer.unref) rem.timer.unref();
  }
  async function restoreReminders() {
    if (!dataDir) return;
    try {
      const rows = JSON.parse(await readFile(remindersFile(), 'utf8'));
      if (!Array.isArray(rows)) return;
      for (const row of rows.slice(-100)) {
        if (!row || row.status !== 'pending' || !row.jid || !row.text) continue;
        reminderSeq += 1;
        const rem = {
          id: row.id || `r${Date.now()}-${reminderSeq}`,
          jid: row.jid, senderId: row.senderId || null, senderName: row.senderName || 'membro',
          text: String(row.text).slice(0, 200), fireAt: Number(row.fireAt) || Date.now(),
          status: 'pending', createdAt: row.createdAt || new Date().toISOString(), timer: null,
        };
        reminders.set(rem.id, rem);
        if (rem.fireAt <= Date.now()) setTimeout(() => fireReminder(rem), 5000);
        else scheduleReminder(rem);
      }
      if (reminders.size) emitLog('INFO', `${reminders.size} lembrete(s) pendente(s) restaurado(s).`);
    } catch {}
  }
  async function listReminders() {
    return [...reminders.values()]
      .filter(r => r.status === 'pending')
      .sort((a, b) => a.fireAt - b.fireAt);
  }

  function stickerTimeLine(startedAt, buffer, label = '512×512') {
    const ms = Math.max(1, Math.round(performance.now() - startedAt));
    const kb = Buffer.isBuffer(buffer) ? Math.max(1, Math.round(buffer.length / 1024)) : null;
    return { ms, kb, text: `⏱️ Pronta em *${formatStickerTime(ms)}* · ${label}${kb ? ` · ${kb} KB` : ''}` };
  }

  async function maybeSendStickerTime(activeSock, jid, rawMsg, config, kind, startedAt, buffer, extraNote = '') {
    const info = stickerTimeLine(startedAt, buffer);
    stickerTimings.record(kind, info.ms, { kb: info.kb });
    if (config?.settings?.stickerShowTime === 'ping') return info;
    const msg = extraNote ? `${info.text} · ${extraNote}` : info.text;
    await sendSafe(activeSock, jid, { text: msg }, rawMsg).catch(() => {});
    return info;
  }

  /** Aviso de atualização: depois que a conexão abre (ou após hot-reload), notifica TODOS nos grupos com @todos (hidetag). */
  async function announceUpdateIfPending(activeSock, { force = false } = {}) {
    if (!groupAnnouncements || (!force && announcedUpdate)) return;
    if (!activeSock) return;
    announcedUpdate = true;
    const pending = await readUpdateNotice();
    if (!pending) return;
    try {
      const config = await Promise.resolve(getConfig());
      const updateCfg = config.settings?.update || {};
      const on = updateCfg.notifyGroups !== false && isModuleOn(config, 'core') && (config.commands || []).some(c => c.name === 'avisodeatualizacao' && c.enabled);
      if (!on) { await clearUpdateNotice(); return; }
      const mentionAll = true; // sempre marcar todos nas novas atualizações
      // Mede desempenho (sem expor status do computador)
      const perfStarted = performance.now();
      let networkLine = '';
      let responseLine = '';
      try {
        const net = await (typeof extrasMod?.measureNetwork === 'function' ? extrasMod.measureNetwork() : (await loadExtras()).measureNetwork?.());
        if (net) networkLine = (await loadExtras()).formatNetworkLine ? (await loadExtras()).formatNetworkLine(net) : (net.downMbps != null ? `${net.downMbps} Mbps (ping ${net.pingMs} ms)` : '');
      } catch {}
      try {
        const rows = stickerTimings.summary();
        const avg = rows.length ? Math.round(rows.reduce((a, r) => a + (r.avg || 0) * (r.count || 0), 0) / Math.max(1, rows.reduce((a, r) => a + (r.count || 0), 0))) : null;
        const selfMs = Math.max(1, Math.round(performance.now() - perfStarted));
        responseLine = avg ? `${avg} ms (média figurinhas) · ${selfMs} ms (agora)` : `${selfMs} ms`;
      } catch { responseLine = `${Math.max(1, Math.round(performance.now() - perfStarted))} ms`; }

      const text = buildUpdateNotice({
        fromVersion: pending.fromVersion,
        toVersion: pending.toVersion,
        notes: pending.notes,
        highlights: pending.highlights,
        newCommands: pending.newCommands,
        files: pending.files,
        botName: config.settings.name,
        prefix: config.settings.prefix,
        mentionAll,
        hotReload: Boolean(pending.hotReload),
        networkLine,
        responseLine,
      });
      const all = typeof activeSock.groupFetchAllParticipating === 'function'
        ? await activeSock.groupFetchAllParticipating().catch(() => ({}))
        : {};
      const targets = Object.keys(all || {}).filter(jid => /@g\.us$/i.test(jid));
      if (config.settings?.primaryGroupJid && /@g\.us$/i.test(config.settings.primaryGroupJid) && !targets.includes(config.settings.primaryGroupJid)) {
        targets.unshift(config.settings.primaryGroupJid);
      }
      const own = normalizeUserId(activeSock.user?.id);
      const ownBase = String(activeSock.user?.id || '').split('@')[0].split(':')[0];
      let sent = 0;
      let mentionedTotal = 0;
      for (const jid of targets.slice(0, 50)) {
        try {
          let mentions;
          if (mentionAll) {
            const meta = all?.[jid] || (typeof activeSock.groupMetadata === 'function' ? await activeSock.groupMetadata(jid).catch(() => null) : null);
            const parts = Array.isArray(meta?.participants) ? meta.participants : [];
            mentions = parts
              .map(p => p?.id || p?.jid)
              .filter(id => id && String(id).split('@')[0].split(':')[0] !== ownBase);
            mentionedTotal += mentions.length;
          }
          await activeSock.sendMessage(jid, mentions?.length ? { text, mentions } : { text });
          sent += 1;
          // Pausa segura entre grupos para evitar limitação do WhatsApp.
          await new Promise(r => setTimeout(r, 1200));
        } catch {}
      }
      if (own) {
        try {
          await activeSock.sendMessage(own, { text: `${text}\n\n_(Enviado para ${sent} grupo(s)${mentionAll ? ` · ${mentionedTotal} participante(s) notificado(s)` : ''}.)_` });
        } catch {}
      }
      emitLog('OK', `Aviso de atualização v${pending.toVersion} enviado para ${sent} grupo(s) (${mentionedTotal} menções).`);
      state.messagesHandled += sent;
      notifyState();
    } catch (error) {
      emitLog('WARN', 'Não consegui avisar os grupos sobre a atualização: ' + String(error?.message || error).slice(0, 100));
    } finally {
      await clearUpdateNotice();
    }
  }

  /** Entrada de participantes: saúda quem chega (uma vez por pessoa, com limite de ritmo). */
  async function handleParticipants(activeSock, event) {
    if (!groupAnnouncements || !event?.id || event.action !== 'add' || /@g\.us$/i.test(event.id) === false) return;
    const config = await Promise.resolve(getConfig());
    const ownIds = [activeSock.user?.id, activeSock.user?.lid].filter(Boolean);
    const sameUser = (a, b) => String(a).split('@')[0].split(':')[0] === String(b).split('@')[0].split(':')[0];
    const groupName = typeof activeSock.groupMetadata === 'function'
      ? await activeSock.groupMetadata(event.id).then(meta => String(meta?.subject || '').slice(0, 40) || null).catch(() => null) : null;

    for (const jid of event.participants || []) {
      try {
        // O próprio bot foi adicionado: apresentação em vez de boas-vindas.
        if (ownIds.some(id => sameUser(id, jid))) {
          await activeSock.sendMessage(event.id, { text: greeter.botJoined({ chatId: event.id, config, groupName }) });
          emitLog('BOT', `Apresentação enviada ao entrar no grupo${groupName ? ' ' + groupName : ''}.`);
          continue;
        }
        const welcome = greeter.onParticipant({ action: 'add', chatId: event.id, userId: jid, pushName: null, botIds: ownIds, config, groupName });
        if (!welcome) continue;
        const number = String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
        const caption = number && /^\d+$/.test(number) && !String(jid).endsWith('@lid') ? `${welcome.text}\n@${number}` : welcome.text;
        const mentions = number && /^\d+$/.test(number) && !String(jid).endsWith('@lid') ? [jid] : undefined;
        let content = { text: caption, mentions };
        if (config.settings.welcomeImage !== false) {
          const image = await buildWelcomeImage({ groupName, botName: config.settings.name, prefix: config.settings.prefix }).catch(() => null);
          if (image) content = { image, caption, mentions };
        }
        await activeSock.sendMessage(event.id, content);
        state.messagesHandled += 1;
        emitLog('BOT', `Boas-vindas enviadas${groupName ? ' em ' + groupName : ''}.`);
      } catch (error) {
        emitLog('WARN', 'Não consegui enviar boas-vindas: ' + String(error?.message || error).slice(0, 100));
      }
    }
  }

  const UPDATE_NOTICE_FILE = 'aviso-atualizacao.json';
  async function readUpdateNotice() {
    const base = dataDir || process.cwd();
    try { return JSON.parse(await readFile(join(base, UPDATE_NOTICE_FILE), 'utf8')); } catch {}
    // Caso especial: a atualização que instalou esta função (2.7.0) não gravou o aviso. O supervisor marca o restart;
    // o manifesto do atualizador guarda de onde viemos e o que mudou.
    if (process.env.BMAX_UPDATED_FROM) {
      try {
        const pending = JSON.parse(await readFile(join(base, 'atualizacao-pendente.json'), 'utf8'));
        if (pending && pending.fromVersion && pending.toVersion) return { fromVersion: pending.fromVersion, toVersion: pending.toVersion, notes: 'Esta versão passou a avisar os grupos quando é atualizada, a dar boas-vindas a quem entra e traz o !menu novo.', files: pending.files || [] };
      } catch {}
    }
    return null;
  }
  async function clearUpdateNotice() {
    try { await rm(join(dataDir || process.cwd(), UPDATE_NOTICE_FILE)); } catch {}
  }

  let announcedUpdate = false;

  function isModuleOn(config, id) {
    return Array.isArray(config.modules) && config.modules.some(mod => mod.id === id && mod.enabled);
  }

  /** Modo padrão ("só comandos"): o bot só reconhece prefixo + comando ativo da lista. */
  function isStrict(config) {
    return config.settings.strictCommands !== false;
  }

  /** Resposta de jogo sem prefixo: só fora do modo "só comandos" ou quando o dono liga a opção. */
  function freeGameAnswers(config) {
    return !isStrict(config) || config.settings.gameAnswersWithoutPrefix === true;
  }

  /** O nome digitado é um comando ativo: atalho interno (ou apelido dele) ou comando da lista do dono. */
  function isRecognizedCommand(config, name) {
    const commands = Array.isArray(config.commands) ? config.commands : [];
    const sameName = commands.find(item => item.name === name);
    const featureModule = FEATURE_MODULES[name];
    if (featureModule && !(sameName && sameName.module !== featureModule)) return isCommandActive(config, name, featureModule);
    return Boolean(sameName && sameName.enabled && isModuleOn(config, sameName.module));
  }

  async function deliverGameOutcome(activeSock, jid, rawMsg, outcome) {
    let text = outcome.text;
    if (outcome.award) text += rewardGame(jid, outcome.award);
    if (outcome.finished) {
      clearGameTimer(jid);
      for (const id of outcome.participants || []) store.recordStat(id, 'gamesPlayed');
    }
    await sendSafe(activeSock, jid, { text }, rawMsg).catch(() => {});
    state.messagesHandled += 1;
    emitLog('BOT', outcome.finished ? `Jogo encerrado (${outcome.game}).` : `Jogada registrada (${outcome.game}).`);
    notifyState();
  }

  function resetLabel() {
    return formatDuration(store.msUntilReset());
  }

  // ───────── IA: limite diário por usuário + memória curta da conversa ─────────
  function aiQuota(sender, config) {
    const limit = resolveLimits(config.settings).aiDaily;
    const hasProvider = hasLlmProvider(config.settings);
    if (!hasProvider) return { hasProvider, allow: false, unlimited: true, limit, used: 0 };
    if (sender.fromMe || limit <= 0) return { hasProvider, allow: true, unlimited: true, limit, used: 0 };
    const used = store.usage(sender.id, 'ai');
    return { hasProvider, allow: used < limit, unlimited: false, limit, used };
  }

  function quotaFooter(used, limit) {
    const left = Math.max(0, limit - used);
    let footer = `\n\n_🤖 IA ${used}/${limit} hoje_`;
    if (left === 0) footer += `\n⚠️ Essa foi sua última pergunta de IA de hoje. O limite renova em ${resetLabel()}.`;
    else if (left <= 3) footer += `\n⚠️ Restam só *${left}* pergunta${left === 1 ? '' : 's'} de IA hoje.`;
    return footer;
  }

  function recallMemory(key) {
    const entry = chatMemory.get(key);
    if (!entry || Date.now() - entry.at > 30 * 60_000) return [];
    return entry.turns;
  }

  function remember(key, question, answer) {
    const turns = [
      ...recallMemory(key),
      { role: 'user', content: String(question).slice(0, 600) },
      { role: 'assistant', content: String(answer).slice(0, 1200) },
    ].slice(-10);
    chatMemory.delete(key);
    chatMemory.set(key, { at: Date.now(), turns });
    if (chatMemory.size > 300) chatMemory.delete(chatMemory.keys().next().value);
  }
  /** "!ia lembre que…", "!ia esqueça", "!ia o que você sabe": memória do grupo sem gastar a cota de IA. */
  async function handleMemoryCommand(activeSock, jid, rawMsg, { question, config, sender, isGroup }) {
    const command = parseMemoryCommand(question);
    if (!command) return false;
    const prefix = config.settings.prefix;
    const learning = config.settings.aiGroupLearning !== false;
    let text;
    if (command.kind === 'teach') {
      if (!learning) {
        text = `A memória da IA está desligada no painel (Intervalos & IA grátis → IA aprende com o grupo).`;
      } else {
        const result = await aiMemory.teach(jid, command.text, { by: sender.name });
        text = !result.ok ? `🙅 ${result.reason}`
          : result.duplicate ? `🧠 Isso eu já sabia! (${result.total} lembrança${result.total === 1 ? '' : 's'} ${isGroup ? 'deste grupo' : 'desta conversa'})`
          : `🧠 Anotado! Vou lembrar disso ${isGroup ? 'neste grupo' : 'aqui'}. (${result.total}/40) · *${prefix}ia esqueça* apaga tudo.`;
      }
    } else if (command.kind === 'forget') {
      const allowed = !isGroup || sender.fromMe || await isGroupAdmin(activeSock, jid, sender.id);
      if (!allowed) text = `Só administradores do grupo (ou o dono do bot) podem apagar a memória da IA.`;
      else text = (await aiMemory.forget(jid)) ? `🧹 Pronto, esqueci tudo o que tinha aprendido ${isGroup ? 'neste grupo' : 'nesta conversa'}.` : `Não havia nada guardado ${isGroup ? 'deste grupo' : 'desta conversa'}.`;
    } else {
      const snap = await aiMemory.snapshot(jid);
      const facts = await aiMemory.facts(jid);
      const lines = [];
      if (snap.profile) lines.push(`*O que aprendi ${isGroup ? 'do grupo' : 'da conversa'}:*\n${snap.profile}`);
      if (facts.length) lines.push(`*Lembranças (${facts.length}):*\n` + facts.slice(-15).map(fact => `• ${fact.text}`).join('\n'));
      if (!lines.length) lines.push(learning
        ? `Ainda não aprendi nada ${isGroup ? 'deste grupo' : 'desta conversa'}. Ensine com *${prefix}ia lembre que …*; com o tempo eu também resumo os assuntos daqui sozinho.`
        : 'A memória da IA está desligada no painel.');
      text = `🧠 *Memória do ${config.settings.name}*\n\n${lines.join('\n\n')}`;
    }
    await sendSafe(activeSock, jid, { text }, rawMsg);
    state.messagesHandled += 1;
    emitLog('BOT', `Memória da IA: ${command.kind}.`);
    notifyState();
    return true;
  }

  // ───────── v3.3.0 — falha de download: só o Administrador recebe o motivo, no privado ─────────
  const adminNoticeAt = new Map();
  async function notifyAdminDownloadFailure(activeSock, { jid, isGroup, command, error, sender }) {
    try {
      const config = await Promise.resolve(getConfig());
      if (config.settings?.notifyAdminOnDownloadFail === false) return;
      const info = classifyDownloadFailure(error?.message);
      // No máximo um aviso por tipo de problema a cada 15 min (evita encher o privado).
      if (Date.now() - (adminNoticeAt.get(info.kind) || 0) < 15 * 60_000) return;
      adminNoticeAt.set(info.kind, Date.now());
      const own = normalizeUserId(activeSock.user?.id);
      if (!own) return;
      const pfx = config.settings.prefix || '!';
      const where = isGroup
        ? await activeSock.groupMetadata(jid).then(meta => `grupo *${cleanName(meta?.subject, 'sem nome')}*`).catch(() => 'um grupo')
        : 'conversa privada';
      const detail = scrubPrivate(error?.message || '').replace(/\s+/g, ' ').slice(0, 200);
      await sendSafe(activeSock, own, {
        text:
          `⚠️ *Um vídeo não baixou*\n` +
          `• Pedido de *${sender?.name || 'alguém'}* (${pfx}${command}) em ${where}\n` +
          `• Motivo provável: ${info.hint}\n` +
          (detail ? `• Detalhe: _${detail}_\n` : '') +
          `\n_Quem pediu só viu "fale com o Administrador". Este aviso é só para você._`,
      });
    } catch {}
  }

  // ───────── v3.3.0 — conexão fácil do YouTube pelo WhatsApp (!youtube) ─────────
  let ytWatching = false;
  async function watchYoutubeLogin(activeSock, jid, pfx) {
    if (ytWatching || !youtubeLogin) return;
    ytWatching = true;
    const say = text => sendSafe(activeSock, jid, { text }).catch(() => {});
    try {
      const deadline = Date.now() + 6 * 60_000;
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        const st = youtubeLogin.status();
        if (st.site !== 'youtube') return;
        if (st.phase === 'connected') {
          await say('✅ *YouTube conectado!* Vou testar se está tudo certo…');
          const test = await testYoutubeAccess({ cookiesFile: join(dataDir || join(process.cwd(), 'dados'), 'cookies.txt') });
          await say(`${test.ok ? '🎉' : '⚠️'} ${test.message}${test.ok ? '' : `\nTente de novo com *${pfx}youtube conectar*.`}`);
          emitLog(test.ok ? 'OK' : 'WARN', `YouTube conectado pelo WhatsApp — teste: ${test.ok ? 'ok' : 'falhou'}.`);
          return;
        }
        if (st.phase === 'error') {
          await say(`⚠️ ${scrubPrivate(st.message || 'O login não foi concluído.')}\nEnvie *${pfx}youtube conectar* para tentar de novo.`);
          return;
        }
        if (st.phase === 'idle') return;
      }
    } catch {} finally { ytWatching = false; }
  }

  async function isGroupAdmin(activeSock, jid, userId) {
    if (typeof activeSock.groupMetadata !== 'function') return false;
    try {
      const meta = await activeSock.groupMetadata(jid);
      const me = normalizeUserId(userId);
      return (meta?.participants || []).some(p => p.admin && normalizeUserId(p.id) === me);
    } catch { return false; }
  }

  function extractGroupHint(config) {
    return config.settings.aiGroupLearning !== false;
  }
  /**
   * "!ia me mostra uma foto da Torre Eiffel": a IA refina o assunto, o bot busca uma foto
   * com licença aberta (Wikipédia/Commons) e envia com legenda e crédito.
   * Devolve true quando tratou o pedido (com foto ou com aviso).
   */
  async function handleImageRequest(activeSock, jid, rawMsg, { question, config, sender }) {
    const detected = detectImageRequest(question);
    if (!detected.wants) return false;
    const quota = aiQuota(sender, config);
    if (!quota.hasProvider) return false; // sem IA, segue o fluxo normal
    if (!quota.allow) {
      await sendSafe(activeSock, jid, { text: `🚫 Limite diário de IA atingido (${quota.limit}/${quota.limit}). Renova em ${resetLabel()}.` }, rawMsg);
      return true;
    }
    let plan = null;
    try { plan = await planImageReply(question, config.settings); } catch { plan = null; }
    if (plan?.refused) {
      await sendSafe(activeSock, jid, { text: 'Não consigo buscar esse tipo de imagem. Peça algo como um lugar, animal, objeto ou obra de arte.' }, rawMsg);
      return true;
    }
    const subject = plan?.subject || detected.subject;
    if (typeof activeSock.sendPresenceUpdate === 'function') { try { await activeSock.sendPresenceUpdate('composing', jid); } catch {} }
    const image = await findImage(subject).catch(() => null);
    if (!quota.unlimited) store.consume(sender.id, 'ai');
    if (!image) {
      const used = store.usage(sender.id, 'ai');
      await sendSafe(activeSock, jid, {
        text: `Não achei uma foto de *${subject}* nas bibliotecas livres. Tente descrever de outro jeito (ex.: o nome oficial do lugar ou do animal).` +
          (quota.unlimited ? '' : quotaFooter(used, quota.limit)),
      }, rawMsg);
      return true;
    }
    const caption = (plan?.caption || image.caption || subject) + `\n_📷 ${image.credit}_` + (quota.unlimited ? '' : quotaFooter(store.usage(sender.id, 'ai'), quota.limit));
    await sendSafe(activeSock, jid, { image: image.buffer, mimetype: image.mime, caption }, rawMsg);
    remember(`${jid}|${sender.id}`, question, `[enviei uma foto de ${subject}]`);
    state.messagesHandled += 1;
    emitLog('BOT', `Imagem enviada pela IA: ${subject} (${image.credit.split(' · ')[0]}).`);
    notifyState();
    return true;
  }
  async function askAssistant({ question, config, sender, jid, context, explicit }) {
    const quota = aiQuota(sender, config);
    const memoryKey = `${jid}|${sender.id}`;
    const groupContext = extractGroupHint(config) ? await aiMemory.contextFor(jid).catch(() => '') : '';
    const ai = await runAiAssistant({
      text: question,
      context,
      settings: config.settings,
      history: topicByJid.get(jid) || [],
      memory: recallMemory(memoryKey),
      groupContext,
      allowLlm: quota.allow,
      explicit,
      searchImpl: async (query, options) => {
        if (options?.raw) return searchWebResults(query, { braveKey: config.settings.braveKey, tavilyKey: config.settings.tavilyKey, serperKey: config.settings.serperKey });
        return searchWeb(query, { braveKey: config.settings.braveKey, tavilyKey: config.settings.tavilyKey, serperKey: config.settings.serperKey });
      },
    });

    if (ai.mode === 'route' && ai.command) {
      if (!explicit) return { route: ai, ai };
      const hint = reply(config, `${config.settings.prefix}${ai.command}`);
      return { text: hint || `Para isso, use *${config.settings.prefix}${ai.command}*.`, ai };
    }

    let text = ai.reply || 'Não consegui responder agora.';
    if (ai.usedLlm) {
      remember(memoryKey, question, text);
      if (!quota.unlimited) text += quotaFooter(store.consume(sender.id, 'ai'), quota.limit);
    } else if (quota.hasProvider && !quota.allow) {
      const firstNotice = store.flagOnce(sender.id, 'aiLimit');
      const prefix = config.settings.prefix;
      const notice = `🚫 *Limite diário de IA atingido* (${quota.limit}/${quota.limit}). Renova em ${resetLabel()}.`;
      if (ai.intent === 'fallback') {
        // O modo básico não achou resposta: avisa do limite sem sugerir o que está bloqueado.
        text = explicit || firstNotice
          ? `${notice}\n\nEnquanto isso, use *${prefix}p assunto* para pesquisar na web ou *${prefix}jogos* para jogar.`
          : null;
      } else if (explicit || firstNotice) {
        text = `${notice}\n\nEnquanto isso, respondi no modo básico (pesquisa):\n\n${text}`;
      }
    }
    return { text, ai };
  }

  // ───────── Pontos ─────────
  async function rewardMedia(activeSock, jid, rawMsg, sender, kind, config) {
    try {
      if (!isModuleOn(config, 'games')) return;
      const points = resolvePoints(config.settings);
      const result = store.addPoints(sender.id, {
        name: sender.name,
        points: points[kind] || 0,
        groupId: /@g\.us$/i.test(jid) ? jid : null,
        kind: 'media',
        stat: MEDIA_STATS[kind],
        dailyCap: points.dailyMediaCap,
      });
      const mode = config.settings.pointsNotify || 'smart';
      if (mode === 'never') return;
      const prefix = config.settings.prefix;
      let text = null;
      if (result.leveledUp) {
        text = `🎉 *${sender.name}* subiu para o *nível ${result.level} — ${result.title}*! Total: *${result.total} pts*.`;
      } else if (result.capNotice) {
        text = `🏁 *${sender.name}*, você bateu o limite de *${points.dailyMediaCap} pts* de mídia por hoje. ` +
          `Pode continuar criando; essa pontuação volta em ${resetLabel()}. Os jogos (*${prefix}jogos*) continuam valendo!`;
      } else if (result.awarded > 0 && (mode === 'always' || result.firstToday)) {
        text = `⭐ *+${result.awarded} pts* para *${sender.name}* · total *${result.total} pts*. Veja o *${prefix}rank*!`;
      }
      if (text) await sendSafe(activeSock, jid, { text }, rawMsg);
    } catch {}
  }

  function rewardGame(jid, award) {
    const result = store.addPoints(award.playerId, {
      name: award.name,
      points: award.points,
      groupId: /@g\.us$/i.test(jid) ? jid : null,
      kind: 'game',
      stat: 'gamesWon',
    });
    let text = `\n\n⭐ *+${result.awarded} pts* · total de ${award.name}: *${result.total} pts*`;
    if (result.leveledUp) text += `\n🎉 Subiu para o *nível ${result.level} — ${result.title}*!`;
    return text;
  }

  // ───────── Jogos ─────────
  function clearGameTimer(jid) {
    const timer = gameTimers.get(jid);
    if (timer) clearTimeout(timer);
    gameTimers.delete(jid);
  }

  function armGameTimer(activeSock, jid, token, timeoutMs) {
    clearGameTimer(jid);
    const timer = setTimeout(async () => {
      gameTimers.delete(jid);
      const expired = games.expire(jid, token);
      if (!expired || sock !== activeSock) return;
      for (const id of expired.participants || []) store.recordStat(id, 'gamesPlayed');
      await sendSafe(activeSock, jid, { text: expired.text }).catch(() => {});
    }, timeoutMs + 400);
    if (timer.unref) timer.unref();
    gameTimers.set(jid, timer);
  }

  function rankText(config, { jid, sender, scope, groupName }) {
    const prefix = config.settings.prefix;
    const points = resolvePoints(config.settings);
    const groupId = scope === 'group' ? jid : null;
    const top = store.leaderboard({ groupId, limit: 10 });
    const title = scope === 'group'
      ? `🏆 *Ranking — ${cleanName(groupName, 'este grupo')}*`
      : `🏆 *Ranking geral do ${config.settings.name}*`;
    const howTo = `_Como pontuar: figurinha +${points.sticker} · animada +${points.animated} · com som +${points.soundSticker} · ` +
      `vídeo baixado +${points.download} · jogos em ${prefix}jogos_`;
    const other = scope === 'group' ? `\n_${prefix}rank geral mostra o ranking de todos os chats._` : '';
    if (!top.length) return `${title}\n\nNinguém pontuou ainda. Seja o primeiro!\n\n${howTo}${other}`;

    const medals = ['🥇', '🥈', '🥉'];
    const lines = top.map(row => `${medals[row.position - 1] || `${row.position}º`} *${cleanName(row.name, 'Jogador')}* — ${row.points} pts · Nv ${row.level} ${row.title}`);
    const mine = store.position(sender.id, groupId);
    let footer = '';
    if (!mine) footer = `\n\n📍 Você ainda não pontuou${scope === 'group' ? ' neste grupo' : ''}.`;
    else if (mine.position > top.length) footer = `\n\n📍 Você: *${mine.position}º* com ${mine.points} pts`;
    return `${title}\n\n${lines.join('\n')}${footer}\n\n${howTo}${other}`;
  }

  function profileText(config, sender) {
    const prefix = config.settings.prefix;
    const limits = resolveLimits(config.settings);
    const extras = [];
    if (hasLlmProvider(config.settings)) {
      const free = sender.fromMe;
      extras.push(free || limits.aiDaily <= 0 ? '🤖 IA hoje: sem limite' : `🤖 IA hoje: ${store.usage(sender.id, 'ai')}/${limits.aiDaily}`);
      if (hasVisionProvider(config.settings)) extras.push(free || limits.visionDaily <= 0 ? '🎙️ Narração inteligente hoje: sem limite' : `🎙️ Narração inteligente hoje: ${store.usage(sender.id, 'vision')}/${limits.visionDaily}`);
      extras.push(`_Os limites renovam em ${resetLabel()}._`);
    }
    const tail = extras.length ? `\n${extras.join('\n')}` : '';
    const profile = store.profile(sender.id);
    if (!profile || profile.points <= 0) {
      return `👤 *${sender.name}*\n\nVocê ainda não tem pontos. Crie uma figurinha (*${prefix}f*), baixe um vídeo (*${prefix}b*) ` +
        `ou jogue (*${prefix}jogos*) para entrar no ranking!${tail ? '\n' + tail : ''}`;
    }
    const next = profile.nextAt ? `faltam ${profile.missing} pts para o nível ${profile.level + 1}` : 'nível máximo!';
    return `👤 *${cleanName(profile.name, sender.name)}*\n` +
      `⭐ *${profile.points} pts* · Nível ${profile.level} — ${profile.title} (${next})\n` +
      `📍 Posição geral: ${profile.position ? profile.position + 'º' : '—'}\n` +
      `🖼️ Figurinhas: ${profile.stickers} · 📥 Vídeos: ${profile.downloads} · 🎮 Vitórias: ${profile.gamesWon}${tail}`;
  }

  function gamesMenuText(config) {
    const prefix = config.settings.prefix;
    const points = resolvePoints(config.settings);
    const list = GAME_LIST.map(game => `${game.emoji} *${prefix}${game.id}* — ${game.description}`).join('\n');
    const howToAnswer = freeGameAnswers(config)
      ? 'escreva a resposta direto no chat enquanto o jogo estiver ativo'
      : `*${prefix}r sua resposta* — ex.: *${prefix}r b*`;
    return `🎮 *Jogos do ${config.settings.name}*\n\n${list}\n\n` +
      `*Dificuldade:* acrescente _facil_, _medio_ ou _dificil_ — ex.: *${prefix}quiz dificil*\n` +
      `*Como responder:* ${howToAnswer}\n` +
      `*Pontos:* fácil ${points.gameEasy} · médio ${points.gameMedium} · difícil ${points.gameHard} (+ bônus de velocidade)\n\n` +
      `*${prefix}parar* encerra o jogo · *${prefix}rank* mostra o ranking · *${prefix}pontos* mostra seu perfil`;
  }
  async function handleGameCommand(activeSock, jid, rawMsg, { featureName, parsed, config, sender, isGroup, gate }) {
    const prefix = config.settings.prefix;
    const respond = async text => {
      await sendSafe(activeSock, jid, { text }, rawMsg);
      state.messagesHandled += 1;
      notifyState();
    };

    if (featureName === 'rank') {
      const wantsGlobal = /\b(geral|global|todos)\b/i.test(parsed.args || '');
      const scope = isGroup && !wantsGlobal ? 'group' : 'global';
      let groupName = null;
      if (scope === 'group' && typeof activeSock.groupMetadata === 'function') {
        groupName = await activeSock.groupMetadata(jid).then(meta => meta?.subject || null).catch(() => null);
      }
      await respond(rankText(config, { jid, sender, scope, groupName }));
      emitLog('BOT', `Ranking ${scope === 'group' ? 'do grupo' : 'geral'} enviado.`);
      return;
    }
    if (featureName === 'pontos') {
      await respond(profileText(config, sender));
      emitLog('BOT', `Perfil de pontos enviado para ${sender.name}.`);
      return;
    }
    if (featureName === 'jogos') {
      await respond(gamesMenuText(config));
      emitLog('BOT', 'Lista de jogos enviada.');
      return;
    }
    if (featureName === 'parar') {
      const stopped = games.stop(jid);
      clearGameTimer(jid);
      await respond(stopped ? stopped.text : `Não há jogo em andamento aqui. Veja as opções em *${prefix}jogos*.`);
      return;
    }

    const current = games.active(jid);
    if (featureName === 'r') {
      // Resposta de jogo por comando (ex.: !r b) — é assim que se joga no modo "só comandos".
      if (!current) {
        await respond(`Não há jogo em andamento aqui. Comece um em *${prefix}jogos*.`);
        return;
      }
      const guess = (parsed.args || '').trim();
      const outcome = guess ? games.answer(jid, { id: sender.id, name: sender.name }, guess) : null;
      if (!outcome) {
        await respond(guess ? `Essa resposta não vale agora. ${current.answerHelp}.` : `${current.answerHelp}.`);
        return;
      }
      await deliverGameOutcome(activeSock, jid, rawMsg, outcome);
      return;
    }
    if (current) {
      await respond(`🎮 Já tem um jogo de *${current.label}* rolando aqui! ${current.answerHelp}, ou use *${prefix}parar* para encerrar.`);
      return;
    }
    if (!(await gate('game'))) return;
    const started = games.start(jid, featureName, parseDifficulty(parsed.args), { id: sender.id, name: sender.name }, {
      answerCommand: freeGameAnswers(config) ? null : `${prefix}r`,
    });
    if (!started) {
      await respond(gamesMenuText(config));
      return;
    }
    armGameTimer(activeSock, jid, started.token, started.timeoutMs);
    await respond(started.text);
    emitLog('BOT', `Jogo iniciado: ${started.label} (${started.difficultyLabel}).`);
  }
  // ───────── Voz inteligente das figurinhas ─────────
  /**
   * Cria a fala da figurinha: a IA com visão olha a imagem e narra algo divertido.
   * Sem chave, sem cota ou sem internet, cai em frases locais — a figurinha sai sempre.
   */
  async function smartNarration(imgBuffer, { config, sender, hint }) {
    const settings = config.settings;
    if (settings.smartVoice === false) return null;
    const limit = resolveLimits(settings).visionDaily;
    const hasProvider = Boolean(visionDescriber) || hasVisionProvider(settings);
    const unlimited = sender.fromMe || limit <= 0;
    let line = null;
    let source = 'local';
    let notice = null;

    if (hasProvider && (unlimited || store.usage(sender.id, 'vision') < limit)) {
      const describe = visionDescriber || describeImageForVoice;
      const described = await Promise.resolve().then(() => describe({ image: imgBuffer, settings, hint })).catch(() => null);
      if (described?.line) {
        line = described.line;
        source = described.provider || 'ia';
        if (!unlimited && store.consume(sender.id, 'vision') >= limit) {
          notice = `🎙️ *${sender.name}*, essa foi sua última narração inteligente de hoje (${limit}/${limit}). ` +
            `As próximas figurinhas saem com frases prontas; a IA volta em ${resetLabel()}.`;
        }
      }
    } else if (hasProvider && store.flagOnce(sender.id, 'visionLimit')) {
      notice = `🎙️ Limite diário de narração inteligente atingido (${limit}/${limit}). ` +
        `Sua figurinha saiu com uma frase pronta; a IA volta em ${resetLabel()}.`;
    }

    if (!line) line = await localFunLine(imgBuffer, hint).catch(() => null);
    return line ? { line, source, notice } : null;
  }

  async function voiceFromLine(line, config, preset) {
    try {
      const generateTts = ttsGenerator || textToSpeechMp3;
      const mp3 = await generateTts(line, { voicePreset: preset, humanize: config.settings.voiceHumanized !== false });
      return await encodeOggOpusForSoundSticker(mp3, { ext: 'mp3', maxSeconds: 9.9 });
    } catch {
      return null;
    }
  }

  function fitFor(config) {
    return { fit: normalizeFit(config.settings.stickerFit) };
  }

  async function sendNarratedImageSticker(activeSock, jid, rawMsg, { mediaTarget, config, sender, hint, caption, stickerMeta }) {
    const narStartedAt = performance.now();
    const imgBuffer = await downloadBoundedMedia(activeSock, mediaTarget, 5 * 1024 * 1024);
    const narration = await smartNarration(imgBuffer, { config, sender, hint });
    let opusResult = narration ? await voiceFromLine(narration.line, config, config.settings.smartVoicePreset || 'fun') : null;
    const narrated = Boolean(opusResult);
    if (!opusResult) {
      // Sem FFmpeg não há som: a figurinha ainda é entregue e o painel registra o motivo.
      opusResult = await makeChimeOgg().catch(error => {
        emitLog('WARN', `Figurinha enviada sem som: ${String(error?.message || 'FFmpeg indisponível.').slice(0, 140)}`);
        return null;
      });
    }

    if (!opusResult) {
      const sticker = await makeSticker(imgBuffer, caption, stickerMeta, fitFor(config));
      await sendSafe(activeSock, jid, { sticker, isAnimated: false }, rawMsg);
      emitLog('BOT', 'Figurinha de foto enviada.');
      state.messagesHandled += 1;
      notifyState();
      await rewardMedia(activeSock, jid, rawMsg, sender, 'sticker', config);
      return;
    }

    const animImg = await makeAnimatedCardFromImage(imgBuffer, caption, { ...stickerMeta, soundSha256: opusResult.sha256Base64 }, fitFor(config));
    await sendNativeSoundSticker(activeSock, jid, { webpBuffer: animImg, opusResult, quoted: rawMsg });
    await maybeSendStickerTime(activeSock, jid, rawMsg, config, '!fs', narStartedAt, animImg, narrated ? 'narrada IA' : 'som');
    emitLog('BOT', narrated
      ? `Figurinha narrada (${narration.source}): "${narration.line.slice(0, 60)}"`
      : 'Figurinha com som nativo (a partir da foto) enviada!');
    state.messagesHandled += 1;
    notifyState();
    if (narrated && narration.notice) await sendSafe(activeSock, jid, { text: narration.notice }, rawMsg).catch(() => {});
    await rewardMedia(activeSock, jid, rawMsg, sender, 'soundSticker', config);
    await publishToChannels(activeSock, {
      kind: 'sound_sticker',
      config,
      rawMsg,
      jid,
      sendContent: async targetJid => sendNativeSoundSticker(activeSock, targetJid, { webpBuffer: animImg, opusResult }),
    });
  }

  // ───────── !fsa (menu de sons) / !fsw (som pelo texto): figurinha com som de meme ─────────

  function parseReaction(text) {
    const value = String(text || '').trim().toLowerCase();
    if (!value) return null;
    // (sem \b: limite de palavra não funciona depois de emoji)
    if (/^(👍|❤️|😂|🤣|gostei|boa|top|curti|perfeito|massa|like)(?=$|[\s!.,]|\p{Emoji})/u.test(value)) return 'like';
    if (/^(👎|ruim|nao gostei|não gostei|horrivel|horrível|péssimo|pessimo|odiei|dislike)(?=$|[\s!.,]|\p{Emoji})/u.test(value)) return 'dislike';
    return null;
  }

  function mediaKeyOf(mediaTarget) {
    const media = mediaTarget?.media || {};
    return String(media.fileSha256 || media.fileEncSha256 || media.url || media.directPath || '').slice(0, 64) || `${mediaTarget?.kind || 'x'}:${Number(media.fileLength || 0)}`;
  }

  /** Baixa a foto ou o vídeo (com corte automático em 10 s) e um quadro para a IA olhar. */
  async function prepareMemeMedia(activeSock, mediaTarget) {
    const isVideo = mediaTarget.kind === 'video';
    if (isVideo) {
      const original = await downloadBoundedMedia(activeSock, mediaTarget, FS_VIDEO_MAX_BYTES);
      const declaredSec = Number(mediaTarget.media?.seconds || 0);
      const videoBuffer = declaredSec > 10.5 || original.length > DIRECT_VIDEO_BYTES ? await trimVideoClip(original, { start: 0, seconds: 10 }) : original;
      const frame = await extractVideoFrame(videoBuffer, { maxSeconds: 10 }).catch(() => null);
      return { isVideo, videoBuffer, imgBuffer: null, frame };
    }
    const imgBuffer = await downloadBoundedMedia(activeSock, mediaTarget, 5 * 1024 * 1024);
    return { isVideo, videoBuffer: null, imgBuffer, frame: imgBuffer };
  }

  /** Sugestões da IA para o menu (até 5 sons), respeitando a cota diária de visão. Devolve { files, seen }. */
  async function suggestSounds({ jid, frame, isVideo, items, config, sender }) {
    const visionLimit = resolveLimits(config.settings).visionDaily;
    const visionFree = sender.fromMe || visionLimit <= 0;
    const canSee = config.settings.smartVoice !== false && hasVisionProvider(config.settings) && (visionFree || store.usage(sender.id, 'vision') < visionLimit);
    if (!canSee || !frame) return { files: [], seen: null };
    let analysis = null;
    try { analysis = await memeMatcher.analyzeImage(frame, config.settings, { isVideoFrame: isVideo }); } catch { analysis = null; }
    if (!analysis) return { files: [], seen: null };
    if (!visionFree) store.consume(sender.id, 'vision');
    const tasteProfile = await taste.profile(jid).catch(() => null);
    const bonus = tasteProfile?.scores ? file => Math.max(-6, Math.min(6, (tasteProfile.scores[file] || 0) * 2)) : null;
    const avoid = new Set(tasteProfile?.avoid || []);
    const ranked = memeMatcher.shortlist(items.filter(item => !avoid.has(item.file)), analysis, { limit: 12, taste: bonus });
    let first = null;
    try { first = await memeMatcher.pickWithAi(ranked.slice(0, 12), analysis, config.settings, tasteProfile ? taste.describe(tasteProfile) : ''); } catch { first = null; }
    const ordered = first ? [first, ...ranked.filter(item => item.file !== first.file)] : ranked;
    return { files: ordered.slice(0, 5).map(item => item.file), seen: analysis.description || analysis.mood, mood: analysis.mood };
  }
  /** Monta e envia a figurinha com um som já decidido. */
  async function deliverMemeSticker(activeSock, jid, rawMsg, { item, media, mediaTarget, config, sender, stickerCaption, stickerMeta, origin, query = '', seen = null, mood = null, method = 'menu' }) {
    const prefix = config.settings.prefix;
    const memeStartedAt = performance.now();
    const meme = await memes.audioFor(item);
    const opusResult = await encodeOggOpusForSoundSticker(meme.mp3, { ext: meme.ext || 'mp3', maxSeconds: 9.9 });
    if (!opusResult) throw new Error('Não consegui converter o áudio do meme. Confira o FFmpeg no PC.');
    const soundMeta = { ...stickerMeta, soundSha256: opusResult.sha256Base64 };
    const webpBuffer = media.isVideo
      ? await makeAnimatedSticker(media.videoBuffer, soundMeta, { maxSeconds: 10, allowSoundLimit: true, ...fitFor(config) })
      : await makeAnimatedCardFromImage(media.imgBuffer, stickerCaption, soundMeta, fitFor(config));
    const sentSticker = await sendNativeSoundSticker(activeSock, jid, { webpBuffer, opusResult, quoted: rawMsg });
    if (sentSticker?.key?.id) {
      stickerSounds.set(sentSticker.key.id, { file: meme.file, mood });
      if (stickerSounds.size > 500) stickerSounds.delete(stickerSounds.keys().next().value);
    }

    // Gosto do grupo: escolha explícita (menu/!fsw) conta como "gostou"; repetir na mesma mídia = "não gostou" do anterior.
    const learned = await taste.recordChoice(jid, {
      userId: sender.id, mediaKey: mediaKeyOf(mediaTarget), file: meme.file, mood, method, explicit: origin === 'menu' || origin === 'fsw', byText: origin === 'fsw',
    }).catch(() => ({ redo: false }));
    memeRecent.set(jid, [...(memeRecent.get(jid) || []), meme.file].slice(-30));
    if (memeRecent.size > 500) memeRecent.delete(memeRecent.keys().next().value);

    const sourceLabel = meme.source === 'melhoresmemes' ? 'Melhores Memes' : 'Myinstants';
    const where = media.isVideo ? 'no vídeo' : 'na foto';
    let how;
    if (origin === 'menu') how = `🎵 *Som escolhido:* ${meme.title} (${opusResult.seconds}s, ${sourceLabel})`;
    else if (origin === 'ai') how = `✨ *Sugestão da IA:* ${meme.title} (${opusResult.seconds}s, ${sourceLabel})${seen ? `\n_Vi ${where}: ${seen}._` : ''}`;
    else if (origin === 'random') how = `🎲 *Sorteado:* ${meme.title} (${opusResult.seconds}s, ${sourceLabel})`;
    else if (origin === 'fsw' && method === 'link') how = `🔗 *Som do link:* ${meme.title} (${opusResult.seconds}s, ${sourceLabel})`;
    else if (origin === 'fsw') how = method === 'random'
      ? `🔎 Não achei um som parecido com "*${query}*"; usei um aleatório: *${meme.title}* (${opusResult.seconds}s, ${sourceLabel}).`
      : `🔎 *Som para "${query}":* ${meme.title} (${opusResult.seconds}s, ${sourceLabel})\n_${method === 'ai' ? 'Escolhido pela IA' : 'Escolhido por palavras-chave'}._`;
    else how = `🎵 ${meme.title} (${opusResult.seconds}s, ${sourceLabel})`;
    const tips = [`${prefix}fsa abre o menu de sons de novo`, `${prefix}fsw texto acha pelo nome`, `responda 👍 ou 👎 para eu aprender o gosto do grupo`];
    if (learned.redo) tips.unshift('anotei que o anterior não agradou');
    const memeTime = stickerTimeLine(memeStartedAt, webpBuffer);
    stickerTimings.record(origin === 'fsw' ? '!fsw' : '!fsa', memeTime.ms, { kb: memeTime.kb });
    const timeSuffix = config?.settings?.stickerShowTime === 'ping' ? '' : `\n${memeTime.text}`;
    await sendSafe(activeSock, jid, { text: `${how}${timeSuffix}\n_${tips.join(' · ')}._` }, rawMsg).catch(() => {});
    state.messagesHandled += 1;
    emitLog('BOT', `Figurinha com som de meme (${origin}${media.isVideo ? '/vídeo' : ''}): ${meme.title} [${meme.source}].`);
    notifyState();
    await rewardMedia(activeSock, jid, rawMsg, sender, 'soundSticker', config);
    await publishToChannels(activeSock, {
      kind: 'sound_sticker',
      config,
      rawMsg,
      jid,
      sendContent: async targetJid => sendNativeSoundSticker(activeSock, targetJid, { webpBuffer, opusResult }),
    });
  }

  /** !fsw: a pessoa escreveu o som que quer; a IA (ou as palavras-chave) escolhe entre os candidatos. */
  async function sendMemeSoundSticker(activeSock, jid, rawMsg, { mediaTarget, query, config, sender, stickerCaption, stickerMeta, fixedItem = null }) {
    const { items } = await memes.ensure();
    const tasteProfile = await taste.profile(jid).catch(() => null);
    const tasteForChoice = tasteProfile ? { avoid: tasteProfile.avoid, scores: tasteProfile.scores, note: taste.describe(tasteProfile) } : null;
    const media = await prepareMemeMedia(activeSock, mediaTarget);
    const choice = fixedItem
      ? { item: fixedItem, method: 'link', analysis: null }
      : await memeMatcher.choose({ image: null, text: query, isVideo: media.isVideo, items, settings: config.settings, allowAi: hasLlmProvider(config.settings), recentFiles: [], taste: tasteForChoice });
    await deliverMemeSticker(activeSock, jid, rawMsg, { item: choice.item, media, mediaTarget, config, sender, stickerCaption, stickerMeta, origin: 'fsw', query, method: choice.method, mood: choice.analysis?.mood || null });
  }

  /** !fsa: abre o menu de sons para a mídia enviada (sugestões da IA primeiro, quando há chave com visão). */
  async function openSoundMenu(activeSock, jid, rawMsg, { mediaTarget, config, sender }) {
    const prefix = config.settings.prefix;
    const { items, source } = await memes.ensure();
    const media = await prepareMemeMedia(activeSock, mediaTarget);
    const suggestion = await suggestSounds({ jid, frame: media.frame, isVideo: media.isVideo, items, config, sender }).catch(() => ({ files: [], seen: null }));
    const tasteProfile = await taste.profile(jid).catch(() => null);
    const session = soundMenu.open(jid, sender.id, {
      mediaTarget, items, suggested: suggestion.files, avoid: tasteProfile?.avoid || [], favorites: tasteProfile?.favorites || [],
      title: media.isVideo ? 'Sons para o seu vídeo' : 'Sons para a sua foto',
    });
    session.media = media;
    session.seen = suggestion.seen || null;
    session.mood = suggestion.mood || null;
    let intro = '';
    if (suggestion.seen) intro = `👀 Vi ${media.isVideo ? 'no vídeo' : 'na foto'}: _${suggestion.seen}_.\n`;
    else if (source === 'fallback') intro = '_Sites de som fora do ar: mostrando a lista reserva._\n';
    await sendSafe(activeSock, jid, { text: intro + soundMenu.render(session, { prefix, strict: isStrict(config) }) }, rawMsg);
    state.messagesHandled += 1;
    emitLog('BOT', `Menu de sons aberto (${items.length} sons${suggestion.files.length ? ', ' + suggestion.files.length + ' sugestões da IA' : ''}).`);
    notifyState();
  }

  /** Trata "!fsa 3", "!fsa mais", "!fsa buscar gato", "!fsa sorteio", "!fsa ia" com um menu aberto. Devolve true se tratou. */
  async function handleSoundMenuCommand(activeSock, jid, rawMsg, { command, config, sender, stickerCaption, stickerMeta, gate, working }) {
    const prefix = config.settings.prefix;
    const session = soundMenu.get(jid, sender.id);
    if (!session) return false;
    const respond = text => sendSafe(activeSock, jid, { text }, rawMsg);
    const show = () => respond(soundMenu.render(session, { prefix, strict: isStrict(config) }));

    if (command.kind === 'next') { soundMenu.next(session); await show(); return true; }
    if (command.kind === 'prev') { soundMenu.prev(session); await show(); return true; }
    if (command.kind === 'all') { soundMenu.clearSearch(session); await show(); return true; }
    if (command.kind === 'cancel') { soundMenu.close(jid, sender.id); await respond('Menu de sons fechado. Mande outra foto ou vídeo com *' + prefix + 'fsa* quando quiser.'); return true; }
    if (command.kind === 'search') {
      const found = soundMenu.search(session, command.query);
      if (!found) await respond(`Não achei nenhum som com "*${command.query}*". Tente outra palavra (ex.: risada, gato, explosão, funk), *${prefix}fsa todos* para a lista completa ou *${prefix}fsa sorteio*.`);
      else await show();
      return true;
    }

    let item = null;
    let origin = 'menu';
    if (command.kind === 'pick') {
      item = soundMenu.pick(session, command.number);
      if (!item) { await respond(`Não existe o número *${command.number}* nesta lista (1 a ${session.list.length}). Veja a página com *${prefix}fsa mais* ou *${prefix}fsa voltar*.`); return true; }
    } else if (command.kind === 'random') {
      const avoid = new Set((await taste.profile(jid).catch(() => null))?.avoid || []);
      const pool = session.items.filter(entry => !avoid.has(entry.file));
      item = memes.pick(pool.length ? pool : session.items, jid);
      origin = 'random';
    } else if (command.kind === 'ai') {
      if (!session.suggestedCount) { await respond(`Não tenho sugestão da IA para esta mídia${hasVisionProvider(config.settings) ? ' (cota do dia esgotada ou a IA não conseguiu ver a imagem)' : ' (nenhuma chave de IA com visão configurada)'}. Escolha um número ou use *${prefix}fsa sorteio*.`); return true; }
      item = session.items[0];
      origin = 'ai';
    } else {
      return false;
    }

    if (!(await gate('soundSticker'))) return true;
    await working('recording');
    soundMenu.close(jid, sender.id);
    await deliverMemeSticker(activeSock, jid, rawMsg, {
      item, media: session.media, mediaTarget: session.mediaTarget, config, sender, stickerCaption, stickerMeta, origin, seen: session.seen, mood: session.mood,
    });
    return true;
  }

  /**
   * !p com mídia: quando a pergunta pede foto/imagem, envia uma foto livre (Wikipédia/Commons);
   * quando pede vídeo, procura um link público e usa o download do !b. Caso contrário, só texto.
   */
  async function searchMediaFor(activeSock, jid, rawMsg, { query, config, answerText }) {
    const wantsVideo = /\b(v[íi]deo|videos?|clipe|trailer|filme|shorts?|reels?|tiktok)\b/i.test(query);
    const image = detectImageRequest(query);
    if (!wantsVideo && !image.wants) return false;
    if (image.wants && !wantsVideo) {
      const found = await findImage(image.subject || query).catch(() => null);
      if (!found) return false;
      await sendSafe(activeSock, jid, { image: found.buffer, mimetype: found.mime, caption: `${answerText}\n\n_📷 ${found.credit}_`.slice(0, 1024) }, rawMsg);
      return true;
    }
    // Vídeo: procura um link de plataforma nos resultados da pesquisa e baixa com o !b.
    if (!isCommandActive(config, 'b', 'download')) return false;
    const subject = query.replace(/\b(v[íi]deo|videos?|clipe|trailer|de|do|da|sobre|me\s+(mostra|manda|envia|traz))\b/gi, ' ').replace(/\s+/g, ' ').trim() || query;
    const results = await searchWebResults(`${subject} vídeo youtube`, { braveKey: config.settings.braveKey, tavilyKey: config.settings.tavilyKey, serperKey: config.settings.serperKey }).catch(() => []);
    const link = results.map(item => item.url).find(url => isPlatformUrl(url));
    if (!link) return false;
    const clip = await downloadVideo(link, { prefix: config.settings.prefix, cookiesFile: config.settings.cookiesFile || process.env.YT_DLP_COOKIES }).catch(() => null);
    if (!clip) return false;
    // v3.2.4: MP4 inline em HD (nunca documento)
    const ready = await prepareWhatsAppVideo(clip.buffer, {
      maxBytes: WA_VIDEO_TARGET_BYTES,
      duration: clip.duration,
      originalQuality: clip.quality,
      height: clip.height,
      fps: clip.fps,
    }).catch(() => ({ buffer: clip.buffer, mimetype: 'video/mp4', quality: clip.quality }));
    await sendSafe(activeSock, jid, { video: ready.buffer, mimetype: ready.mimetype || 'video/mp4', caption: `${answerText}\n\n_🎬 ${clip.title || clip.platform}${ready.transcoded ? ' · ' + ready.quality : ''}_`.slice(0, 1024) }, rawMsg);
    return true;
  }
  async function processIncomingMessage(activeSock, rawMsg) {
    const jid = rawMsg?.key?.remoteJid;
    if (!jid || isJidBroadcast(jid) || isJidStatusBroadcast(jid) || isJidNewsletter(jid)) return;
    const msgId = rawMsg.key?.id;
    if (msgId && (sentIds.has(msgId) || processedIds.has(msgId))) return;

    const rawTs = Number(rawMsg.messageTimestamp?.low ?? rawMsg.messageTimestamp ?? 0);
    if (rawTs > 0 && Date.now() / 1000 - rawTs > 180) return;

    const extracted = extractIncomingPayload(rawMsg);
    if (!extracted) return;
    if (extracted.mediaTarget && !rawMsg.key?.fromMe && !sentIds.has(msgId)) {
      recentMediaByJid.set(jid, { ...extracted.mediaTarget, at: Date.now() });
      if (recentMediaByJid.size > 400) {
        const firstKey = recentMediaByJid.keys().next().value;
        if (firstKey) recentMediaByJid.delete(firstKey);
      }
    } else if (extracted.mediaTarget && rawMsg.key?.fromMe && !sentIds.has(msgId) && !extracted.text) {
      recentMediaByJid.set(jid, { ...extracted.mediaTarget, at: Date.now() });
    }
    if (!extracted.text) return;

    const config = await Promise.resolve(getConfig());
    liveIntervals = resolveIntervals(config.settings);
    const pointsConfig = resolvePoints(config.settings);
    liveGamePoints = { easy: pointsConfig.gameEasy, medium: pointsConfig.gameMedium, hard: pointsConfig.gameHard };
    if (config.settings.timezone) liveTimezone = config.settings.timezone;
    await store.ready();

    const sender = senderOf(activeSock, rawMsg, jid);
    const isGroup = /@g\.us$/i.test(jid);
    // IA que aprende com o grupo: observa conversas comuns (só em RAM) e, de tempos em tempos,
    // resume o que o grupo fala. Mensagens de comando não entram.
    liveSettingsForMemory = config.settings;
    if (config.settings.aiGroupLearning !== false && hasLlmProvider(config.settings) && !extracted.text.startsWith(config.settings.prefix)) {
      aiMemory.observe(jid, { name: sender.name, text: extracted.text });
      if (aiMemory.dueForProfile(jid)) {
        const chatName = /@g\.us$/i.test(jid) && typeof activeSock.groupMetadata === 'function'
          ? await activeSock.groupMetadata(jid).then(meta => meta?.subject || null).catch(() => null) : null;
        void aiMemory.maybeSummarize(jid, { chatName });
      }
    }
    const markProcessed = () => {
      if (!msgId || processedIds.has(msgId)) return;
      processedIds.set(msgId, Date.now());
      if (processedIds.size > 2000) {
        const cutoff = Date.now() - 3_600_000;
        for (const [k, at] of processedIds) if (at < cutoff) processedIds.delete(k);
      }
    };

    let parsed = parseCommandText(config.settings.prefix, extracted.text);
    let fromNatural = false;

    // Reação a uma figurinha de meme: "👍"/"👎"/"gostei"/"ruim" respondendo à figurinha do bot ensina o gosto.
    if (!parsed && isModuleOn(config, 'multimedia')) {
      const quotedId = rawMsg.message?.extendedTextMessage?.contextInfo?.stanzaId;
      const verdict = quotedId && sentIds.has(quotedId) ? parseReaction(extracted.text) : null;
      if (verdict) {
        markProcessed();
        if (await taste.react(jid, verdict, stickerSounds.get(quotedId) || null).catch(() => false)) {
          try { await activeSock.sendMessage(jid, { react: { text: verdict === 'like' ? '🧠' : '📝', key: rawMsg.key } }); } catch {}
          emitLog('AI', `Gosto do grupo atualizado (${verdict}).`);
        }
        return;
      }
    }
    // Menu de sons aberto: fora do modo "só comandos", um número solto ("3") também escolhe o som.
    if (!parsed && !isStrict(config) && /^\d{1,3}$/.test(extracted.text.trim()) && soundMenu.get(jid, sender.id) && isModuleOn(config, 'multimedia')) {
      parsed = { name: 'fsa', args: extracted.text.trim(), text: `${config.settings.prefix}fsa ${extracted.text.trim()}` };
    }
    // Resposta de jogo sem prefixo: só quando o dono permite (ou fora do modo "só comandos").
    if (!parsed && freeGameAnswers(config) && games.active(jid) && isModuleOn(config, 'games')) {
      const outcome = games.answer(jid, { id: sender.id, name: sender.name }, extracted.text);
      if (outcome) {
        markProcessed();
        await deliverGameOutcome(activeSock, jid, rawMsg, outcome);
        return;
      }
    }
    const aiOn = config.settings.aiEnabled !== false &&
      (!config.modules || config.modules.some(m => m.id !== 'ai' || m.enabled));
    const naturalOn = !isStrict(config) && aiOn && config.settings.aiNaturalLanguage !== false;

    // IA entende linguagem natural quando não há prefixo, sem monopolizar conversas comuns de grupo.
    if (!parsed && naturalOn) {
      const hasImage = extracted.mediaTarget?.kind === 'image';
      const hasVideo = extracted.mediaTarget?.kind === 'video';
      const detected = detectIntent(extracted.text, { hasImage, hasVideo });
      const custom = matchCustomCommand(extracted.text, config.commands || [], config.modules || []);
      const ctx = rawMsg.message?.extendedTextMessage?.contextInfo;
      const ownIds = [activeSock.user?.id, activeSock.user?.lid].filter(Boolean);
      const ownUser = value => Boolean(value) && ownIds.some(id =>
        String(id).split(':')[0].split('@')[0] === String(value).split(':')[0].split('@')[0]);
      const addressed = (ctx?.mentionedJid || []).some(ownUser) || ownUser(ctx?.participant);
      const explicitMediaRequest = (hasImage || hasVideo) && ['f', 'fs', 'fst', 'a'].includes(detected.command) && detected.confidence >= 0.72;
      if (isGroup && !addressed && !explicitMediaRequest) return;

      if (custom && (!detected.command || custom.confidence >= detected.confidence)) {
        parsed = { name: custom.command, args: '', text: `${config.settings.prefix}${custom.command}` };
        fromNatural = true;
        emitLog('AI', `Comando personalizado entendido: ${config.settings.prefix}${custom.command}.`);
      } else if (detected.command && detected.command !== 'ia' && detected.confidence >= 0.62) {
        parsed = { name: detected.command, args: detected.args, text: `${config.settings.prefix}${detected.command}${detected.args ? ' ' + detected.args : ''}` };
        fromNatural = true;
        emitLog('AI', `IA entendeu "${extracted.text.slice(0, 40)}" → ${config.settings.prefix}${detected.command} (${Math.round(detected.confidence * 100)}%)`);
      } else if (extracted.text.trim().length >= 3) {
        markProcessed();
        // Conversa natural respeita o intervalo em silêncio (sem aviso a cada mensagem).
        if (!checkCooldown(sender, 'ai').ok) return;
        emitLog('CMD', extracted.text.slice(0, 60));
        try {
          const answer = await askAssistant({ question: extracted.text, config, sender, jid, context: { hasImage, hasVideo }, explicit: false });
          if (answer.route) {
            const ai = answer.route;
            parsed = { name: ai.command, args: ai.args, text: `${config.settings.prefix}${ai.command}${ai.args ? ' ' + ai.args : ''}` };
            fromNatural = true;
            emitLog('AI', `IA acionou ${config.settings.prefix}${ai.command}.`);
          } else {
            if (!answer.text) return; // limite diário já avisado hoje: não repete a cada mensagem
            await sendSafe(activeSock, jid, { text: answer.text }, rawMsg);
            state.messagesHandled += 1;
            emitLog('BOT', `IA respondeu (${answer.ai.intent}${answer.ai.provider ? ' · ' + answer.ai.provider : ''}).`);
            notifyState();
            return;
          }
        } catch (error) {
          emitLog('WARN', String(error?.message || 'IA indisponível.').slice(0, 160));
          return;
        }
      }
    }

    if (!parsed) return;
    // Modo "só comandos": texto com prefixo que não é um comando ativo da lista — "!!!", "! oi",
    // comando de outro bot, comando pausado — é ignorado em silêncio, sem resposta automática.
    if (isStrict(config) && !fromNatural) {
      const afterPrefix = extracted.text.trim().slice(config.settings.prefix.length);
      const wellFormed = !/^\s/.test(afterPrefix) && /^[a-z0-9][a-z0-9_-]{0,23}$/.test(parsed.name);
      if (!wellFormed || !isRecognizedCommand(config, parsed.name)) return;
    }
    markProcessed();
    emitLog('CMD', `${config.settings.prefix}${parsed.name}${parsed.args ? ' ' + parsed.args.slice(0, 40) : ''}`);

    // Por padrão a figurinha sai limpa, sem texto escrito por cima (ajustável no painel).
    const overlayOn = config.settings.stickerTextOverlay === true;
    // Enquadramento 512×512: 'contain' (inteira, padrão do WhatsApp) ou 'cover' (cheia, recortada).
    const fitOptions = { fit: normalizeFit(config.settings.stickerFit) };
    const stickerMeta = { packName: config.settings.name, author: config.settings.author };
    const requestedCaption = fromNatural ? stickerCaptionFromRequest(extracted.text) : parsed.args;
    const stickerCaption = overlayOn ? requestedCaption : '';
    const featureName = resolveFeatureName(parsed.name);
    let featureModule = FEATURE_MODULES[parsed.name] || null;
    // Um comando personalizado com o mesmo nome de um atalho continua sendo do dono.
    const sameName = (config.commands || []).find(item => item.name === parsed.name);
    if (featureModule && sameName && sameName.module !== featureModule) featureModule = null;

    const gate = async kind => {
      const result = checkCooldown(sender, kind);
      if (result.ok) return true;
      if (result.warn) {
        await sendSafe(activeSock, jid, {
          text: `⏳ *Calma aí, ${sender.name}!* Aguarde *${result.wait}s* para ${COOLDOWN_LABELS[kind] || 'usar esse comando de novo'}.`,
        }, rawMsg).catch(() => {});
      }
      return false;
    };
    const working = async mode => {
      if (typeof activeSock.sendPresenceUpdate !== 'function') return;
      try { await activeSock.sendPresenceUpdate(mode, jid); } catch {}
    };

    try {
      if (featureModule) {
        if (!isCommandActive(config, parsed.name, featureModule)) {
          const disabledText = reply(config, parsed.text);
          if (disabledText) await sendSafe(activeSock, jid, { text: disabledText }, rawMsg);
          return;
        }

        if (featureModule === 'games' && !NON_ROUND_GAME_FEATURES.has(featureName)) {
          await handleGameCommand(activeSock, jid, rawMsg, { featureName, parsed, config, sender, isGroup, gate });
          return;
        }

        if (featureName === 'ia') {
          const question = (parsed.args || '').trim();
          if (question.length < 2) {
            await sendSafe(activeSock, jid, {
              text: `Escreva sua pergunta depois do comando.\nEx.: *${config.settings.prefix}ia o que é energia solar?*`,
            }, rawMsg);
            return;
          }
          if (!(await gate('ai'))) return;
          if (await handleMemoryCommand(activeSock, jid, rawMsg, { question, config, sender, isGroup })) return;
          if (await handleImageRequest(activeSock, jid, rawMsg, { question, config, sender })) return;
          await working('composing');
          const answer = await askAssistant({
            question,
            config,
            sender,
            jid,
            context: {
              hasImage: extracted.mediaTarget?.kind === 'image',
              hasVideo: extracted.mediaTarget?.kind === 'video',
            },
            explicit: true,
          });
          const topics = topicByJid.get(jid) || [];
          topics.push(question.slice(0, 60));
          topicByJid.set(jid, topics.slice(-4));
          await sendSafe(activeSock, jid, { text: answer.text }, rawMsg);
          state.messagesHandled += 1;
          emitLog('BOT', `IA respondeu (${answer.ai.intent}${answer.ai.provider ? ' · ' + answer.ai.provider : ''}).`);
          notifyState();
          return;
        }

        if (featureName === 'p') {
          if (!parsed.args || parsed.args.length < 2) {
            await sendSafe(activeSock, jid, {
              text: `Diga o que pesquisar.\nEx.: *${config.settings.prefix}p melhor celular custo benefício*`,
            }, rawMsg);
            return;
          }
          if (!(await gate('search'))) return;
          await working('composing');
          const wantsFull = /\s(completo|completa|links?|fontes)\s*$/i.test(parsed.args);
          if (wantsFull) parsed.args = parsed.args.replace(/\s(completo|completa|links?|fontes)\s*$/i, '').trim();
          const query = buildResearchQuery(parsed.args, topicByJid.get(jid) || []);
          const useAi = !wantsFull && config.settings.aiEnabled !== false && config.settings.aiAutoSearch !== false;

          let answer = null;
          if (useAi) {
            try {
              const results = await searchWebResults(query, { braveKey: config.settings.braveKey, tavilyKey: config.settings.tavilyKey, serperKey: config.settings.serperKey });
              answer = summarizeForWhatsApp(results, query);
            } catch {}
          }
          if (!answer) {
            answer = await searchWeb(query, { braveKey: config.settings.braveKey || process.env.BRAVE_SEARCH_API_KEY, tavilyKey: config.settings.tavilyKey, serperKey: config.settings.serperKey });
          }

          const topics = topicByJid.get(jid) || [];
          topics.push(query.slice(0, 60));
          topicByJid.set(jid, topics.slice(-4));

          // Resposta curta da IA (quando há chave) + foto/vídeo quando a pergunta pede.
          let shortAnswer = null;
          if (useAi && hasLlmProvider(config.settings)) {
            try {
              const llm = await askLlm({
                prompt: `Pergunta: ${parsed.args}\n\nResultados de pesquisa (use só como base; não cite links nem sites):\n${String(answer).slice(0, 2500)}`,
                system: chatSystemPrompt({ name: config.settings.name, author: config.settings.author, prefix: config.settings.prefix }),
                settings: config.settings,
                maxTokens: 320,
                temperature: 0.4,
                timeoutMs: 20_000,
              });
              if (llm?.text) shortAnswer = tidyChatReply(llm.text, 900);
            } catch {}
          }
          const sentMedia = await searchMediaFor(activeSock, jid, rawMsg, { query: parsed.args, config, answerText: shortAnswer || `🔎 *${parsed.args}*` }).catch(() => false);
          if (!sentMedia) await sendSafe(activeSock, jid, { text: shortAnswer ? `${shortAnswer}\n\n_Fontes: ${config.settings.prefix}p ${parsed.args} completo mostra os links._` : answer }, rawMsg);
          else if (!shortAnswer) await sendSafe(activeSock, jid, { text: answer }, rawMsg).catch(() => {});
          state.messagesHandled += 1;
          emitLog('BOT', `Pesquisa enviada (${query.slice(0, 32)})${sentMedia ? ' + mídia' : ''}${shortAnswer ? ' + resumo IA' : ''}`);
          notifyState();
          return;
        }

        const youtubeArgLink = featureName === 'youtube' ? extractUrl(parsed.args || '') : '';
        if (['b', 'yt', 'ig', 'ttk', 'x', 'fb'].includes(featureName) || (featureName === 'youtube' && youtubeArgLink)) {
          const quotedMsg = extractMessageContent(rawMsg?.message)?.extendedTextMessage?.contextInfo?.quotedMessage;
          const quotedText = quotedMsg?.conversation || quotedMsg?.extendedTextMessage?.text || quotedMsg?.imageMessage?.caption || quotedMsg?.videoMessage?.caption || '';
          const rawLinkSource = parsed.args?.trim() || quotedText.trim();
          const link = extractUrl(rawLinkSource);
          const platform = link ? detectPlatform(link) : null;
          const shortcut = {
            yt: { id: 'youtube', label: 'YouTube' },
            youtube: { id: 'youtube', label: 'YouTube' },
            ig: { id: 'instagram', label: 'Instagram' },
            ttk: { id: 'tiktok', label: 'TikTok' },
            x: { id: 'twitter', label: 'X (Twitter)' },
            fb: { id: 'facebook', label: 'Facebook' },
          }[featureName] || null;
          if (!link) {
            if (shortcut) {
              await sendSafe(activeSock, jid, {
                text:
                  `📥 *Download de ${shortcut.label}*\n\n` +
                  `Envie ou responda a um link com *${config.settings.prefix}${parsed.name} <link>*.\n` +
                  `Ex.: *${config.settings.prefix}${parsed.name} https://...*`,
              }, rawMsg);
              return;
            }
            const hasCookies = Boolean(resolveCookiesFile({ cookiesFile: config.settings.cookiesFile || process.env.YT_DLP_COOKIES }));
            await sendSafe(activeSock, jid, {
              text:
                `📥 *Download de vídeo (melhor qualidade)*\n\n` +
                `Envie ou responda a um link de *X (Twitter)*, *Instagram Reels*, *TikTok* ou *YouTube/Shorts*:\n` +
                `${config.settings.prefix}b https://x.com/usuario/status/...\n` +
                `${config.settings.prefix}b https://www.instagram.com/reel/...\n` +
                `${config.settings.prefix}b https://www.tiktok.com/@user/video/...\n` +
                `${config.settings.prefix}b https://youtube.com/shorts/...\n\n` +
                `Atalhos: *${config.settings.prefix}yt* YouTube · *${config.settings.prefix}ig* Instagram · *${config.settings.prefix}ttk* TikTok · *${config.settings.prefix}x* X · *${config.settings.prefix}fb* Facebook\n` +
                `Sempre na melhor qualidade disponível, em vídeo MP4 direto no WhatsApp.\n` +
                `Também aceita link direto terminado em .mp4\n\n` +
                (hasCookies ? `✅ Conta conectada (vídeos com login liberados).` : `💡 Algum vídeo não baixou? Fale com o *Administrador*.`),
            }, rawMsg);
            return;
          }
          if (shortcut && platform?.id !== shortcut.id) {
            await sendSafe(activeSock, jid, {
              text: `Use *${config.settings.prefix}${parsed.name}* com um link do *${shortcut.label}*.`,
            }, rawMsg);
            return;
          }
          if (!(await gate('download'))) return;
          await sendSafe(activeSock, jid, {
            text: platform
              ? `⏳ Baixando vídeo do *${platform.label}*… aguarde alguns segundos.`
              : '⏳ Baixando vídeo…',
          }, rawMsg);
          const clip = await downloadVideo(link, {
            prefix: config.settings.prefix,
            cookiesFile: config.settings.cookiesFile || process.env.YT_DLP_COOKIES,
          });
          // v3.2.4: sempre MP4 de vídeo inline em HD — nunca documento
          await sendSafe(activeSock, jid, { text: '🎬 Ajustando o vídeo para a melhor qualidade do WhatsApp (HD)…' }, rawMsg).catch(() => {});
          const ready = await prepareWhatsAppVideo(clip.buffer, {
            maxBytes: WA_VIDEO_TARGET_BYTES,
            duration: clip.duration,
            originalQuality: clip.quality,
            height: clip.height,
            fps: clip.fps,
          });
          const sizeMb = (ready.size / (1024 * 1024)).toFixed(1);
          const qLabel = ready.transcoded ? `${ready.quality}` : (clip.quality || (clip.height ? `${clip.height}p` : 'melhor qualidade'));
          const hdTag = ready.transcoded ? ' · HD' : '';
          const codecTxt = clip.vcodec && clip.vcodec !== 'none' ? ` · ${clip.vcodec}${clip.acodec && clip.acodec !== 'none' ? '/' + clip.acodec : ''}` : '';
          const caption = clip.title
            ? `📥 *${clip.title}*\n_${clip.platform} · ${qLabel}${hdTag}${codecTxt} · ${sizeMb} MB · ${config.settings.name} por ${config.settings.author}_`
            : `📥 Vídeo ${clip.platform} · ${qLabel}${hdTag}${codecTxt} · ${sizeMb} MB · ${config.settings.name} por ${config.settings.author}`;
          await sendSafe(activeSock, jid, {
            video: ready.buffer,
            mimetype: ready.mimetype,
            caption,
          }, rawMsg);
          state.messagesHandled += 1;
          emitLog('BOT', `Vídeo ${clip.platform} enviado como MP4 (${qLabel}${hdTag}, ${sizeMb} MB${ready.transcoded ? ', otimizado p/ WhatsApp' : ', sem recodificação'})`);
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'download', config);
          await publishToChannels(activeSock, {
            kind: 'video',
            config,
            rawMsg,
            jid,
            sendContent: async targetJid =>
              activeSock.sendMessage(targetJid, { video: ready.buffer, mimetype: ready.mimetype, caption }),
          });
          return;
        }

        const cachedMedia = recentMediaByJid.get(jid);
        const mediaWindowMs = liveIntervals.mediaWindow * 1000;
        const mediaTarget = extracted.mediaTarget || (cachedMedia && Date.now() - cachedMedia.at < mediaWindowMs ? cachedMedia : null);

        if (featureName === 'f') {
          if (mediaTarget?.kind !== 'image') {
            await sendSafe(activeSock, jid, {
              text: `Envie ou encaminhe uma foto com a legenda *${config.settings.prefix}f*, ou responda a uma foto da conversa.`,
            }, rawMsg);
            return;
          }
          if (!(await gate('sticker'))) return;
          const t0 = performance.now();
          const imgBuffer = await downloadBoundedMedia(activeSock, mediaTarget, 5 * 1024 * 1024);
          const sticker = await makeSticker(imgBuffer, stickerCaption, stickerMeta, fitOptions);
          await sendSafe(activeSock, jid, { sticker, isAnimated: false, width: 512, height: 512 }, rawMsg);
          const timing = await maybeSendStickerTime(activeSock, jid, rawMsg, config, '!f', t0, sticker, fitOptions.fit);
          state.messagesHandled += 1;
          emitLog('BOT', `Figurinha 512×512 enviada em ${formatStickerTime(timing.ms)} (${timing.kb || '?'} KB).`);
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'sticker', config);
          await publishToChannels(activeSock, {
            kind: 'sticker',
            config,
            rawMsg,
            jid,
            sendContent: async targetJid => activeSock.sendMessage(targetJid, { sticker, isAnimated: false }),
          });
          return;
        }

        if (featureName === 'fs') {
          if (mediaTarget?.kind === 'video') {
            const declaredSec = Number(mediaTarget.media?.seconds || 0);
            // Corte automático: qualquer duração é aceita. Sem pedido, entram os primeiros 10s;
            // "!fs 0:20" começa em 20s e "!fs 5-12" usa de 5s a 12s.
            const range = fromNatural ? null : parseClipRange(parsed.args, 10);
            const clipStart = range ? range.start : 0;
            const clipSeconds = range ? range.seconds : 10;
            if (declaredSec > 0 && clipStart > Math.max(0, declaredSec - 1)) {
              await sendSafe(activeSock, jid, {
                text: `Esse vídeo tem ${formatClock(declaredSec)}. Escolha um início antes disso — ex.: *${config.settings.prefix}fs ${formatClock(Math.max(0, declaredSec - 10))}*.`,
              }, rawMsg);
              return;
            }
            if (!(await gate('soundSticker'))) return;
            const fsStartedAt = performance.now();
            await working('recording');
            const original = await downloadBoundedMedia(activeSock, mediaTarget, FS_VIDEO_MAX_BYTES);
            // Vídeo pesado ou trecho escolhido: recorta um clipe curto antes de montar a figurinha.
            // Vídeo leve sem pedido de trecho segue direto: a própria conversão já usa só os 10s iniciais.
            const needsTrim = Boolean(range) || original.length > DIRECT_VIDEO_BYTES;
            const videoBuffer = needsTrim
              ? await trimVideoClip(original, { start: clipStart, seconds: clipSeconds })
              : original;
            const opusResult = await encodeOggOpusForSoundSticker(videoBuffer, {
              ext: 'mp4',
              maxSeconds: Math.min(9.9, clipSeconds),
              allowMissingAudio: true,
            });
            const animated = await makeAnimatedSticker(
              videoBuffer,
              { ...stickerMeta, soundSha256: opusResult?.sha256Base64 },
              { maxSeconds: clipSeconds, allowSoundLimit: true, ...fitOptions }
            );
            const autoCut = !range && (declaredSec > 10.5 || original.length > DIRECT_VIDEO_BYTES);
            const cutNote = range
              ? ` · trecho ${formatClock(clipStart)}–${formatClock(clipStart + clipSeconds)}`
              : autoCut ? ` · vídeo${declaredSec ? ' de ' + formatClock(declaredSec) : ' longo'} cortado nos primeiros 10s` : '';
            if (opusResult) {
              await sendNativeSoundSticker(activeSock, jid, { webpBuffer: animated, opusResult, quoted: rawMsg });
              const timing = await maybeSendStickerTime(activeSock, jid, rawMsg, config, '!fs', fsStartedAt, animated, `som ${opusResult.seconds}s`);
              emitLog('BOT', `Figurinha com som nativo (${opusResult.seconds}s) enviada em ${formatStickerTime(timing.ms)}!${cutNote}`);
            } else {
              await sendSafe(activeSock, jid, { sticker: animated, isAnimated: true, width: 512, height: 512 }, rawMsg);
              await maybeSendStickerTime(activeSock, jid, rawMsg, config, '!fs', fsStartedAt, animated, 'vídeo sem áudio');
              emitLog('BOT', `Figurinha animada enviada (vídeo sem faixa de áudio)${cutNote}.`);
            }
            state.messagesHandled += 1;
            notifyState();
            // Explica o corte uma vez por dia para cada pessoa, sem repetir a cada figurinha.
            if (autoCut && store.flagOnce(sender.id, 'trimTip')) {
              await sendSafe(activeSock, jid, {
                text: `✂️ ${declaredSec > 10.5 ? `Seu vídeo tinha ${formatClock(declaredSec)}: usei` : 'Vídeo longo: usei'} os *primeiros 10s*.\n` +
                  `Para escolher o trecho: *${config.settings.prefix}fs 0:20* (começa em 20s) ou *${config.settings.prefix}fs 5-12* (de 5s a 12s).`,
              }, rawMsg).catch(() => {});
            }
            await rewardMedia(activeSock, jid, rawMsg, sender, opusResult ? 'soundSticker' : 'animated', config);
            await publishToChannels(activeSock, {
              kind: opusResult ? 'sound_sticker' : 'sticker',
              config,
              rawMsg,
              jid,
              sendContent: async targetJid => {
                if (opusResult) {
                  return sendNativeSoundSticker(activeSock, targetJid, { webpBuffer: animated, opusResult });
                }
                return activeSock.sendMessage(targetJid, { sticker: animated, isAnimated: true });
              },
            });
            return;
          }
          if (mediaTarget?.kind === 'image') {
            if (!(await gate('soundSticker'))) return;
            await working('recording');
            // A IA olha a foto e narra algo divertido; o texto digitado vira só o tema da fala.
            await sendNarratedImageSticker(activeSock, jid, rawMsg, {
              mediaTarget, config, sender, hint: parsed.args, caption: stickerCaption, stickerMeta,
            });
            return;
          }
          await sendSafe(activeSock, jid, {
            text: `Encaminhe ou envie um *vídeo* (qualquer duração — eu corto os primeiros 10s sozinho) ou uma *foto* e mande *${config.settings.prefix}fs* (na legenda, respondendo à mídia ou logo depois).\n\n` +
              `Vídeo longo? Escolha o trecho: *${config.settings.prefix}fs 0:20* (começa em 20s) ou *${config.settings.prefix}fs 5-12*.\n` +
              `Com foto, eu olho a imagem e narro uma fala divertida sozinho. Para escolher a fala, use: *${config.settings.prefix}fst seu texto*`,
          }, rawMsg);
          return;
        }

        if (featureName === 'fsa' || featureName === 'fsw') {
          const mode = featureName;
          const prefix = config.settings.prefix;
          const query = mode === 'fsw' ? (parsed.args || '').trim() : '';
          const reaction = mode === 'fsa' ? parseReaction(parsed.args) : null;
          if (reaction) {
            const ok = await taste.react(jid, reaction).catch(() => false);
            await sendSafe(activeSock, jid, { text: ok ? (reaction === 'like' ? '👍 Anotado! Vou puxar mais sons nessa linha aqui.' : '👎 Anotado! Vou evitar esse som e esse estilo aqui.') : 'Ainda não mandei nenhum som nesta conversa para avaliar.' }, rawMsg);
            return;
          }
          if (mode === 'fsa') {
            // Com um menu aberto, "!fsa 3", "!fsa mais", "!fsa buscar x", "!fsa sorteio" e "!fsa ia" operam o menu.
            const command = parseMenuCommand(parsed.args);
            if (command.kind !== 'open' && !(command.kind === 'unknown' && extracted.mediaTarget)) {
              if (await handleSoundMenuCommand(activeSock, jid, rawMsg, { command, config, sender, stickerCaption, stickerMeta, gate, working })) return;
              if (command.kind !== 'unknown') {
                await sendSafe(activeSock, jid, { text: `Não há menu de sons aberto para você aqui (ele dura 10 minutos). Envie ou responda a uma *foto ou vídeo* com *${prefix}fsa* para abrir um novo.` }, rawMsg);
                return;
              }
            }
          }
          // !fsw com LINK de som (Myinstants ou Melhores Memes): usa exatamente aquele som.
          // Link em qualquer posição do texto (e com pontuação no fim, ex.: "...51320/)").
          const linkMatch = mode === 'fsw' ? query.match(/https?:\/\/[^\s]+/i) : null;
          const link = linkMatch ? linkMatch[0].replace(/[),.;!?]+$/, '') : null;
          const linkItem = link ? await memes.resolveSoundLink(link).catch(() => null) : null;
          if (link && !linkItem) {
            await sendSafe(activeSock, jid, { text: `Esse link não é de um som que eu reconheça. Aceito links do *Myinstants* (página do som ou .mp3) e do *Melhores Memes* (página do post). Ou descreva o som: *${prefix}fsw risada de bebê*.` }, rawMsg);
            return;
          }
          if (mode === 'fsw' && query.length < 2) {
            await sendSafe(activeSock, jid, {
              text: `🔎 *${prefix}fsw* = figurinha com um *som de meme parecido com o que você escrever*.\n\nEnvie, encaminhe ou responda a uma *foto ou vídeo* com *${prefix}fsw risada de bebê* (ou "gato assustado", "tiro", "sad violin"…). Também aceita o *link* de um som do Myinstants ou do Melhores Memes: *${prefix}fsw https://www.myinstants.com/pt/instant/…*`,
            }, rawMsg);
            return;
          }
          if (mediaTarget?.kind !== 'image' && mediaTarget?.kind !== 'video') {
            await sendSafe(activeSock, jid, {
              text: mode === 'fsa'
                ? `🎵 *${prefix}fsa* = figurinha com um *som de meme que você escolhe no menu*.\n\nEnvie, encaminhe ou responda a uma *foto ou vídeo* com *${prefix}fsa*: eu mostro a lista de sons (Myinstants + Melhores Memes) e você escolhe com *${prefix}fsa 3*. Com chave de IA, as sugestões para a sua mídia vêm primeiro.`
                : `Envie, encaminhe ou responda a uma *foto ou vídeo* junto com *${prefix}fsw ${query}*.`,
            }, rawMsg);
            return;
          }
          if (mediaTarget.kind === 'video') {
            const declaredSec = Number(mediaTarget.media?.seconds || 0);
            if (declaredSec > 0 && declaredSec > 60 * 10) {
              await sendSafe(activeSock, jid, { text: `Esse vídeo é longo demais (${formatClock(declaredSec)}). Envie um trecho de até alguns minutos; eu uso os primeiros 10s.` }, rawMsg);
              return;
            }
          }
          if (mode === 'fsa') {
            // Abrir o menu não gasta o intervalo da figurinha; a escolha é que gasta.
            await working('composing');
            await openSoundMenu(activeSock, jid, rawMsg, { mediaTarget, config, sender });
            return;
          }
          if (!(await gate('soundSticker'))) return;
          await working('recording');
          await sendMemeSoundSticker(activeSock, jid, rawMsg, { mediaTarget, query: linkItem ? linkItem.title : query, config, sender, stickerCaption, stickerMeta, fixedItem: linkItem });
          return;
        }
        if (featureName === 'fst') {
          const explicitMedia = extracted.mediaTarget;
          if (!parsed.args) {
            if (explicitMedia?.kind === 'image') {
              if (!(await gate('soundSticker'))) return;
              await working('recording');
              await sendNarratedImageSticker(activeSock, jid, rawMsg, {
                mediaTarget: explicitMedia, config, sender, hint: '', caption: '', stickerMeta,
              });
              return;
            }
            await sendSafe(activeSock, jid, {
              text: `Escreva o texto na frente do comando!\nExemplo: *${config.settings.prefix}fst Bom dia galera!*\n\n` +
                `Dica: envie uma foto com *${config.settings.prefix}fst* (sem texto) e eu crio a fala olhando a imagem.`,
            }, rawMsg);
            return;
          }
          if (!(await gate('soundSticker'))) return;
          const fstStartedAt = performance.now();
          await working('recording');
          const generateTts = ttsGenerator || textToSpeechMp3;
          const spokenMp3 = await generateTts(parsed.args, {
            voicePreset: config.settings.voicePreset || 'natural',
            humanize: config.settings.voiceHumanized !== false,
          });
          const opusResult = await encodeOggOpusForSoundSticker(spokenMp3, { ext: 'mp3', maxSeconds: 9.9 });
          if (!opusResult) {
            throw new Error('Não foi possível converter a voz para Ogg Opus. Confira o FFmpeg no PC.');
          }
          const soundMeta = { ...stickerMeta, soundSha256: opusResult.sha256Base64 };
          const writtenText = overlayOn ? parsed.args : '';
          let stickerBuf;
          if (explicitMedia?.kind === 'image') {
            const imgBuffer = await downloadBoundedMedia(activeSock, explicitMedia, 5 * 1024 * 1024);
            stickerBuf = await makeAnimatedCardFromImage(imgBuffer, writtenText, soundMeta, fitOptions);
          } else if (explicitMedia?.kind === 'video') {
            const videoBuffer = await downloadBoundedMedia(activeSock, explicitMedia, 15 * 1024 * 1024);
            stickerBuf = await makeAnimatedSticker(videoBuffer, soundMeta, { maxSeconds: 10, allowSoundLimit: true, ...fitOptions });
          } else if (overlayOn) {
            stickerBuf = await makeAnimatedTextSticker(parsed.args, soundMeta);
          } else {
            // Sem texto escrito: um equalizador animado representa a voz.
            stickerBuf = await makeVoiceCardSticker(soundMeta, { seed: parsed.args });
          }
          await sendNativeSoundSticker(activeSock, jid, { webpBuffer: stickerBuf, opusResult, quoted: rawMsg });
          const fstTiming = await maybeSendStickerTime(activeSock, jid, rawMsg, config, '!fst', fstStartedAt, stickerBuf, `voz ${opusResult.seconds}s`);
          state.messagesHandled += 1;
          emitLog('BOT', `Figurinha com voz humanizada ("${parsed.args.slice(0, 26)}") enviada em ${formatStickerTime(fstTiming.ms)}!`);
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'soundSticker', config);
          await publishToChannels(activeSock, {
            kind: 'sound_sticker',
            config,
            rawMsg,
            jid,
            sendContent: async targetJid =>
              sendNativeSoundSticker(activeSock, targetJid, { webpBuffer: stickerBuf, opusResult }),
          });
          return;
        }

        if (featureName === 'a') {
          if (mediaTarget?.kind !== 'video') {
            await sendSafe(activeSock, jid, {
              text: `Envie ou encaminhe um vídeo MP4 curto (até 10s / 15 MB) com *${config.settings.prefix}a* ou responda a um vídeo da conversa.`,
            }, rawMsg);
            return;
          }
          if (!(await gate('soundSticker'))) return;
          const t0 = performance.now();
          const videoBuffer = await downloadBoundedMedia(activeSock, mediaTarget, 15 * 1024 * 1024);
          const animated = await makeAnimatedSticker(videoBuffer, stickerMeta, { maxSeconds: 10, ...fitOptions });
          await sendSafe(activeSock, jid, { sticker: animated, isAnimated: true, width: 512, height: 512 }, rawMsg);
          const extractedAudio = await extractVideoAudio(videoBuffer, { maxSeconds: 10 }).catch(() => null);
          if (extractedAudio) {
            await sendSafe(activeSock, jid, { audio: extractedAudio, mimetype: 'audio/mpeg', ptt: false }, rawMsg);
          }
          const timing = await maybeSendStickerTime(activeSock, jid, rawMsg, config, '!a', t0, animated, 'animada');
          state.messagesHandled += 1;
          emitLog('BOT', `Figurinha animada 512×512 enviada em ${formatStickerTime(timing.ms)}.`);
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'animated', config);
          await publishToChannels(activeSock, {
            kind: 'sticker',
            config,
            rawMsg,
            jid,
            sendContent: async targetJid => activeSock.sendMessage(targetJid, { sticker: animated, isAnimated: true }),
          });
          return;
        }
      }

      // ───────── Novos comandos (hot-reload via extras.mjs) ─────────
      if (['fcirc', 'fcheia', 'fqc', 'fmeme', 'toimg', 'tempos', 'todos', 'sorteio', 'enquete', 'dado', 'moeda', 'clima', 'cotacao', 'resumo', 'calc', 'traduz', 'senha', 'qrcode', 'lembrete', 'filtro', 'audio', 'level', 'musica', 'revelar', 'linkgrupo', 'youtube', 'admin', 'ppt', 'ship', 'decide', 'frase', 'piada', 'morse', 'cep', 'wiki'].includes(featureName)) {
        const extras = await loadExtras();
        const cachedMedia = recentMediaByJid.get(jid);
        const mediaTarget = extracted.mediaTarget || (cachedMedia && Date.now() - cachedMedia.at < liveIntervals.mediaWindow * 1000 ? cachedMedia : null);
        const pfx = config.settings.prefix || '!';
        const isGroup = /@g\.us$/i.test(jid);
        const quotedCtx = extractMessageContent(rawMsg?.message)?.extendedTextMessage?.contextInfo;
        const quotedMsg = quotedCtx?.quotedMessage;

        if (featureName === 'fcirc' || featureName === 'fcheia' || featureName === 'fmeme') {
          if (mediaTarget?.kind !== 'image') {
            await sendSafe(activeSock, jid, { text: `Envie ou responda a uma foto com *${pfx}${featureName}*${featureName === 'fmeme' ? ' topo | baixo' : ''}.` }, rawMsg);
            return;
          }
          if (featureName === 'fmeme' && !parsed.args.trim()) {
            await sendSafe(activeSock, jid, { text: `Escreva o texto do meme: *${pfx}fmeme texto de cima | texto de baixo*` }, rawMsg);
            return;
          }
          if (!(await gate('sticker'))) return;
          const t0 = performance.now();
          const img = await downloadBoundedMedia(activeSock, mediaTarget, 5 * 1024 * 1024);
          const sticker = featureName === 'fcirc'
            ? await extras.makeCircleSticker(img, stickerMeta)
            : featureName === 'fcheia'
              ? await makeSticker(img, stickerCaption, stickerMeta, { fit: 'cover' })
              : await extras.makeMemeSticker(img, parsed.args, stickerMeta);
          await sendSafe(activeSock, jid, { sticker, isAnimated: false, width: 512, height: 512 }, rawMsg);
          await maybeSendStickerTime(activeSock, jid, rawMsg, config, `${pfx}${featureName}`, t0, sticker);
          state.messagesHandled += 1;
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'sticker', config);
          return;
        }
        if (featureName === 'fqc') {
          const quotedText = quotedMsg?.conversation || quotedMsg?.extendedTextMessage?.text || '';
          const quoteText = parsed.args.trim() || quotedText.trim();
          if (!quoteText) {
            await sendSafe(activeSock, jid, { text: `Responda a uma mensagem ou digite *${pfx}fqc sua frase aqui*.` }, rawMsg);
            return;
          }
          if (!(await gate('sticker'))) return;
          const t0 = performance.now();
          const sticker = await extras.makeQuoteSticker({ text: quoteText, authorName: sender.name || 'Membro', botName: config.settings.name }, stickerMeta);
          await sendSafe(activeSock, jid, { sticker, isAnimated: false, width: 512, height: 512 }, rawMsg);
          await maybeSendStickerTime(activeSock, jid, rawMsg, config, `${pfx}fqc`, t0, sticker);
          state.messagesHandled += 1;
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'sticker', config);
          return;
        }
        if (featureName === 'toimg') {
          if (!quotedMsg?.stickerMessage || quotedMsg.stickerMessage.isAnimated) {
            await sendSafe(activeSock, jid, { text: `Responda a uma *figurinha estática* com *${pfx}toimg* para converter em PNG.` }, rawMsg);
            return;
          }
          const fakeMsg = { key: { remoteJid: jid, id: quotedCtx.stanzaId, participant: quotedCtx.participant }, message: { stickerMessage: quotedMsg.stickerMessage } };
          const buf = await downloadMediaMessage(fakeMsg, 'buffer', {}, { logger: silentLogger, reuploadRequest: activeSock.updateMediaMessage });
          const png = await extras.stickerToPng(buf);
          await sendSafe(activeSock, jid, { image: png, caption: `🖼️ Convertida para PNG (512×512) · ${config.settings.name}` }, rawMsg);
          state.messagesHandled += 1;
          notifyState();
          return;
        }
        if (featureName === 'tempos') {
          await sendSafe(activeSock, jid, { text: extras.formatTimingsReport(stickerTimings, pfx) }, rawMsg);
          state.messagesHandled += 1;
          return;
        }

        if (featureName === 'todos') {
          if (!isGroup) { await sendSafe(activeSock, jid, { text: 'Este comando só funciona em grupos.' }, rawMsg); return; }
          const meta = await activeSock.groupMetadata(jid);
          const admin = Boolean(rawMsg?.key?.fromMe) || (meta.participants || []).some(p => p.id === sender.id && (p.admin === 'admin' || p.admin === 'superadmin'));
          if (!admin) { await sendSafe(activeSock, jid, { text: '🔒 Só administradores do grupo podem usar *' + pfx + 'todos*.' }, rawMsg); return; }
          const mentions = (meta.participants || []).map(p => p.id).filter(Boolean);
          const notice = parsed.args.trim() || 'Atenção, pessoal!';
          await activeSock.sendMessage(jid, { text: `📣 *Aviso para todos (${mentions.length}):*\n\n${notice}`, mentions });
          state.messagesHandled += 1;
          return;
        }
        if (featureName === 'sorteio') {
          if (parsed.args.trim()) {
            const opts = parsed.args.split(/[,|;]/).map(s => s.trim()).filter(Boolean);
            if (opts.length < 2) { await sendSafe(activeSock, jid, { text: `Separe pelo menos 2 opções por vírgula: *${pfx}sorteio pizza, lanche*` }, rawMsg); return; }
            const winner = opts[Math.floor(Math.random() * opts.length)];
            await sendSafe(activeSock, jid, { text: `🎟️ *Sorteio!* Entre ${opts.length} opções, saiu:\n\n🏆 *${winner}*` }, rawMsg);
            return;
          }
          if (!isGroup) { await sendSafe(activeSock, jid, { text: `Use *${pfx}sorteio item 1, item 2*.` }, rawMsg); return; }
          const meta = await activeSock.groupMetadata(jid);
          const list = (meta.participants || []).map(p => p.id).filter(Boolean);
          const pick = list[Math.floor(Math.random() * list.length)];
          const tag = String(pick || '').split('@')[0];
          await activeSock.sendMessage(jid, { text: `🎟️ *Sorteio do grupo!*\n🏆 Parabéns, @${tag}!`, mentions: pick ? [pick] : undefined });
          return;
        }
        if (featureName === 'enquete') {
          const parts = parsed.args.split('|').map(s => s.trim()).filter(Boolean);
          if (parts.length < 3) { await sendSafe(activeSock, jid, { text: `Use *${pfx}enquete Pergunta? | Opção 1 | Opção 2*` }, rawMsg); return; }
          await activeSock.sendMessage(jid, { poll: { name: parts[0].slice(0, 200), values: parts.slice(1, 13), selectableCount: 1 } });
          return;
        }
        if (featureName === 'dado') { await sendSafe(activeSock, jid, { text: extras.rollDice(parsed.args) }, rawMsg); return; }
        if (featureName === 'moeda') { await sendSafe(activeSock, jid, { text: extras.flipCoin() }, rawMsg); return; }
        if (featureName === 'clima') { await sendSafe(activeSock, jid, { text: await extras.fetchWeatherText(parsed.args) }, rawMsg); return; }
        if (featureName === 'cotacao') { await sendSafe(activeSock, jid, { text: await extras.fetchQuotesText() }, rawMsg); return; }
        if (featureName === 'resumo') {
          if (!isGroup) { await sendSafe(activeSock, jid, { text: 'Use este comando dentro de um grupo.' }, rawMsg); return; }
          const meta = await activeSock.groupMetadata(jid);
          const parts = meta.participants || [];
          const admins = parts.filter(p => p.admin === 'admin' || p.admin === 'superadmin').length;
          const top = store.leaderboard({ chatId: jid, limit: 3 });
          const topLines = top.length ? top.map((r, i) => `  ${i + 1}. ${r.name || 'Membro'} — ${r.points} pts`).join('\n') : '  _Ainda sem pontos registrados._';
          await sendSafe(activeSock, jid, { text: `📑 *Resumo — ${meta.subject || 'Grupo'}*\n• Membros: *${parts.length}* (${admins} admins)\n• Bot: *${config.settings.name} v${config.version || '3.1.0'}*\n• Top 3 do ranking:\n${topLines}` }, rawMsg);
          return;
        }
        // ── v3.1.0: utilidades + multimídia nova ──
        if (featureName === 'calc') {
          await sendSafe(activeSock, jid, { text: extras.safeCalc(parsed.args) }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        if (featureName === 'traduz') {
          if (!(await gate('search'))) return;
          await sendSafe(activeSock, jid, { text: await extras.translateText(parsed.args) }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        if (featureName === 'senha') {
          await sendSafe(activeSock, jid, { text: extras.generatePassword(parsed.args) }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        if (featureName === 'qrcode') {
          if (!parsed.args.trim()) {
            await sendSafe(activeSock, jid, { text: `Use *${pfx}qrcode seu texto ou link* — ex.: *${pfx}qrcode ${pfx}menu*` }, rawMsg);
            return;
          }
          const png = await extras.makeQrPng(parsed.args);
          await sendSafe(activeSock, jid, { image: png, caption: `🔳 QR Code · ${config.settings.name}` }, rawMsg);
          state.messagesHandled += 1;
          notifyState();
          return;
        }
        if (featureName === 'lembrete') {
          const parsed_rem = extras.parseReminder(parsed.args);
          if (parsed_rem.action === 'help') {
            await sendSafe(activeSock, jid, { text: extras.reminderHelp(pfx) }, rawMsg);
            return;
          }
          if (parsed_rem.action === 'list') {
            const pending = await listReminders();
            const mine = pending.filter(r => r.jid === jid);
            if (!mine.length) {
              await sendSafe(activeSock, jid, { text: `⏰ Nenhum lembrete pendente aqui. Use *${pfx}lembrete 10m tomar água*.` }, rawMsg);
              return;
            }
            const lines = mine.slice(0, 10).map((r, i) => {
              const mins = Math.max(1, Math.round((r.fireAt - Date.now()) / 60000));
              return `${i + 1}. _em ~${mins} min_ — ${r.text.slice(0, 60)} (${r.senderName || 'membro'})`;
            });
            await sendSafe(activeSock, jid, { text: `⏰ *Lembretes pendentes:*\n${lines.join('\n')}\n_Cancele com *${pfx}lembrete cancela N*._` }, rawMsg);
            return;
          }
          if (parsed_rem.action === 'cancel') {
            const pending = (await listReminders()).filter(r => r.jid === jid);
            const target = pending[parsed_rem.index - 1];
            if (!target) {
              await sendSafe(activeSock, jid, { text: `Não achei o lembrete ${parsed_rem.index}. Veja com *${pfx}lembrete lista*.` }, rawMsg);
              return;
            }
            target.status = 'cancelled';
            if (target.timer) clearTimeout(target.timer);
            reminders.delete(target.id);
            await persistReminders();
            await sendSafe(activeSock, jid, { text: `🗑️ Lembrete *${parsed_rem.index}* cancelado.` }, rawMsg);
            return;
          }
          reminderSeq += 1;
          const rem = {
            id: `r${Date.now()}-${reminderSeq}`,
            jid, senderId: sender.id, senderName: sender.name || 'membro',
            text: parsed_rem.text, fireAt: Date.now() + parsed_rem.delayMs,
            status: 'pending', createdAt: new Date().toISOString(), timer: null,
          };
          reminders.set(rem.id, rem);
          scheduleReminder(rem);
          await persistReminders();
          await sendSafe(activeSock, jid, { text: `⏰ Lembrete agendado!\n_"${parsed_rem.text}"_ — aviso em *${parsed_rem.label}* com menção.` }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        if (featureName === 'filtro') {
          const filterId = parsed.args.trim().split(/\s+/)[0].toLowerCase();
          if (!filterId) {
            await sendSafe(activeSock, jid, { text: extras.filterHelp(pfx) }, rawMsg);
            return;
          }
          if (mediaTarget?.kind !== 'image') {
            await sendSafe(activeSock, jid, { text: `Envie ou responda a uma foto com *${pfx}filtro ${filterId || 'sepia'}*.` }, rawMsg);
            return;
          }
          if (!(await gate('sticker'))) return;
          const t0 = performance.now();
          const img = await downloadBoundedMedia(activeSock, mediaTarget, 5 * 1024 * 1024);
          const sticker = await extras.makeFilteredSticker(img, filterId, stickerMeta);
          await sendSafe(activeSock, jid, { sticker, isAnimated: false, width: 512, height: 512 }, rawMsg);
          await maybeSendStickerTime(activeSock, jid, rawMsg, config, `${pfx}filtro`, t0, sticker, filterId);
          state.messagesHandled += 1;
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'sticker', config);
          return;
        }
        if (featureName === 'audio') {
          if (!parsed.args.trim()) {
            await sendSafe(activeSock, jid, { text: `Use *${pfx}audio Bom dia, grupo!* para receber a voz humanizada.` }, rawMsg);
            return;
          }
          if (!(await gate('soundSticker'))) return;
          await working('recording');
          const generateTts = ttsGenerator || textToSpeechMp3;
          const mp3 = await generateTts(parsed.args.slice(0, 300), {
            voicePreset: config.settings.voicePreset || 'natural',
            humanize: config.settings.voiceHumanized !== false,
          });
          await sendSafe(activeSock, jid, { audio: mp3, mimetype: 'audio/mpeg', ptt: true }, rawMsg);
          state.messagesHandled += 1;
          emitLog('BOT', `Áudio TTS enviado ("${parsed.args.slice(0, 30)}").`);
          notifyState();
          return;
        }
        if (featureName === 'level') {
          const prof = store.profile(sender.id);
          if (!prof) {
            await sendSafe(activeSock, jid, { text: `📶 Você ainda não tem XP. Crie uma figurinha com *${pfx}f* ou vença um jogo para começar!` }, rawMsg);
            return;
          }
          const prevMin = (LEVELS[prof.level - 1]?.min) ?? 0;
          const span = prof.nextAt ? Math.max(1, prof.nextAt - prevMin) : 1;
          const progress = prof.nextAt ? Math.min(1, Math.max(0, (prof.points - prevMin) / span)) : 1;
          await sendSafe(activeSock, jid, {
            text: extras.formatLevelText({
              name: sender.name || prof.name || 'Você',
              points: prof.points, level: prof.level, levelName: prof.title,
              progress, nextIn: prof.missing || 0, rankPos: prof.position || null,
            }),
          }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        // ── v3.1.1: música (áudio-only), revelar view-once, link do grupo ──
        if (featureName === 'musica') {
          const quotedText = quotedMsg?.conversation || quotedMsg?.extendedTextMessage?.text || quotedMsg?.imageMessage?.caption || quotedMsg?.videoMessage?.caption || '';
          const rawInput = (parsed.args || '').trim() || quotedText.trim();
          const linkInInput = extractUrl(rawInput);
          const input = linkInInput || rawInput;
          if (!input) {
            await sendSafe(activeSock, jid, { text: `Use *${pfx}musica <link ou nome>* (ou responda a um link) para baixar só o áudio.\nEx.: *${pfx}musica https://x.com/usuario/status/...* ou *${pfx}musica MC Kevinho*` }, rawMsg);
            return;
          }
          if (!(await gate('download'))) return;
          await sendSafe(activeSock, jid, { text: `🎵 Baixando áudio... *${input.slice(0, 60)}*` }, rawMsg);
          const t0 = performance.now();
          const audio = await downloadAudio(input, { prefix: pfx, cookiesFile: config.settings.cookiesFile || process.env.YT_DLP_COOKIES });
          const ms = Math.max(1, Math.round(performance.now() - t0));
          const caption = `🎵 *${audio.title || 'Áudio'}*${audio.artist ? `\n👤 ${audio.artist}` : ''}\n_${audio.platform} · ${Math.max(1, Math.round(audio.size / 1024))} KB · ${(ms / 1000).toFixed(1).replace('.', ',')}s_`;
          const safeName = `${(audio.title || 'audio').replace(/[^\w\s.-]/g, '').slice(0, 60).trim() || 'audio'}.${audio.ext || 'mp3'}`;
          await sendSafe(activeSock, jid, { audio: audio.buffer, mimetype: audio.mimetype || 'audio/mpeg', ptt: false, fileName: safeName }, rawMsg);
          await sendSafe(activeSock, jid, { text: caption }, rawMsg);
          state.messagesHandled += 1;
          emitLog('BOT', `Áudio ${audio.platform} enviado (${Math.round(audio.size / 1024)} KB, ${ms} ms).`);
          notifyState();
          await rewardMedia(activeSock, jid, rawMsg, sender, 'download', config);
          return;
        }
        if (featureName === 'revelar') {
          const quoted = rawMsg?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
          const inner = quoted?.viewOnceMessageV2?.message || quoted?.viewOnceMessageV2Extension?.message || quoted?.viewOnceMessage?.message || quoted;
          const mediaNode = inner?.imageMessage || inner?.videoMessage || inner?.audioMessage;
          const kind = inner?.imageMessage ? 'image' : inner?.videoMessage ? 'video' : inner?.audioMessage ? 'audio' : null;
          if (!quoted || !kind || !mediaNode) {
            await sendSafe(activeSock, jid, { text: `Responda a uma mídia de *visualização única* com *${pfx}revelar*.` }, rawMsg);
            return;
          }
          const fake = { key: { remoteJid: jid, id: rawMsg?.message?.extendedTextMessage?.contextInfo?.stanzaId || 'x', participant: rawMsg?.message?.extendedTextMessage?.contextInfo?.participant }, message: inner };
          const buf = await downloadMediaMessage(fake, 'buffer', {}, { logger: silentLogger, reuploadRequest: activeSock.updateMediaMessage });
          const cap = (mediaNode.caption ? String(mediaNode.caption).slice(0, 300) + '\n' : '') + '👁️ _Visualização única revelada pelo Bmax_';
          if (kind === 'image') await sendSafe(activeSock, jid, { image: buf, caption: cap }, rawMsg);
          else if (kind === 'video') await sendSafe(activeSock, jid, { video: buf, caption: cap, mimetype: mediaNode.mimetype || 'video/mp4' }, rawMsg);
          else await sendSafe(activeSock, jid, { audio: buf, mimetype: mediaNode.mimetype || 'audio/ogg; codecs=opus', ptt: false }, rawMsg);
          state.messagesHandled += 1;
          emitLog('BOT', 'Mídia de visualização única revelada.');
          notifyState();
          return;
        }
        // ── v3.3.0: conexão fácil do YouTube (só o Administrador) ──
        if (featureName === 'youtube') {
          const say = async text => { await sendSafe(activeSock, jid, { text }, rawMsg); state.messagesHandled += 1; notifyState(); };
          if (!sender.fromMe) { await say('🔒 Só o *Administrador* do bot pode conectar o YouTube.\nSe um vídeo não baixou, é só avisar ele.'); return; }
          if (!youtubeLogin) { await say('A conexão do YouTube não está disponível agora.'); return; }
          if (isGroup) { await say(`🔒 Por segurança, use *${pfx}youtube* no privado (na conversa com você mesmo), não em grupo.`); return; }
          const cookiesDir = dataDir || join(process.cwd(), 'dados');
          const content = extractMessageContent(rawMsg?.message);
          const docNode = content?.documentMessage || (quotedMsg ? extractMessageContent(quotedMsg)?.documentMessage : null);
          const testAndReport = async () => {
            await say('🔎 Testando o YouTube com a conta conectada…');
            const test = await testYoutubeAccess({ cookiesFile: join(dataDir || join(process.cwd(), 'dados'), 'cookies.txt') });
            await say(`${test.ok ? '🎉' : '⚠️'} ${test.message}`);
          };
          if (docNode) {
            const size = Number(docNode.fileLength?.toString?.() ?? docNode.fileLength ?? 0);
            if (size > 3 * 1024 * 1024) { await say('⚠️ Esse arquivo é grande demais para ser um cookies.txt (máx. 3 MB).'); return; }
            const target = content?.documentMessage
              ? rawMsg
              : { key: { remoteJid: jid, id: quotedCtx?.stanzaId || 'x', participant: quotedCtx?.participant }, message: quotedMsg };
            const buf = await downloadMediaMessage(target, 'buffer', {}, { logger: silentLogger, reuploadRequest: activeSock.updateMediaMessage });
            let info;
            try { info = await importCookiesText(cookiesDir, buf.toString('utf8')); }
            catch (error) { await say(`⚠️ ${scrubPrivate(error.message)}`); return; }
            emitLog('OK', `Cookies recebidos pelo WhatsApp (${info.count} linhas).`);
            if (!info.youtube) {
              await say(`⚠️ Salvei ${info.count} cookies, mas não achei o login do YouTube neles.\nEntre na conta no navegador, exporte de novo com o site do YouTube aberto e reenvie.`);
              return;
            }
            await say('✅ *Cookies do YouTube salvos!*');
            await testAndReport();
            return;
          }
          const sub = String(String(parsed.args || '').trim().toLowerCase().split(/\s+/)[0] || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const startConnect = async () => {
            if (!canOpenBrowser()) { await say(extras.youtubeHelpText(pfx, { browser: false })); return; }
            let started;
            try { started = await youtubeLogin.start('youtube'); }
            catch (error) { await say(`⚠️ ${scrubPrivate(error.message)}`); return; }
            if (started?.method === 'firefox') {
              await say(
                '🦊 *Abri o Firefox no PC do bot (sem bloqueio do Google).*\n\n' +
                '1️⃣ Entre na sua conta Google.\n' +
                '2️⃣ Eu detecto sozinho, fecho a janela e aviso aqui quando conectar.\n\n' +
                `_Se preferir concluir manualmente: *${pfx}youtube concluir* · cancelar: *${pfx}youtube cancelar*_`,
              );
            } else {
              await say(
                `🌐 *Abri o ${started?.browser || 'navegador'} em modo normal (sem aviso do Google).*\n\n` +
                '1️⃣ Entre na sua conta Google.\n' +
                `2️⃣ Feche a janela do navegador e envie *${pfx}youtube concluir*.\n\n` +
                `_Para cancelar: *${pfx}youtube cancelar*_`,
              );
            }
            void watchYoutubeLogin(activeSock, jid, pfx);
          };
          const cookiesInfo = await readCookiesStatus(cookiesDir);
          if (['concluir', 'pronto', 'finalizar', 'ok', 'done'].includes(sub)) {
            const st = await youtubeLogin.finish();
            if (st.phase === 'connected') {
              await say('✅ *YouTube conectado!*');
              await testAndReport();
            } else {
              await say(`⚠️ ${scrubPrivate(st.message || 'Não consegui concluir ainda.')}`);
            }
            return;
          }
          if (['conectar', 'entrar', 'login', 'reconectar', 'on'].includes(sub) || (!sub && !cookiesInfo.youtube)) { await startConnect(); return; }
          if (['ajuda', 'help', '?'].includes(sub)) { await say(extras.youtubeHelpText(pfx, { browser: canOpenBrowser() })); return; }
          if (['cancelar', 'cancela'].includes(sub)) { youtubeLogin.cancel(); await say('🛑 Login cancelado.'); return; }
          if (['sair', 'desconectar', 'remover', 'off'].includes(sub)) {
            await youtubeLogin.disconnect('youtube');
            emitLog('WARN', 'Conta do YouTube desconectada pelo WhatsApp.');
            await say('👋 YouTube desconectado. Para entrar de novo: *' + pfx + 'youtube conectar*');
            return;
          }
          if (['testar', 'teste', 'test'].includes(sub)) {
            if (!cookiesInfo.youtube) { await say(`❌ O YouTube ainda não está conectado. Envie *${pfx}youtube conectar*.`); return; }
            await testAndReport();
            return;
          }
          // status (padrão quando já conectado)
          await say(
            `▶️ *YouTube:* ${cookiesInfo.youtube ? '✅ conectado' : '❌ não conectado'}\n` +
            `🐦 *X (Twitter):* ${cookiesInfo.twitter ? '✅ conectado' : '❌ não conectado'}\n\n` +
            `• *${pfx}youtube testar* — confere se está funcionando\n` +
            `• *${pfx}youtube conectar* — entrar de novo (se expirou)\n` +
            `• *${pfx}youtube sair* — desconectar`,
          );
          return;
        }
        if (featureName === 'admin') {
          await sendSafe(activeSock, jid, { text: extras.adminContactText({ phone: state.phone, botName: config.settings.name, author: config.settings.author, prefix: pfx }) }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        if (['ppt', 'decide', 'frase', 'piada', 'morse'].includes(featureName)) {
          const out = extras.runTextCommand(featureName, parsed.args, { prefix: pfx });
          if (out) { await sendSafe(activeSock, jid, { text: out.text }, rawMsg); state.messagesHandled += 1; }
          return;
        }
        if (featureName === 'cep') {
          await sendSafe(activeSock, jid, { text: await extras.fetchCepText(parsed.args, pfx) }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        if (featureName === 'wiki') {
          if (!(await gate('search'))) return;
          await working('composing');
          await sendSafe(activeSock, jid, { text: await extras.fetchWikiText(parsed.args, pfx) }, rawMsg);
          state.messagesHandled += 1;
          return;
        }
        if (featureName === 'ship') {
          const tagged = (quotedCtx?.mentionedJid || []).map(normalizeUserId).filter(Boolean);
          const a0 = sender.id;
          let a = a0;
          let b = null;
          if (tagged.length >= 2) [a, b] = tagged;
          else if (tagged.length === 1) b = tagged[0];
          else if (quotedCtx?.participant) b = normalizeUserId(quotedCtx.participant);
          else if (isGroup) {
            const meta = await activeSock.groupMetadata(jid).catch(() => null);
            const pool = (meta?.participants || []).map(p => normalizeUserId(p.id)).filter(id => id && id !== a0);
            if (pool.length) b = pool[Math.floor(Math.random() * pool.length)];
          }
          if (!b || b === a) { await sendSafe(activeSock, jid, { text: `💘 Marque alguém: *${pfx}ship @pessoa* (ou duas pessoas) para ver a compatibilidade.` }, rawMsg); return; }
          const tag = id => '@' + id.split('@')[0];
          await sendSafe(activeSock, jid, { text: extras.shipText(a, tag(a), b, tag(b)), mentions: [a, b] }, rawMsg);
          state.messagesHandled += 1;
          return;
        }

        if (featureName === 'linkgrupo') {
          if (!isGroup) { await sendSafe(activeSock, jid, { text: 'Use este comando dentro de um grupo.' }, rawMsg); return; }
          try {
            const code = await activeSock.groupInviteCode(jid);
            const link = `https://chat.whatsapp.com/${code}`;
            await sendSafe(activeSock, jid, { text: `🔗 *Link do grupo:*\n${link}` }, rawMsg);
          } catch {
            await sendSafe(activeSock, jid, { text: 'Não consegui pegar o link. Eu preciso ser *admin* do grupo para gerar o convite.' }, rawMsg);
          }
          state.messagesHandled += 1;
          return;
        }
      }

      let textReply = reply(config, parsed.text);
      if (parsed.name === 'ping' && textReply) {
        const latency = rawTs > 0 ? Math.max(0, Math.round(Date.now() - rawTs * 1000)) : null;
        const rows = stickerTimings.summary();
        const fmt = ms => ms >= 1000 ? (ms / 1000).toFixed(1).replace('.', ',') + ' s' : ms + ' ms';
        const lines = rows.length ? rows.map(row => `• *${row.kind}*: ${fmt(row.avg)} em média (${row.count}x) · última ${fmt(row.last)}`).join('\n') : '• _Nenhuma figurinha gerada nesta sessão ainda._';
        textReply += `\n\n⏱️ *Tempo das figurinhas (geração):*\n${lines}` + (latency !== null ? `\n_${latency} ms entre sua mensagem chegar e eu responder._` : '');
      }
      if (textReply) {
        await sendSafe(activeSock, jid, { text: textReply }, rawMsg);
        state.messagesHandled += 1;
        emitLog('BOT', `Resposta enviada para ${config.settings.prefix}${parsed.name}.`);
        notifyState();
      }
    } catch (error) {
      let friendly;
      if (['b', 'musica', 'yt', 'ig', 'ttk', 'x', 'fb', 'youtube'].includes(featureName) && !error?.userFacing) {
        // Download que falhou: quem pediu só vê "fale com o Administrador". O motivo vai para o log e para o privado do Administrador.
        friendly = DOWNLOAD_FAIL_PUBLIC;
        const detail = scrubPrivate(error?.message || 'erro desconhecido').replace(/\s+/g, ' ').slice(0, 260);
        emitLog('WARN', `Falha no download (${classifyDownloadFailure(error?.message).kind}): ${detail}`);
        void notifyAdminDownloadFailure(activeSock, { jid, isGroup: /@g\.us$/i.test(jid), command: featureName, error, sender });
      } else {
        friendly = scrubPrivate(error?.message || 'Não consegui concluir esse comando agora.').slice(0, 800);
        emitLog('WARN', friendly);
      }
      notifyState();
      await sendSafe(activeSock, jid, { text: friendly }, rawMsg).catch(() => {});
    }
  }
  function validatePairingPhone(phoneInput) {
    const digits = String(phoneInput || '').replace(/\D/g, '');
    if (!/^\d{10,15}$/.test(digits)) {
      throw new Error('Informe o número com DDI + DDD + telefone (ex.: 5511999999999).');
    }
    return digits;
  }

  async function issuePairingCode(phone, activeSock, automatic = false) {
    if (sock !== activeSock || state.status === 'connected') return snapshot();
    if (!activeSock?.requestPairingCode) {
      throw new Error('Código de pareamento indisponível nesta conexão. Use o QR Code.');
    }
    if (state.pairingCode && state.pairingPhone === phone) return snapshot();
    if (pairingPromise) return pairingPromise;
    if (automatic && pairRequestedForSocket) return snapshot();

    pairRequestedForSocket = true;
    state.pairingPhone = phone;
    state.pairingError = null;
    notifyState();
    pairingPromise = (async () => {
      try {
        const raw = await activeSock.requestPairingCode(phone);
        if (sock !== activeSock || state.status === 'connected') return snapshot();
        const code = String(raw || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
        if (code.length !== 8) throw new Error('O WhatsApp não retornou um código válido. Tente novamente ou escaneie o QR.');
        state.pairingCode = `${code.slice(0, 4)}-${code.slice(4)}`;
        state.pairingError = null;
        emitLog('INFO', 'Código de pareamento gerado para o número configurado. Digite-o no celular.');
        notifyState();
        return snapshot();
      } catch (error) {
        if (sock === activeSock) {
          state.pairingCode = null;
          state.pairingError = String(error?.message || 'O código não pôde ser gerado.').slice(0, 180);
          emitLog('WARN', 'Código indisponível. O QR Code continua disponível.');
          notifyState();
        }
        if (!automatic) throw error;
        return snapshot();
      } finally {
        pairingPromise = null;
      }
    })();
    return pairingPromise;
  }

  async function startSocket() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    pairRequestedForSocket = false;
    pairingPromise = null;
    await mkdir(authDir, { recursive: true, mode: 0o700 });
    if (!desiredPhone) {
      const current = await Promise.resolve(getConfig()).catch(() => null);
      const savedPhone = String(current?.settings?.pairingPhone || '').replace(/\D/g, '');
      if (/^\d{10,15}$/.test(savedPhone)) desiredPhone = savedPhone;
    }
    state.pairingPhone = desiredPhone || null;
    state.pairingCode = null;
    state.pairingError = null;
    state.status = 'connecting';
    state.lastError = null;
    notifyState();

    const { state: authState, saveCreds } = await useMultiFileAuthState(authDir);
    const versionInfo = socketFactory
      ? { version: [2, 3000, 0] }
      : await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

    const activeSock = socketFactory
      ? await socketFactory({ auth: authState, saveCreds })
      : makeWASocket({
          auth: authState,
          version: versionInfo.version,
          logger: silentLogger,
          browser: Browsers.windows('Desktop'),
          syncFullHistory: false,
          markOnlineOnConnect: false,
          generateHighQualityLinkPreview: false,
        });

    sock = activeSock;
    activeSock.ev.on('creds.update', saveCreds);
    activeSock.ev.on('group-participants.update', event => { void handleParticipants(activeSock, event).catch(() => {}); });

    activeSock.ev.on('connection.update', async update => {
      if (sock !== activeSock) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        const dataUrl = await QRCode.toDataURL(qr, {
          width: 320,
          margin: 2,
          color: { dark: '#101511', light: '#f4faef' },
        });
        reconnectAttempts = 0;
        state.status = 'qr';
        state.qr = qr;
        state.qrDataUrl = dataUrl;
        state.qrUpdatedAt = new Date().toISOString();
        state.lastError = null;
        emitLog('INFO', 'QR Code gerado. Escaneie no WhatsApp → Aparelhos conectados.');
        if (onQr) {
          try { onQr(qr, dataUrl); } catch {}
        }
        notifyState();
        if (desiredPhone && !pairRequestedForSocket) {
          void issuePairingCode(desiredPhone, activeSock, true);
        }
      }

      if (connection === 'open') {
        reconnectAttempts = 0;
        state.status = 'connected';
        state.qr = null;
        state.qrDataUrl = null;
        state.pairingCode = null;
        state.pairingError = null;
        state.phone = formatPhoneFromJid(activeSock.user?.id);
        state.userName = activeSock.user?.name || null;
        state.connectedAt = new Date().toISOString();
        state.lastError = null;
        emitLog('OK', `WhatsApp conectado${state.phone ? ' (' + state.phone + ')' : ''}!`);
        notifyState();
        // Aviso de atualização (se o núcleo acabou de ser atualizado) — depois que a conexão abre.
        setTimeout(() => { void announceUpdateIfPending(activeSock).catch(() => {}); }, 2500);
        // v3.1: restaura lembretes pendentes ao conectar
        setTimeout(() => { void restoreReminders().catch(() => {}); }, 3000);
      }

      if (connection === 'close') {
        const statusCode = Number(lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.statusCode || 0);
        const loggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;
        sock = null;
        state.qr = null;
        state.qrDataUrl = null;
        state.pairingCode = null;
        state.pairingError = null;
        pairRequestedForSocket = false;

        if (manualStop) {
          state.status = 'disconnected';
          emitLog('INFO', 'Sessão WhatsApp desconectada.');
          notifyState();
          return;
        }

        if (loggedOut) {
          await rm(authDir, { recursive: true, force: true }).catch(() => {});
          state.status = 'disconnected';
          state.phone = null;
          state.userName = null;
          state.connectedAt = null;
          state.lastError = 'O aparelho foi desconectado no celular. Clique em Gerar QR Code para conectar novamente.';
          emitLog('WARN', 'Sessão encerrada pelo celular. Gere um novo QR Code quando quiser reconectar.');
          notifyState();
          return;
        }

        state.status = 'connecting';
        emitLog('INFO', 'Conexão oscilou; reconectando automaticamente ao WhatsApp Web...');
        notifyState();
        reconnectAttempts += 1;
        // Espera progressiva (2,5s → 5s → 10s … até 60s) em vez de martelar o WhatsApp a cada 2,5s.
        const backoff = Math.min(60_000, 2500 * 2 ** Math.min(6, reconnectAttempts - 1)) + Math.floor(Math.random() * 800);
        reconnectTimer = setTimeout(() => {
          if (!manualStop) void connect().catch(() => {});
        }, backoff);
        if (reconnectTimer.unref) reconnectTimer.unref();
      }
    });

    activeSock.ev.on('messages.upsert', async upsert => {
      if (sock !== activeSock) return;
      if (upsert.type && upsert.type !== 'notify') return;
      await Promise.all((upsert.messages || []).map(message =>
        enqueueMessage(message?.key?.remoteJid || 'desconhecido', () => processIncomingMessage(activeSock, message))));
    });

    return snapshot();
  }

  async function connect(phoneInput) {
    if (phoneInput !== undefined && String(phoneInput).trim()) {
      const nextPhone = validatePairingPhone(phoneInput);
      if (desiredPhone !== nextPhone) {
        state.pairingCode = null;
        pairRequestedForSocket = false;
      }
      desiredPhone = nextPhone;
      state.pairingPhone = desiredPhone;
      state.pairingError = null;
      notifyState();
    }
    manualStop = false;
    if (sock && (state.status === 'connected' || state.status === 'qr' || state.status === 'connecting')) {
      if (desiredPhone && state.status === 'qr' && !state.pairingCode) {
        return issuePairingCode(desiredPhone, sock, false);
      }
      return snapshot();
    }
    if (!connectPromise) {
      connectPromise = startSocket().finally(() => { connectPromise = null; });
    }
    return connectPromise;
  }

  async function requestPairing(phoneInput) {
    const digits = validatePairingPhone(phoneInput);
    if (desiredPhone !== digits) {
      state.pairingCode = null;
      pairRequestedForSocket = false;
    }
    desiredPhone = digits;
    state.pairingPhone = digits;
    if (!sock) await connect();
    for (let attempt = 0; attempt < 25 && state.status === 'connecting'; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 180));
    }
    if (state.status === 'connected') {
      throw new Error('O WhatsApp já está conectado.');
    }
    if (!sock || state.status !== 'qr') throw new Error('Aguarde o QR Code aparecer e tente gerar o código novamente.');
    if (state.pairingCode && state.pairingPhone === digits) {
      state.pairingCode = null; // botão manual permite renovar um código expirado
      pairRequestedForSocket = false;
    }
    return issuePairingCode(digits, sock, false);
  }

  async function getGroups() {
    if (!sock || state.status !== 'connected' || typeof sock.groupFetchAllParticipating !== 'function') return [];
    const all = await sock.groupFetchAllParticipating();
    return Object.entries(all || {})
      .filter(([jid]) => /@g\.us$/i.test(jid))
      .map(([id, meta]) => ({ id, subject: String(meta?.subject || id).slice(0, 100) }))
      .sort((a, b) => a.subject.localeCompare(b.subject, 'pt-BR'))
      .slice(0, 500);
  }

  async function disconnect() {
    manualStop = true;
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    const active = sock;
    sock = null;
    if (active) {
      try { active.end(undefined); } catch {}
    }
    state.status = 'disconnected';
    state.qr = null;
    state.qrDataUrl = null;
    state.pairingCode = null;
    state.pairingError = null;
    pairRequestedForSocket = false;
    emitLog('INFO', 'Conexão pausada (sessão mantida no PC).');
    notifyState();
    return snapshot();
  }

  async function resetSession(phoneInput) {
    if (phoneInput !== undefined && String(phoneInput).trim()) {
      desiredPhone = validatePairingPhone(phoneInput);
      state.pairingPhone = desiredPhone;
    }
    manualStop = true;
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    const active = sock;
    sock = null;
    if (active) {
      try { await active.logout().catch(() => {}); } catch {}
      try { active.end(undefined); } catch {}
    }
    await rm(authDir, { recursive: true, force: true }).catch(() => {});
    state.status = 'disconnected';
    state.qr = null;
    state.qrDataUrl = null;
    state.pairingCode = null;
    state.pairingError = null;
    pairRequestedForSocket = false;
    state.phone = null;
    state.userName = null;
    state.connectedAt = null;
    state.lastError = null;
    emitLog('INFO', 'Sessão antiga apagada. Gerando novo QR Code...');
    notifyState();
    return connect();
  }

  return {
    connect,
    requestPairing,
    getGroups,
    disconnect,
    resetSession,
    getState: snapshot,
    getStore: () => store,
    getMemes: () => memes,
    getAiMemory: () => aiMemory,
    getTaste: () => taste,
    reloadExtras,
    announceUpdateNow: () => announceUpdateIfPending(sock, { force: true }),
    getReminders: listReminders,
  };
}
