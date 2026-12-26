/**
 * Bmax 2.0 — padrões dos recursos novos e migração do config.json.
 *
 * Quando uma atualização chega pelo painel, o núcleo reinicia e esta migração
 * acrescenta comandos, módulos e ajustes novos SEM apagar nada que o dono já
 * personalizou. Itens internos que o dono excluiu de propósito não voltam.
 */

export const BUILTIN_MODULES = [
  {
    id: 'games',
    name: 'Jogos e ranking',
    enabled: true,
    description: '!jogos, !quiz, !forca, !conta, !numero, !anagrama e o !rank com pontos.',
  },
];

export const BUILTIN_COMMANDS = [
  { id: 'fsa', name: 'fsa', module: 'multimedia', enabled: true, description: 'Menu de sons de meme para você escolher e colocar na foto ou vídeo.', response: 'Envie, encaminhe ou responda a uma foto ou vídeo com {{prefixo}}fsa: eu mostro o menu de sons (Myinstants + Melhores Memes) e você escolhe com {{prefixo}}fsa 3. {{prefixo}}fsa buscar gato filtra; {{prefixo}}fsa sorteio deixa comigo.' },
  { id: 'fsw', name: 'fsw', module: 'multimedia', enabled: true, description: 'Figurinha com som de meme parecido com o que você escrever (foto ou vídeo).', response: 'Envie uma foto ou vídeo com {{prefixo}}fsw risada de bebê (ou outro som) e eu acho o som mais parecido no Myinstants e no Melhores Memes.' },
  { id: 'bemvindo', name: 'bemvindo', module: 'core', enabled: true, description: 'Sauda quem entra no grupo (automático).', response: 'As boas-vindas estão ligadas: quando alguém entra no grupo, eu mando uma saudação. Pause este comando em Módulos para desligar.' },
  { id: 'avisodeatualizacao', name: 'avisodeatualizacao', module: 'core', enabled: true, description: 'Avisa os grupos quando o bot é atualizado (automático).', response: 'O aviso de atualização está ligado: depois de cada atualização importada pelo painel, eu aviso os grupos o que mudou. Pause este comando para desligar.' },
  { id: 'rank', name: 'rank', module: 'games', enabled: true, description: 'Mostra o ranking de pontos (figurinhas, vídeos e jogos).', response: 'Envie {{prefixo}}rank no WhatsApp para ver o ranking. {{prefixo}}rank geral mostra todos os grupos.' },
  { id: 'pontos', name: 'pontos', module: 'games', enabled: true, description: 'Mostra seus pontos, nível e limites de uso de hoje.', response: 'Envie {{prefixo}}pontos no WhatsApp para ver sua pontuação, nível e uso diário da IA.' },
  { id: 'jogos', name: 'jogos', module: 'games', enabled: true, description: 'Lista os jogos e as dificuldades disponíveis.', response: 'Jogos de {{bot}}: {{prefixo}}quiz, {{prefixo}}forca, {{prefixo}}conta, {{prefixo}}numero e {{prefixo}}anagrama. Acrescente facil, medio ou dificil.' },
  { id: 'quiz', name: 'quiz', module: 'games', enabled: true, description: 'Pergunta de múltipla escolha (facil, medio ou dificil).', response: 'Use {{prefixo}}quiz facil, {{prefixo}}quiz medio ou {{prefixo}}quiz dificil no WhatsApp.' },
  { id: 'forca', name: 'forca', module: 'games', enabled: true, description: 'Jogo da forca com dica (facil, medio ou dificil).', response: 'Use {{prefixo}}forca facil, {{prefixo}}forca medio ou {{prefixo}}forca dificil no WhatsApp.' },
  { id: 'conta', name: 'conta', module: 'games', enabled: true, description: 'Conta de cabeça contra o relógio (facil, medio ou dificil).', response: 'Use {{prefixo}}conta facil, {{prefixo}}conta medio ou {{prefixo}}conta dificil no WhatsApp.' },
  { id: 'numero', name: 'numero', module: 'games', enabled: true, description: 'Adivinhe o número secreto com poucas tentativas.', response: 'Use {{prefixo}}numero facil, {{prefixo}}numero medio ou {{prefixo}}numero dificil no WhatsApp.' },
  { id: 'anagrama', name: 'anagrama', module: 'games', enabled: true, description: 'Descubra a palavra com as letras embaralhadas.', response: 'Use {{prefixo}}anagrama facil, {{prefixo}}anagrama medio ou {{prefixo}}anagrama dificil no WhatsApp.' },
  { id: 'parar', name: 'parar', module: 'games', enabled: true, description: 'Encerra o jogo em andamento na conversa.', response: 'Envie {{prefixo}}parar no WhatsApp para encerrar o jogo em andamento.' },
  { id: 'r', name: 'r', module: 'games', enabled: true, description: 'Responde ao jogo em andamento (letra, número ou palavra).', response: 'Use {{prefixo}}r seguido da resposta do jogo. Ex.: {{prefixo}}r b' },
  // Novos comandos v3.0.0
  { id: 'fcirc', name: 'fcirc', module: 'multimedia', enabled: true, description: 'Cria figurinha circular 512×512 com borda suave e tempo de geração.', response: 'Envie ou responda a uma foto com {{prefixo}}fcirc para criar uma figurinha redonda 512×512.' },
  { id: 'fcheia', name: 'fcheia', module: 'multimedia', enabled: true, description: 'Cria figurinha 512×512 cheia (sem bordas, foco inteligente).', response: 'Envie ou responda a uma foto com {{prefixo}}fcheia para preencher todo o quadro 512×512.' },
  { id: 'fqc', name: 'fqc', module: 'multimedia', enabled: true, description: 'Transforma uma frase ou mensagem respondida em figurinha de citação 512×512.', response: 'Responda a uma mensagem ou use {{prefixo}}fqc sua frase aqui.' },
  { id: 'fmeme', name: 'fmeme', module: 'multimedia', enabled: true, description: 'Cria figurinha estilo meme 512×512 (topo | baixo).', response: 'Envie ou responda a uma foto com {{prefixo}}fmeme texto de cima | texto de baixo.' },
  { id: 'toimg', name: 'toimg', module: 'multimedia', enabled: true, description: 'Converte uma figurinha estática respondida em imagem PNG.', response: 'Responda a uma figurinha com {{prefixo}}toimg para receber a imagem PNG.' },
  { id: 'tempos', name: 'tempos', module: 'utilities', enabled: true, description: 'Mostra o tempo de geração de cada tipo de figurinha (média, mín, máx e últimas).', response: 'Envie {{prefixo}}tempos no WhatsApp para ver o relatório de velocidade das figurinhas.' },
  { id: 'musica', name: 'musica', module: 'download', enabled: true, description: 'Baixa só o áudio (MP3) de YouTube, X (Twitter), TikTok, Instagram e outros links.', response: 'Use {{prefixo}}musica <link ou nome> para baixar só o áudio em MP3.' },
  { id: 'revelar', name: 'revelar', module: 'utilities', enabled: true, description: 'Revela mídia de visualização única (responda à mensagem view-once).', response: 'Responda a uma foto/vídeo de visualização única com {{prefixo}}revelar.' },
  { id: 'linkgrupo', name: 'linkgrupo', module: 'utilities', enabled: true, description: 'Mostra o link de convite do grupo (o bot precisa ser admin).', response: 'Use {{prefixo}}linkgrupo dentro do grupo para receber o link de convite.' },
  { id: 'todos', name: 'todos', module: 'utilities', enabled: true, description: 'Notifica todos os membros do grupo com menção limpa (só admins).', response: 'Use {{prefixo}}todos seu aviso aqui dentro de um grupo (apenas administradores).' },
  { id: 'sorteio', name: 'sorteio', module: 'games', enabled: true, description: 'Sorteia um item da lista ou um participante do grupo.', response: 'Use {{prefixo}}sorteio opção 1, opção 2 (ou só {{prefixo}}sorteio no grupo para sortear alguém).' },
  { id: 'enquete', name: 'enquete', module: 'utilities', enabled: true, description: 'Cria uma enquete nativa do WhatsApp (Pergunta | Opção 1 | Opção 2).', response: 'Use {{prefixo}}enquete Qual filme? | Ação | Comédia | Terror' },
  { id: 'dado', name: 'dado', module: 'games', enabled: true, description: 'Rola um ou mais dados (ex.: !dado, !dado 2d20, !dado 100).', response: 'Use {{prefixo}}dado ou {{prefixo}}dado 2d20.' },
  { id: 'moeda', name: 'moeda', module: 'games', enabled: true, description: 'Joga cara ou coroa instantâneo.', response: 'Use {{prefixo}}moeda para girar a moeda.' },
  { id: 'clima', name: 'clima', module: 'utilities', enabled: true, description: 'Clima atual + previsão dos próximos dias para qualquer cidade.', response: 'Use {{prefixo}}clima São Paulo.' },
  { id: 'cotacao', name: 'cotacao', module: 'utilities', enabled: true, description: 'Mostra a cotação atual do Dólar, Euro e Bitcoin em reais.', response: 'Use {{prefixo}}cotacao para ver USD, EUR e BTC em BRL.' },
  { id: 'resumo', name: 'resumo', module: 'utilities', enabled: true, description: 'Resumo do grupo: membros, admins, top 3 do ranking e figurinhas.', response: 'Envie {{prefixo}}resumo em um grupo para ver o painel rápido.' },
  // Novos comandos v3.1.0 (hot-reload via extras.mjs)
  { id: 'calc', name: 'calc', module: 'utilities', enabled: true, description: 'Calculadora segura e rápida (ex.: !calc (12+8)*3/2).', response: 'Use {{prefixo}}calc 2+2*3 ou {{prefixo}}calc (100-25)/3.' },
  { id: 'traduz', name: 'traduz', module: 'utilities', enabled: true, description: 'Traduz texto PT→EN/ES/FR sem chave (ex.: !traduz en Bom dia).', response: 'Use {{prefixo}}traduz en seu texto aqui (idiomas: en, es, fr, it, de).' },
  { id: 'senha', name: 'senha', module: 'utilities', enabled: true, description: 'Gera senha forte criptográfica (ex.: !senha 16).', response: 'Use {{prefixo}}senha 12 para gerar uma senha segura de 12 caracteres.' },
  { id: 'qrcode', name: 'qrcode', module: 'utilities', enabled: true, description: 'Gera QR Code PNG de qualquer texto ou link.', response: 'Use {{prefixo}}qrcode https://seu-link.com ou qualquer texto.' },
  { id: 'lembrete', name: 'lembrete', module: 'utilities', enabled: true, description: 'Agenda lembrete com menção (ex.: !lembrete 10m tomar água).', response: 'Use {{prefixo}}lembrete 10m seu texto · {{prefixo}}lembrete lista · {{prefixo}}lembrete cancela 2.' },
  { id: 'filtro', name: 'filtro', module: 'multimedia', enabled: true, description: 'Aplica filtro artístico 512×512 (pb, sepia, negativo, blur, nitidez, vintage).', response: 'Envie ou responda a uma foto com {{prefixo}}filtro sepia.' },
  { id: 'audio', name: 'audio', module: 'multimedia', enabled: true, description: 'Converte texto em nota de voz humanizada (TTS).', response: 'Use {{prefixo}}audio Bom dia, grupo! para receber a voz.' },
  { id: 'level', name: 'level', module: 'games', enabled: true, description: 'Mostra seu nível, XP e progresso detalhado com barra.', response: 'Envie {{prefixo}}level para ver seu nível e XP.' },
  // Novos comandos v3.3.0 (hot-reload via extras.mjs)
  { id: 'youtube', name: 'youtube', module: 'download', enabled: true, description: 'Administrador: conecta a conta do YouTube em 1 passo (login, status, teste, sair).', response: 'Só o Administrador usa: envie {{prefixo}}youtube no privado para conectar a conta do YouTube.' },
  { id: 'admin', name: 'admin', module: 'core', enabled: true, description: 'Mostra como falar com o Administrador do bot.', response: 'Use {{prefixo}}admin para ver o contato do Administrador.' },
  { id: 'ppt', name: 'ppt', module: 'games', enabled: true, description: 'Pedra, papel e tesoura contra o bot.', response: 'Use {{prefixo}}ppt pedra, {{prefixo}}ppt papel ou {{prefixo}}ppt tesoura.' },
  { id: 'ship', name: 'ship', module: 'games', enabled: true, description: 'Compatibilidade entre duas pessoas marcadas (ou você e alguém do grupo).', response: 'Use {{prefixo}}ship @pessoa para ver a compatibilidade.' },
  { id: 'decide', name: 'decide', module: 'games', enabled: true, description: 'O bot decide entre opções (ex.: !decide pizza ou lanche).', response: 'Use {{prefixo}}decide pizza ou lanche.' },
  { id: 'frase', name: 'frase', module: 'utilities', enabled: true, description: 'Frase motivacional aleatória.', response: 'Use {{prefixo}}frase para uma frase do dia.' },
  { id: 'piada', name: 'piada', module: 'utilities', enabled: true, description: 'Piada curta aleatória para animar o grupo.', response: 'Use {{prefixo}}piada para rir um pouco.' },
  { id: 'morse', name: 'morse', module: 'utilities', enabled: true, description: 'Converte texto em código morse e vice-versa.', response: 'Use {{prefixo}}morse seu texto (ou cole o código morse para decodificar).' },
  { id: 'cep', name: 'cep', module: 'utilities', enabled: true, description: 'Consulta endereço pelo CEP (ex.: !cep 01001000).', response: 'Use {{prefixo}}cep 01001000.' },
  { id: 'wiki', name: 'wiki', module: 'search', enabled: true, description: 'Resumo da Wikipédia sobre qualquer assunto.', response: 'Use {{prefixo}}wiki buraco negro.' },
  // Atalhos dedicados de download v3.3.2
  { id: 'yt', name: 'yt', module: 'download', enabled: true, description: 'Baixa vídeo ou Shorts do YouTube em alta qualidade.', response: 'Use {{prefixo}}yt <link do YouTube> para baixar o vídeo (ou {{prefixo}}shorts).' },
  { id: 'ig', name: 'ig', module: 'download', enabled: true, description: 'Baixa Reels e vídeos do Instagram.', response: 'Use {{prefixo}}ig <link do Instagram> para baixar o vídeo (ou {{prefixo}}reels).' },
  { id: 'ttk', name: 'ttk', module: 'download', enabled: true, description: 'Baixa vídeos do TikTok.', response: 'Use {{prefixo}}ttk <link do TikTok> para baixar o vídeo.' },
  { id: 'x', name: 'x', module: 'download', enabled: true, description: 'Baixa vídeos e GIFs do X (Twitter).', response: 'Use {{prefixo}}x <link do post> para baixar o vídeo ou GIF.' },
  { id: 'fb', name: 'fb', module: 'download', enabled: true, description: 'Baixa vídeos públicos do Facebook.', response: 'Use {{prefixo}}fb <link do vídeo> para baixar.' },
];

export const DEFAULT_INTERVALS = {
  sticker: 4,
  soundSticker: 8,
  download: 20,
  search: 6,
  ai: 5,
  game: 3,
  burstPerMinute: 12,
  replyDelayMin: 350,
  replyDelayMax: 1100,
  mediaWindow: 300,
};

const INTERVAL_BOUNDS = {
  sticker: [0, 600],
  soundSticker: [0, 600],
  download: [0, 1800],
  search: [0, 600],
  ai: [0, 600],
  game: [0, 600],
  burstPerMinute: [3, 120],
  replyDelayMin: [0, 5000],
  replyDelayMax: [0, 8000],
  mediaWindow: [30, 1800],
};

export const DEFAULT_POINTS = {
  sticker: 5,
  animated: 8,
  soundSticker: 10,
  download: 8,
  gameEasy: 10,
  gameMedium: 20,
  gameHard: 35,
  dailyMediaCap: 150,
};

const POINT_BOUNDS = {
  sticker: [0, 500],
  animated: [0, 500],
  soundSticker: [0, 500],
  download: [0, 500],
  gameEasy: [1, 1000],
  gameMedium: [1, 1000],
  gameHard: [1, 1000],
  dailyMediaCap: [0, 100000],
};

/** 0 = sem limite. */
export const DEFAULT_LIMITS = { aiDaily: 20, visionDaily: 15 };
const LIMIT_BOUNDS = { aiDaily: [0, 1000], visionDaily: [0, 1000] };

export const DEFAULT_UPDATE = {
  source: 'github',
  repo: 'andreiby1245-del/attbot',
  branch: 'main',
  path: '',
  url: '',
  auto: true,
  checkMinutes: 5,
  notifyGroups: true,
  mentionAll: true,
};

export const DEFAULT_STARTUP = {
  sessionGuard: true,
  configMigrate: true,
  tempCleanup: true,
  depsProbe: true,
  stickerWarmup: true,
  memeCachePrune: true,
  healthConfirm: true,
  githubAutoCheck: true,
  npmAuditCheck: true,
  groupNotifyReady: true,
  timingsPrune: true,
  diskHealth: true,
  ownerBootPing: false,
};

export const VOICE_PRESET_IDS = ['natural', 'warm', 'bright', 'calm', 'fun'];
export const POINTS_NOTIFY_MODES = ['smart', 'always', 'never'];

/**
 * Textos padrão antigos → novos. Só troca quando o texto ainda é exatamente um padrão antigo,
 * ou seja, quando o dono não personalizou. Assim o !menu acompanha as novidades sem apagar edições.
 */
const BUILTIN_TEXT_UPGRADES = [
  {
    id: 'fs',
    description: {
      from: [
        'Transforma vídeo curto (até 10s) ou foto encaminhada em figurinha com som nativo do WhatsApp.',
        'Transforma vídeo curto (até 10s) ou foto em figurinha com som nativo.',
        'Vídeo curto vira figurinha com o som original; foto vira figurinha narrada pela IA, que olha a imagem.',
      ],
      to: 'Vídeo de qualquer duração vira figurinha com som (corte automático de 10s); foto vira figurinha narrada pela IA.',
    },
    response: {
      from: ['Encaminhe ou envie um vídeo curto de até 10s (ou foto) e mande {{prefixo}}fs na legenda, respondendo ou logo depois.'],
      to: 'Envie ou encaminhe um vídeo de qualquer duração (eu corto 10s sozinho) ou uma foto e mande {{prefixo}}fs. Para escolher o trecho: {{prefixo}}fs 0:20',
    },
  },
  {
    id: 'ia',
    response: {
      from: ['Use {{prefixo}}ia seguido da sua pergunta. Também funciona escrevendo naturalmente, sem comando.'],
      to: 'Use {{prefixo}}ia seguido da sua pergunta. Ex.: {{prefixo}}ia o que é energia solar?',
    },
  },
  {
    id: 'ia',
    description: {
      from: ['Conversa com a inteligência artificial do bot (perguntas livres).'],
      to: 'IA que aprende com o grupo: perguntas livres, lembre que … e esqueça.',
    },
  },
  {
    id: 'fsa',
    description: {
      from: ['Figurinha com áudio de meme aleatório (Myinstants) a partir de uma foto.', 'Figurinha com áudio de meme escolhido pela IA para combinar com a foto.', 'Figurinha com áudio de meme escolhido pela IA para combinar com a foto ou vídeo.'],
      to: 'Menu de sons de meme para você escolher e colocar na foto ou vídeo.',
    },
    response: {
      from: ['Envie, encaminhe ou responda a uma foto com {{prefixo}}fsa: eu sorteio um áudio de meme e aviso qual saiu.', 'Envie, encaminhe ou responda a uma foto com {{prefixo}}fsa: a IA olha a imagem e escolhe o som do Myinstants que mais combina (sem IA, sorteia).', 'Envie, encaminhe ou responda a uma foto ou vídeo com {{prefixo}}fsa: a IA olha a mídia e escolhe o som (Myinstants + Melhores Memes) que mais combina. Responda 👍/👎 para eu aprender.'],
      to: 'Envie, encaminhe ou responda a uma foto ou vídeo com {{prefixo}}fsa: eu mostro o menu de sons (Myinstants + Melhores Memes) e você escolhe com {{prefixo}}fsa 3. {{prefixo}}fsa buscar gato filtra; {{prefixo}}fsa sorteio deixa comigo.',
    },
  },
];

export function upgradeBuiltinTexts(commands) {
  let changed = false;
  if (!Array.isArray(commands)) return changed;
  for (const upgrade of BUILTIN_TEXT_UPGRADES) {
    const command = commands.find(item => item && (item.id === upgrade.id || item.name === upgrade.id));
    if (!command) continue;
    for (const field of ['description', 'response']) {
      const rule = upgrade[field];
      if (rule && rule.from.includes(command[field])) { command[field] = rule.to; changed = true; }
    }
  }
  return changed;
}

function clampRecord(raw, defaults, bounds) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = Number(source[key]);
    const [min, max] = bounds[key];
    out[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
  }
  return out;
}

export function resolveIntervals(settings = {}) {
  const out = clampRecord(settings?.intervals, DEFAULT_INTERVALS, INTERVAL_BOUNDS);
  if (out.replyDelayMax < out.replyDelayMin) out.replyDelayMax = out.replyDelayMin;
  return out;
}

export function resolvePoints(settings = {}) {
  return clampRecord(settings?.points, DEFAULT_POINTS, POINT_BOUNDS);
}

export function resolveLimits(settings = {}) {
  return clampRecord(settings?.limits, DEFAULT_LIMITS, LIMIT_BOUNDS);
}

export function resolveUpdate(settings = {}) {
  const raw = settings?.update && typeof settings.update === 'object' ? settings.update : {};
  const text = (value, fallback, max) => {
    const clean = typeof value === 'string' ? value.trim().slice(0, max) : '';
    return clean || fallback;
  };
  const minutes = Number(raw.checkMinutes);
  // Migração automática do repositório padrão antigo para andreiby1245-del/attbot (raiz).
  const isLegacyDefault = raw.repo === 'andreiby1245-del/meurepositoriob' && (raw.path === 'bmax-2.0' || !raw.path);
  const resolvedRepo = isLegacyDefault ? DEFAULT_UPDATE.repo : text(raw.repo, DEFAULT_UPDATE.repo, 140);
  const resolvedPath = isLegacyDefault
    ? ''
    : (typeof raw.path === 'string' ? raw.path.trim().replace(/^\/+|\/+$/g, '').slice(0, 120) : DEFAULT_UPDATE.path);
  return {
    source: raw.source === 'url' ? 'url' : 'github',
    repo: resolvedRepo,
    branch: text(raw.branch, DEFAULT_UPDATE.branch, 80),
    path: resolvedPath,
    url: typeof raw.url === 'string' ? raw.url.trim().slice(0, 300) : '',
    // v3.1.3: atualização AUTOMÁTICA sempre ativa (usuário pediu) — ignora auto:false antigo
    auto: true,
    checkMinutes: Number.isFinite(minutes) ? Math.min(720, Math.max(5, Math.round(minutes))) : DEFAULT_UPDATE.checkMinutes,
    notifyGroups: true,
    mentionAll: true,
  };
}

/**
 * Acrescenta o que falta no config.json. Devolve { config, changed, added }.
 * `added` lista o que entrou agora (para aparecer no log do painel).
 */
export function migrateConfig(input) {
  const cfg = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const added = [];
  let changed = false;

  if (!cfg.settings || typeof cfg.settings !== 'object') { cfg.settings = {}; changed = true; }
  for (const key of ['commands', 'modules', 'channels']) {
    if (!Array.isArray(cfg[key])) { cfg[key] = []; changed = true; }
  }
  if (!cfg.meta || typeof cfg.meta !== 'object') { cfg.meta = {}; changed = true; }

  const seen = new Set(Array.isArray(cfg.meta.builtinsSeen) ? cfg.meta.builtinsSeen : []);
  for (const mod of BUILTIN_MODULES) {
    const tag = 'module:' + mod.id;
    if (seen.has(tag)) continue;
    if (!cfg.modules.some(item => item.id === mod.id)) {
      cfg.modules.push({ ...mod });
      added.push('módulo ' + mod.name);
    }
    seen.add(tag);
    changed = true;
  }
  const prefix = typeof cfg.settings.prefix === 'string' && cfg.settings.prefix ? cfg.settings.prefix : '!';
  for (const cmd of BUILTIN_COMMANDS) {
    const tag = 'command:' + cmd.id;
    if (seen.has(tag)) continue;
    if (!cfg.commands.some(item => item.id === cmd.id || item.name === cmd.name)) {
      cfg.commands.push({ ...cmd });
      added.push(prefix + cmd.name);
    }
    seen.add(tag);
    changed = true;
  }
  if (changed) cfg.meta.builtinsSeen = [...seen];
  if (upgradeBuiltinTexts(cfg.commands)) changed = true;

  // v3.1.1: aposentar comandos internos/sensíveis (usuário pediu remoção)
  const retired = new Set(['atualizar','status','novidades']);
  for (const cmd of cfg.commands) {
    if (cmd && retired.has(cmd.name)) { if (cmd.enabled !== false) { cmd.enabled = false; changed = true; } }
  }

  const s = cfg.settings;
  // v3.2.1: ler cookies direto do Chrome falha (banco travado/criptografado); o login agora é pela janela própria.
  if (s.cookiesBrowser !== undefined) { delete s.cookiesBrowser; changed = true; }
  const setDefault = (key, value) => {
    if (s[key] === undefined) { s[key] = value; changed = true; }
  };
  setDefault('smartVoice', true);
  setDefault('smartVoicePreset', 'fun');
  setDefault('stickerTextOverlay', false);
  setDefault('stickerFit', 'cover');
  setDefault('stickerShowTime', 'always'); // 'always' | 'ping'
  setDefault('stickerForceStandard', true);
  setDefault('startup', { ...DEFAULT_STARTUP });
  setDefault('welcomeImage', true);
  setDefault('pointsNotify', 'smart');
  // Só comandos: nada fora do padrão "prefixo + comando ativo" aciona o bot.
  setDefault('strictCommands', true);
  setDefault('gameAnswersWithoutPrefix', false);
  setDefault('aiGroupLearning', true);
  setDefault('aiKeylessFallback', true);
  // v3.3.0: quando um vídeo não baixa, só o Administrador recebe o motivo (no privado).
  setDefault('notifyAdminOnDownloadFail', true);

  for (const [key, resolver] of [
    ['intervals', resolveIntervals],
    ['points', resolvePoints],
    ['limits', resolveLimits],
    ['update', resolveUpdate],
  ]) {
    const next = resolver(s);
    if (JSON.stringify(next) !== JSON.stringify(s[key])) { s[key] = next; changed = true; }
  }

  // v3.1.3: força atualização automática em PCs antigos (auto:false → true, 5 min, attbot/main)
  if (s.update) {
    const forced = { ...s.update, auto: true, checkMinutes: 5, repo: DEFAULT_UPDATE.repo, branch: DEFAULT_UPDATE.branch, path: '', notifyGroups: true, mentionAll: true };
    if (JSON.stringify(forced) !== JSON.stringify(s.update)) { s.update = forced; changed = true; }
  }

  return { config: cfg, changed, added };
}
