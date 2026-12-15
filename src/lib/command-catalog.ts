export interface SeedCommand {
  name: string;
  aliases: string[];
  module: string;
  description: string;
  usage: string;
  response: string;
  cooldownSec: number;
  isNew: boolean;
  adminOnly?: boolean;
  sinceVersion: string;
}

export const MODULE_LABELS: Record<string, { label: string; emoji: string }> = {
  multimedia: { label: "Figurinhas & Som", emoji: "🖼️" },
  utilities: { label: "Utilitários & Grupo", emoji: "🛠️" },
  games: { label: "Jogos & Ranking", emoji: "🎮" },
  ai: { label: "Inteligência Artificial", emoji: "🤖" },
  download: { label: "Downloads", emoji: "📥" },
  search: { label: "Pesquisa", emoji: "🔎" },
  replies: { label: "Respostas Rápidas", emoji: "💬" },
  core: { label: "Geral", emoji: "ℹ️" },
};

export const SEED_COMMANDS: SeedCommand[] = [
  // ── Figurinhas (novos + originais) ──
  { name: "f", aliases: ["figurinha", "s", "sticker"], module: "multimedia", description: "Figurinha 512×512 de foto ou figurinha (aceita cheia, redonda, borda, esticar) com tempo.", usage: "!f [cheia|redonda|borda|esticar]", response: "Envie ou responda a uma foto com {{prefixo}}f.", cooldownSec: 4, isNew: false, sinceVersion: "2.0.0" },
  { name: "fc", aliases: ["fcheia", "cheia"], module: "multimedia", description: "Figurinha 512×512 cheia sem bordas transparentes (recorte centralizado).", usage: "!fc (com foto)", response: "Envie ou responda a uma foto com {{prefixo}}fc.", cooldownSec: 4, isNew: true, sinceVersion: "2.9.0" },
  { name: "fr", aliases: ["fredonda", "redonda"], module: "multimedia", description: "Figurinha 512×512 redonda com máscara circular transparente.", usage: "!fr (com foto)", response: "Envie ou responda a uma foto com {{prefixo}}fr.", cooldownSec: 4, isNew: true, sinceVersion: "2.9.0" },
  { name: "ft", aliases: ["figtexto", "attp"], module: "multimedia", description: "Figurinha de texto 512×512 estilizada (temas: bmax, neon, claro, fogo, roxo).", usage: "!ft neon | Bora jogar!", response: "Use {{prefixo}}ft Sua frase ou {{prefixo}}ft neon | Sua frase.", cooldownSec: 4, isNew: true, sinceVersion: "2.9.0" },
  { name: "qc", aliases: ["quote", "citacao"], module: "multimedia", description: "Transforma a mensagem respondida em figurinha de balão de citação 512×512.", usage: "!qc [frase]", response: "Responda a uma mensagem com {{prefixo}}qc ou digite {{prefixo}}qc Sua frase.", cooldownSec: 4, isNew: true, sinceVersion: "2.9.0" },
  { name: "meme", aliases: [], module: "multimedia", description: "Figurinha meme 512×512 com texto em cima e embaixo e contorno preto.", usage: "!meme cima | baixo", response: "Envie uma foto com {{prefixo}}meme texto de cima | texto de baixo.", cooldownSec: 4, isNew: true, sinceVersion: "2.9.0" },
  { name: "roubar", aliases: ["take", "padrao", "renovar"], module: "multimedia", description: "Troca pacote/autor e repadroniza qualquer figurinha para 512×512 (VP8X + EXIF).", usage: "!roubar [Pacote | Autor]", response: "Responda a uma figurinha com {{prefixo}}roubar Pacote | Autor.", cooldownSec: 4, isNew: true, sinceVersion: "2.9.0" },
  { name: "toimg", aliases: ["img", "foto"], module: "multimedia", description: "Converte uma figurinha respondida de volta para imagem PNG 512×512.", usage: "!toimg (respondendo figurinha)", response: "Responda a uma figurinha com {{prefixo}}toimg.", cooldownSec: 4, isNew: true, sinceVersion: "2.9.0" },
  { name: "fs", aliases: ["figsom"], module: "multimedia", description: "Vídeo (corte automático 10s) ou foto narrada pela IA em figurinha com som 512×512.", usage: "!fs [0:20 | 5-12]", response: "Envie um vídeo ou foto com {{prefixo}}fs.", cooldownSec: 8, isNew: false, sinceVersion: "2.0.0" },
  { name: "fsa", aliases: ["figsomaleatorio", "memesom"], module: "multimedia", description: "Menu de sons de meme (Myinstants + Melhores Memes) para foto ou vídeo.", usage: "!fsa [nº | buscar | sorteio]", response: "Envie foto ou vídeo com {{prefixo}}fsa.", cooldownSec: 8, isNew: false, sinceVersion: "2.3.0" },
  { name: "fsw", aliases: ["somde", "memede"], module: "multimedia", description: "Figurinha com som de meme por texto ou link direto do Myinstants.", usage: "!fsw risada | <link>", response: "Envie foto ou vídeo com {{prefixo}}fsw risada.", cooldownSec: 8, isNew: false, sinceVersion: "2.5.0" },
  { name: "fst", aliases: ["figsomtext", "fstext"], module: "multimedia", description: "Figurinha 512×512 com voz humanizada a partir do texto digitado.", usage: "!fst Bom dia galera!", response: "Use {{prefixo}}fst Bom dia galera!", cooldownSec: 8, isNew: false, sinceVersion: "2.0.0" },
  { name: "a", aliases: ["animar"], module: "multimedia", description: "Anima vídeo MP4 curto em figurinha 512×512 (alpha real) + áudio MP3.", usage: "!a (com vídeo MP4)", response: "Envie um vídeo MP4 curto com {{prefixo}}a.", cooldownSec: 8, isNew: false, sinceVersion: "2.0.0" },

  // ── Utilitários & Grupo (novos + originais) ──
  { name: "tempos", aliases: ["perf", "statsfig"], module: "utilities", description: "Relatório do tempo de cada figurinha (média, mín, p95 e últimas geradas).", usage: "!tempos", response: "Mostra os tempos salvos em dados/tempos-figurinhas.json.", cooldownSec: 2, isNew: true, sinceVersion: "2.9.0" },
  { name: "status", aliases: ["info", "diag"], module: "utilities", description: "Diagnóstico completo: versão, uptime, RAM, Node, Baileys, FFmpeg e padrão 512×512.", usage: "!status", response: "Mostra a saúde do bot em tempo real.", cooldownSec: 3, isNew: true, sinceVersion: "2.9.0" },
  { name: "clima", aliases: ["tempo", "previsao"], module: "utilities", description: "Previsão do tempo atual e de amanhã via Open-Meteo (sem chave).", usage: "!clima São Paulo", response: "Use {{prefixo}}clima <cidade>.", cooldownSec: 6, isNew: true, sinceVersion: "2.9.0" },
  { name: "moeda", aliases: ["dolar", "cotacao"], module: "utilities", description: "Cotação em tempo real (USD, EUR, GBP, BTC, ETH) em reais.", usage: "!moeda USD 50", response: "Use {{prefixo}}moeda USD ou {{prefixo}}moeda EUR 50.", cooldownSec: 6, isNew: true, sinceVersion: "2.9.0" },
  { name: "dado", aliases: ["dados", "rolar", "roll"], module: "utilities", description: "Rola dados com suporte a múltiplos e bônus (ex.: 2d20+3).", usage: "!dado 2d20+3", response: "Use {{prefixo}}dado ou {{prefixo}}dado 2d20.", cooldownSec: 1, isNew: true, sinceVersion: "2.9.0" },
  { name: "caraoucoroa", aliases: ["moedinha", "flip"], module: "utilities", description: "Joga uma moeda virtual: cara ou coroa.", usage: "!caraoucoroa", response: "Joga uma moeda!", cooldownSec: 1, isNew: true, sinceVersion: "2.9.0" },
  { name: "escolher", aliases: ["sortear", "escolha"], module: "utilities", description: "Sorteia uma opção entre várias separadas por |, vírgula ou 'ou'.", usage: "!escolher pizza | sushi | lanche", response: "Use {{prefixo}}escolher a | b | c.", cooldownSec: 1, isNew: true, sinceVersion: "2.9.0" },
  { name: "calc", aliases: ["calcular"], module: "utilities", description: "Calculadora matemática segura sem eval (+ - * / % ^).", usage: "!calc (15 + 5) * 3", response: "Use {{prefixo}}calc (15 + 5) * 3.", cooldownSec: 1, isNew: true, sinceVersion: "2.9.0" },
  { name: "enquete", aliases: ["poll", "votacao"], module: "utilities", description: "Cria uma enquete nativa do WhatsApp com até 12 opções.", usage: "!enquete Jantar? | Pizza | Sushi", response: "Use {{prefixo}}enquete Pergunta | Op1 | Op2.", cooldownSec: 5, isNew: true, sinceVersion: "2.9.0" },
  { name: "qr", aliases: ["qrcode"], module: "utilities", description: "Gera um QR Code PNG 512×512 a partir de texto ou link.", usage: "!qr https://github.com/andreiby1245-del/attbot", response: "Use {{prefixo}}qr <texto ou link>.", cooldownSec: 3, isNew: true, sinceVersion: "2.9.0" },
  { name: "lembrar", aliases: ["lembrete"], module: "utilities", description: "Agenda lembrete persistente (restaurado automaticamente ao reiniciar o bot).", usage: "!lembrar 15m beber água", response: "Use {{prefixo}}lembrar 15m beber água.", cooldownSec: 2, isNew: true, sinceVersion: "2.9.0" },
  { name: "todos", aliases: ["marcar", "hidetag"], module: "utilities", description: "Marca todos os participantes do grupo com aviso (somente admins).", usage: "!todos Reunião às 20h", response: "Apenas administradores do grupo.", cooldownSec: 15, isNew: true, adminOnly: true, sinceVersion: "2.9.0" },
  { name: "ping", aliases: [], module: "utilities", description: "Latência, uptime e tempo médio/mínimo/último de cada figurinha.", usage: "!ping", response: "🏓 Pong! {{bot}} online e respondendo.", cooldownSec: 2, isNew: false, sinceVersion: "2.0.0" },
  { name: "hora", aliases: [], module: "utilities", description: "Informa a hora atual no fuso configurado.", usage: "!hora", response: "⏰ Agora são *{{hora}}* (horário de Brasília).", cooldownSec: 0, isNew: false, sinceVersion: "2.0.0" },
  { name: "data", aliases: [], module: "utilities", description: "Informa a data completa de hoje.", usage: "!data", response: "📅 Hoje é *{{data}}*.", cooldownSec: 0, isNew: false, sinceVersion: "2.0.0" },

  // ── IA, Download, Pesquisa ──
  { name: "ia", aliases: ["ai", "chat"], module: "ai", description: "IA que aprende com o grupo, responde direto e busca fotos livres.", usage: "!ia sua pergunta", response: "Use {{prefixo}}ia seguido da sua pergunta.", cooldownSec: 5, isNew: false, sinceVersion: "2.0.0" },
  { name: "b", aliases: ["baixar"], module: "download", description: "Baixa vídeos de Instagram Reels, TikTok e YouTube/Shorts (via yt-dlp).", usage: "!b <link>", response: "Envie {{prefixo}}b seguido do link do vídeo.", cooldownSec: 20, isNew: false, sinceVersion: "2.0.0" },
  { name: "p", aliases: ["pesquisar"], module: "search", description: "Pesquisa web (Tavily/Serper/Brave ou sem chave) com resumo, foto ou vídeo.", usage: "!p assunto [completo]", response: "Use {{prefixo}}p seguido do que deseja pesquisar.", cooldownSec: 6, isNew: false, sinceVersion: "2.0.0" },

  // ── Jogos & Ranking ──
  { name: "rank", aliases: ["ranking", "top"], module: "games", description: "Ranking de pontos do grupo ou geral (!rank geral).", usage: "!rank [geral]", response: "Mostra o ranking de pontos do grupo.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "pontos", aliases: ["perfil", "pts"], module: "games", description: "Mostra seus pontos, nível e cota diária de IA.", usage: "!pontos", response: "Mostra seu perfil e pontuação.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "jogos", aliases: ["jogo", "games"], module: "games", description: "Lista os jogos e dificuldades disponíveis.", usage: "!jogos", response: "Jogos: quiz, forca, conta, numero e anagrama.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "quiz", aliases: [], module: "games", description: "Pergunta de múltipla escolha (facil, medio ou dificil).", usage: "!quiz medio", response: "Inicia um quiz.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "forca", aliases: [], module: "games", description: "Jogo da forca com dica (facil, medio ou dificil).", usage: "!forca facil", response: "Inicia a forca.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "conta", aliases: ["math", "matematica"], module: "games", description: "Conta de cabeça contra o relógio.", usage: "!conta dificil", response: "Inicia desafio matemático.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "numero", aliases: ["adivinha"], module: "games", description: "Adivinhe o número secreto em poucas tentativas.", usage: "!numero medio", response: "Inicia jogo do número secreto.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "anagrama", aliases: [], module: "games", description: "Descubra a palavra com letras embaralhadas.", usage: "!anagrama medio", response: "Inicia anagrama.", cooldownSec: 3, isNew: false, sinceVersion: "2.2.0" },
  { name: "r", aliases: ["resposta", "resp"], module: "games", description: "Responde ao jogo em andamento (letra, número ou palavra).", usage: "!r b", response: "Use {{prefixo}}r seguido da resposta.", cooldownSec: 1, isNew: false, sinceVersion: "2.2.2" },
  { name: "parar", aliases: ["desistir"], module: "games", description: "Encerra o jogo em andamento na conversa.", usage: "!parar", response: "Encerra o jogo ativo.", cooldownSec: 1, isNew: false, sinceVersion: "2.2.0" },

  // ── Respostas & Geral ──
  { name: "ola", aliases: [], module: "replies", description: "Saudação rápida do bot.", usage: "!ola", response: "{{saudacao}}", cooldownSec: 0, isNew: false, sinceVersion: "2.0.0" },
  { name: "contato", aliases: [], module: "replies", description: "Mostra o criador e autoria do bot.", usage: "!contato", response: "👤 *{{bot}}* — criado e mantido por *{{autor}}*.", cooldownSec: 0, isNew: false, sinceVersion: "2.0.0" },
  { name: "menu", aliases: [], module: "core", description: "Lista todos os comandos ativos agrupados por seção.", usage: "!menu", response: "Comandos de {{bot}}: {{comandos}}", cooldownSec: 0, isNew: false, sinceVersion: "2.0.0" },
  { name: "ajuda", aliases: [], module: "core", description: "Guia rápido de como usar figurinhas, tempos e comandos.", usage: "!ajuda", response: "❓ Envie *{{prefixo}}menu* para ver todos os comandos, *{{prefixo}}f* com uma foto para figurinha 512×512 e *{{prefixo}}tempos* para ver a velocidade.", cooldownSec: 0, isNew: false, sinceVersion: "2.0.0" },
  { name: "sobre", aliases: [], module: "core", description: "Informações sobre o Bmax 2.0 e autoria.", usage: "!sobre", response: "🤖 *{{bot}} v2.9.0* · Autoria: *{{autor}}* · Figurinhas 512×512 com tempo, som, jogos e IA.", cooldownSec: 0, isNew: false, sinceVersion: "2.0.0" },
  { name: "novidades", aliases: ["changelog"], module: "core", description: "Mostra tudo o que mudou na atualização v2.9.0.", usage: "!novidades", response: "Resumo da versão 2.9.0.", cooldownSec: 2, isNew: true, sinceVersion: "2.9.0" },
  { name: "bemvindo", aliases: [], module: "core", description: "Saúda automaticamente quem entra no grupo (com cartão).", usage: "(automático)", response: "Boas-vindas automáticas ativas.", cooldownSec: 0, isNew: false, sinceVersion: "2.7.0" },
  { name: "avisodeatualizacao", aliases: [], module: "core", description: "Avisa os grupos após uma atualização importada pelo painel.", usage: "(automático)", response: "Aviso de atualização ativo.", cooldownSec: 0, isNew: false, sinceVersion: "2.7.0" },
];

export interface SeedStartupRoutine {
  key: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
  sortOrder: number;
  configJson: Record<string, string | number | boolean>;
}

export const SEED_STARTUP_ROUTINES: SeedStartupRoutine[] = [
  { key: "preflight", title: "Diagnóstico de ambiente (Preflight)", description: "Verifica Node.js >= 20.9, RAM livre, espaço em disco, FFmpeg (libwebp_anim + libopus) e yt-dlp.", category: "sistema", enabled: true, sortOrder: 1, configJson: { minDiskMb: 512 } },
  { key: "securityAudit", title: "Auditoria de segurança do Baileys", description: "Confere se o Baileys está em >= 7.2.2 (evita versões < 7.0.2 e 7.1.1–7.2.1 com falhas críticas).", category: "seguranca", enabled: true, sortOrder: 2, configJson: { minBaileys: "7.2.2" } },
  { key: "syntaxCheck", title: "Validação de sintaxe & SHA do pacote", description: "Roda node --check nos módulos .mjs e confere o hash git-blob dos arquivos antes de iniciar/publicar.", category: "seguranca", enabled: true, sortOrder: 3, configJson: { strict: true } },
  { key: "cleanTemp", title: "Limpeza de temporários órfãos (bmax-*)", description: "Remove pastas antigas no diretório temporário do SO deixadas por quedas ou antivírus no Windows.", category: "sistema", enabled: true, sortOrder: 4, configJson: { tempMaxAgeMin: 30 } },
  { key: "checkIntegrity", title: "Integridade da sessão & dados (.bak)", description: "Valida creds.json (restaura automaticamente creds.json.bak se corrompido) e todos os JSONs de dados/.", category: "seguranca", enabled: true, sortOrder: 5, configJson: { autoRecoverBak: true } },
  { key: "dailyBackup", title: "Backup diário automático no boot", description: "Salva snapshot de config.json e dados/*.json em backups/boot-AAAA-MM-DD/ mantendo os últimos N dias.", category: "sistema", enabled: true, sortOrder: 6, configJson: { keepBackups: 5 } },
  { key: "warmupSticker", title: "Pré-aquecimento do motor 512×512 (sharp)", description: "Gera uma figurinha WebP 512×512 em memória (VP8X + EXIF) para a 1ª figurinha do dia já sair rápida.", category: "midia", enabled: true, sortOrder: 7, configJson: { verifyExif: true } },
  { key: "restoreState", title: "Restaurar tempos e lembretes pendentes", description: "Carrega dados/tempos-figurinhas.json e reagenda !lembrar (avisando os que venceram offline).", category: "sistema", enabled: true, sortOrder: 8, configJson: { maxTimings: 300 } },
  { key: "checkUpdatesOnBoot", title: "Checar atualizações ao iniciar", description: "Consulta o GitHub (attbot) ou o painel /api/update 6s após abrir e avisa se houver nova versão.", category: "sistema", enabled: true, sortOrder: 9, configJson: { delaySec: 6 } },
  { key: "notifyOwner", title: "Resumo de boot no WhatsApp do dono", description: "Envia ao seu próprio número um cartão com tempo de boot, comandos ativos, FFmpeg, RAM e lembretes.", category: "whatsapp", enabled: true, sortOrder: 10, configJson: { notifyPrimaryGroup: false } },
  { key: "updateBio", title: "Atualizar recado (bio) com hora online", description: "Opcional: atualiza o recado do perfil com versão e horário de conexão (desligado por padrão).", category: "whatsapp", enabled: false, sortOrder: 11, configJson: { template: "🤖 {{bot}} v{{versao}} · online desde {{hora}} · {{prefixo}}menu" } },
];

export const SEED_DEPENDENCIES = [
  {
    packageName: "baileys",
    repoVersion: "7.0.0-rc14",
    targetVersion: "^7.2.2",
    latestNpmVersion: "7.2.2",
    severity: "critical",
    status: "updated",
    summary: "Correção crítica de segurança (versões <7.0.2 e 7.1.1–7.2.1 vulneráveis). Traz núcleo Rust, figurinhas com som nativas, retomada de pareamento, WA Web 2.3000.1058448691 e escrita atômica .bak.",
    releaseUrl: "https://baileys.wiki/release-notes/v7-2-2",
  },
  {
    packageName: "sharp",
    repoVersion: "^0.34.5",
    targetVersion: "^0.35.6",
    latestNpmVersion: "0.35.6",
    severity: "recommended",
    status: "updated",
    summary: "libvips e codificação WebP atualizadas, melhor desempenho em 512×512 e correções de estabilidade. Requer Node.js >= 20.9.0.",
    releaseUrl: "https://www.npmjs.com/package/sharp",
  },
  {
    packageName: "protobufjs",
    repoVersion: "^7.5.6",
    targetVersion: "^7.6.6",
    latestNpmVersion: "8.8.1",
    severity: "patch",
    status: "updated",
    summary: "Atualizado na linha estável 7.x (7.6.6) para manter 100% de compatibilidade com sound-sticker.mjs sem breaking changes da v8.",
    releaseUrl: "https://www.npmjs.com/package/protobufjs",
  },
  {
    packageName: "qrcode",
    repoVersion: "^1.5.4",
    targetVersion: "^1.5.4",
    latestNpmVersion: "1.5.4",
    severity: "ok",
    status: "current",
    summary: "Já está na versão mais recente. Reaproveitado também pelo novo comando !qr (PNG 512×512).",
    releaseUrl: "https://www.npmjs.com/package/qrcode",
  },
  {
    packageName: "qrcode-terminal",
    repoVersion: "^0.12.0",
    targetVersion: "^0.12.0",
    latestNpmVersion: "0.12.0",
    severity: "ok",
    status: "current",
    summary: "Já está na versão mais recente para exibir o QR Code no terminal.",
    releaseUrl: "https://www.npmjs.com/package/qrcode-terminal",
  },
];

export const REPO_AUDIT_FIXES = [
  {
    id: "proto-512",
    tag: "512×512",
    file: "wa-client.mjs",
    title: "width/height ausentes no envio de !f e !a",
    before: "Só !fs com som enviava width: 512 e height: 512 no protobuf; !f, !a e !fs mudo usavam sendMessage simples.",
    after: "Novo sendStandardSticker grava width: 512, height: 512 e mimetype em todas as figurinhas.",
  },
  {
    id: "vp8x-alpha",
    tag: "512×512",
    file: "media.mjs",
    title: "Canvas VP8X existente e alpha VP8L",
    before: "attachStickerMetadata não reescrevia 512×512 quando o chunk VP8X já existia e ignorava o bit de alpha do VP8L.",
    after: "Força canvas 512×512 (511, 511) no VP8X, preserva transparência VP8L e mantém EXIF sticker-width/height.",
  },
  {
    id: "ffmpeg-pad",
    tag: "512×512",
    file: "media.mjs",
    title: "Tarja preta em vídeos no modo inteira",
    before: "pad=512:512:color=0x00000000 rodava em yuv420p antes de format=yuva420p, perdendo a transparência.",
    after: "Converte para format=rgba antes do pad e aplica setsar=1 + format=yuva420p depois.",
  },
  {
    id: "timing-e2e",
    tag: "Tempos",
    file: "media.mjs · wa-client.mjs",
    title: "Tempo só em memória e oculto no chat",
    before: "v2.8.1 guardava 60 itens em RAM (misturando falhas e agrupando comandos) e só mostrava média no !ping.",
    after: "Cronômetro por etapa (performance.now), aviso a cada figurinha, reação ⏳/✅, !tempos e persistência (300 itens).",
  },
  {
    id: "speed-1pass",
    tag: "Velocidade",
    file: "media.mjs",
    title: "Re-decodificação no sharp e Opus em 2 passadas",
    before: "makeSticker re-decodificava a foto a cada tentativa com effort: 6; Opus rodava o FFmpeg duas vezes.",
    after: "Canvas 512×512 renderizado 1 única vez (effort: 4, failOn: 'error', 8 MB/50 MP) e Opus em passada única.",
  },
  {
    id: "sec-baileys",
    tag: "Segurança",
    file: "package.json · nucleo.mjs",
    title: "Baileys 7.0.0-rc14 e chaves de busca expostas",
    before: "Baileys RC com alertas de segurança; tavilyKey/serperKey não eram mascaradas em publicConfig; repo antigo em defaults.",
    after: "Baileys ^7.2.2 + guarda de dupla codificação em sound-sticker.mjs, máscara em chaves de busca e repo attbot.",
  },
];

export function formatMs(ms: number): string {
  const n = Math.max(0, Number(ms) || 0);
  if (n >= 1000) return `${(n / 1000).toFixed(2).replace(".", ",")} s`;
  if (n < 10 && n % 1 !== 0) return `${n.toFixed(1).replace(".", ",")} ms`;
  return `${Math.round(n)} ms`;
}

export function formatBytes(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${n} B`;
}

export function safeCalc(expression: string): string {
  const src = String(expression || "").replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
  if (!src || src.length > 120) throw new Error("Digite uma conta curta. Ex.: !calc (15 + 5) * 3");
  if (!/^[0-9+\-*/().%^]+$/.test(src)) throw new Error("Use apenas números e operadores + - * / % ^ ( ).");
  let pos = 0;
  const peek = () => src[pos];
  const consume = () => src[pos++];
  const parseExpr = (): number => {
    let v = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const r = parseTerm();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const parseTerm = (): number => {
    let v = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const r = parsePower();
      if ((op === "/" || op === "%") && r === 0) throw new Error("Divisão por zero não é permitida.");
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  };
  const parsePower = (): number => {
    const b = parseUnary();
    if (peek() === "^") {
      consume();
      const e = parsePower();
      if (Math.abs(e) > 100) throw new Error("Expoente muito alto (máx. 100).");
      return b ** e;
    }
    return b;
  };
  const parseUnary = (): number => {
    if (peek() === "+") { consume(); return parseUnary(); }
    if (peek() === "-") { consume(); return -parseUnary(); }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    if (peek() === "(") {
      consume();
      const v = parseExpr();
      if (consume() !== ")") throw new Error('Faltou fechar ")".');
      return v;
    }
    const start = pos;
    let dots = 0;
    while (pos < src.length && ((src[pos] >= "0" && src[pos] <= "9") || src[pos] === ".")) {
      if (src[pos] === ".") dots += 1;
      pos += 1;
    }
    if (pos === start || dots > 1) throw new Error("Expressão inválida.");
    return Number(src.slice(start, pos));
  };
  const res = parseExpr();
  if (pos !== src.length || !Number.isFinite(res)) throw new Error("Expressão inválida.");
  return Number.isInteger(res) ? String(res) : res.toLocaleString("pt-BR", { maximumFractionDigits: 6 });
}

export function rollDice(arg = ""): string {
  const clean = arg.trim().toLowerCase();
  let count = 1;
  let sides = 6;
  let bonus = 0;
  if (clean) {
    const m = clean.match(/^(\d{0,2})d(\d{1,4})([+-]\d{1,4})?$/);
    if (m) {
      count = Math.max(1, Math.min(20, Number(m[1] || 1)));
      sides = Math.max(2, Math.min(1000, Number(m[2])));
      bonus = m[3] ? Number(m[3]) : 0;
    } else if (/^\d{1,4}$/.test(clean)) {
      sides = Math.max(2, Math.min(1000, Number(clean)));
    } else {
      return "🎲 Use assim: !dado, !dado 20 ou !dado 2d20+3.";
    }
  }
  const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
  const total = rolls.reduce((a, b) => a + b, 0) + bonus;
  const label = `${count}d${sides}${bonus ? (bonus > 0 ? `+${bonus}` : bonus) : ""}`;
  return count === 1 && !bonus
    ? `🎲 *${label}:* saiu *${total}*!`
    : `🎲 *${label}:* [${rolls.join(", ")}]${bonus ? ` ${bonus > 0 ? "+" : ""}${bonus}` : ""} = *${total}*`;
}

export function parseReminderDelay(token: string): number | null {
  const clean = token.trim().toLowerCase();
  const re = /(\d{1,3})\s*(s|seg|m|min|h|d)/g;
  let total = 0;
  let matched = "";
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    matched += m[0];
    const n = Number(m[1]);
    const u = m[2];
    if (u === "s" || u === "seg") total += n * 1000;
    else if (u === "m" || u === "min") total += n * 60_000;
    else if (u === "h") total += n * 3_600_000;
    else if (u === "d") total += n * 86_400_000;
  }
  if (!total || matched.replace(/\s+/g, "") !== clean.replace(/\s+/g, "")) return null;
  if (total < 10_000 || total > 7 * 86_400_000) return null;
  return total;
}
