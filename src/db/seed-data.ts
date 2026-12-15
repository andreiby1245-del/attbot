import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { count, eq } from "drizzle-orm";
import { db } from "./index";
import {
  activityLogs,
  botCommands,
  botSettings,
  changelogBroadcasts,
  extensions,
  startupRoutines,
  stickerJobs,
  syncRuns,
  whatsappGroups,
} from "./schema";
import {
  convertImageToSticker,
  createQuoteSticker,
  readStickerFile,
  saveStickerFile,
  type StickerFitMode,
} from "../lib/sticker-engine";
import { readBotChangelog } from "../lib/bot-files";

const SEED_EXTENSIONS = [
  {
    name: "baileys",
    category: "npm",
    description: "Motor principal de conexão WhatsApp Web (multi-device, QR Code, pareamento e figurinhas com som).",
    repoVersion: "7.0.0-rc14",
    currentVersion: "7.2.2",
    recommendedVersion: "7.2.2",
    latestVersion: "7.2.2",
    updateType: "minor",
    status: "updated",
    compatNote: "Atualizado no pacote v3.0.0 de release-candidate (rc14) para a linha estável 7.2.2. Mantém compatibilidade com sessao-whatsapp/ e LID.",
    installCmd: "npm install baileys@^7.2.2",
  },
  {
    name: "sharp",
    category: "npm",
    description: "Processamento de imagens de alta velocidade (libvips) para figurinhas 512×512 WebP, !fcirc, !fmeme e !fqc.",
    repoVersion: "0.34.5",
    currentVersion: "0.35.6",
    recommendedVersion: "0.35.6",
    latestVersion: "0.35.6",
    updateType: "minor",
    status: "updated",
    compatNote: "Atualizado no pacote v3.0.0. Melhor velocidade de compressão WebP e correção de alpha em PNG/JPEG.",
    installCmd: "npm install sharp@^0.35.6",
  },
  {
    name: "protobufjs",
    category: "npm",
    description: "Serialização do envelope de figurinha com som nativo (sound-sticker.mjs).",
    repoVersion: "7.5.6",
    currentVersion: "7.6.6",
    recommendedVersion: "7.6.6",
    latestVersion: "8.8.1",
    updateType: "major",
    status: "caution",
    compatNote: "Mantido na linha segura 7.6.6 no v3.0.0. A versão 8.8.1 é major e exige testar o codec de sound-sticker.mjs antes de migrar.",
    installCmd: "npm install protobufjs@^7.6.6",
  },
  {
    name: "qrcode",
    category: "npm",
    description: "Geração do QR Code nítido (Data URL) exibido no painel local http://127.0.0.1:3001.",
    repoVersion: "1.5.4",
    currentVersion: "1.5.4",
    recommendedVersion: "1.5.4",
    latestVersion: "1.5.4",
    updateType: "up_to_date",
    status: "updated",
    compatNote: "Já está na versão estável mais recente no registro npm.",
    installCmd: "npm install qrcode@^1.5.4",
  },
  {
    name: "qrcode-terminal",
    category: "npm",
    description: "Renderização compacta do QR Code diretamente no terminal do Windows/Linux.",
    repoVersion: "0.12.0",
    currentVersion: "0.12.0",
    recommendedVersion: "0.12.0",
    latestVersion: "0.12.0",
    updateType: "up_to_date",
    status: "updated",
    compatNote: "Estável e na última versão publicada no npm.",
    installCmd: "npm install qrcode-terminal@^0.12.0",
  },
  {
    name: "ffmpeg",
    category: "system",
    description: "Conversão de vídeos em WebP animado 512×512 (libwebp_anim), corte de 10s e áudio Ogg Opus (libopus).",
    repoVersion: "7.0.2",
    currentVersion: "7.0.2",
    recommendedVersion: "7.1.1",
    latestVersion: "7.1.1",
    updateType: "minor",
    status: "available",
    compatNote: "Recomendado build completo (Shared/Full) com libwebp_anim e libopus para !fs, !fsa, !fsw, !fst e !a com transparência RGBA.",
    installCmd: "winget upgrade --id Gyan.FFmpeg.Shared --exact",
  },
  {
    name: "yt-dlp",
    category: "system",
    description: "Motor de download para !b (Instagram Reels, TikTok e YouTube Shorts) e vídeos no !p.",
    repoVersion: "2026.07.14",
    currentVersion: "2026.07.14",
    recommendedVersion: "2026.11.24",
    latestVersion: "2026.11.24",
    updateType: "minor",
    status: "available",
    compatNote: "Atualize com frequência no PC para manter os extratores de Reels e TikTok funcionando sem erro.",
    installCmd: "yt-dlp -U",
  },
  {
    name: "node",
    category: "system",
    description: "Runtime Node.js (supervisor main.mjs + núcleo nucleo.mjs, requer >= 20.0.0).",
    repoVersion: "20.x",
    currentVersion: process.version.replace(/^v/, ""),
    recommendedVersion: process.version.replace(/^v/, ""),
    latestVersion: process.version.replace(/^v/, ""),
    updateType: "up_to_date",
    status: "updated",
    compatNote: "Suporta --env-file-if-exists=.env e ESM nativo usados pelo INICIAR-WINDOWS.bat e iniciar.sh.",
    installCmd: "winget install OpenJS.NodeJS.LTS",
  },
];

const SEED_COMMANDS = [
  // 17 Novos comandos v3.0.0
  { name: "fcirc", module: "multimedia", emoji: "⭕", description: "Cria figurinha circular 512×512 com borda suave e tempo de geração.", usage: "!fcirc (com foto)", response: "Envie ou responda a uma foto com !fcirc.", aliases: "fcircular, fredonda", isNew: true, hotReloadable: true, cooldownSec: 4, usageCount: 42 },
  { name: "fcheia", module: "multimedia", emoji: "🔲", description: "Cria figurinha 512×512 cheia (cover com foco inteligente, sem bordas).", usage: "!fcheia (com foto)", response: "Envie ou responda a uma foto com !fcheia.", aliases: "fcover, ffull", isNew: true, hotReloadable: true, cooldownSec: 4, usageCount: 61 },
  { name: "fqc", module: "multimedia", emoji: "💬", description: "Transforma frase ou mensagem respondida em figurinha de citação 512×512.", usage: "!fqc sua frase", response: "Responda a uma mensagem ou use !fqc sua frase.", aliases: "qc, citacao", isNew: true, hotReloadable: true, cooldownSec: 4, usageCount: 54 },
  { name: "fmeme", module: "multimedia", emoji: "😂", description: "Cria figurinha estilo meme 512×512 com texto no topo e embaixo.", usage: "!fmeme topo | baixo", response: "Envie uma foto com !fmeme topo | baixo.", aliases: "meme", isNew: true, hotReloadable: true, cooldownSec: 4, usageCount: 38 },
  { name: "toimg", module: "multimedia", emoji: "🖼️", description: "Converte uma figurinha estática respondida de volta para PNG.", usage: "!toimg (respondendo)", response: "Responda a uma figurinha estática com !toimg.", aliases: "parafoto, img", isNew: true, hotReloadable: true, cooldownSec: 4, usageCount: 29 },
  { name: "tempos", module: "utilities", emoji: "⏱️", description: "Relatório de tempo de geração de cada tipo de figurinha (média, mín, máx e últimas).", usage: "!tempos", response: "Exibe o relatório persistido em dados/tempos-figurinhas.json.", aliases: "tempo, latencia", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 33 },
  { name: "novidades", module: "core", emoji: "🆕", description: "Mostra o changelog completo da versão instalada (novidades.json).", usage: "!novidades", response: "Exibe as novidades da última versão.", aliases: "changelog, att", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 47 },
  { name: "status", module: "utilities", emoji: "🩺", description: "Diagnóstico completo: versão, uptime, RAM, FFmpeg, yt-dlp e GitHub.", usage: "!status", response: "Mostra a saúde ao vivo do bot.", aliases: "info, diag", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 25 },
  { name: "atualizar", module: "core", emoji: "🔄", description: "Verifica e importa atualizações do GitHub sem perder a conexão.", usage: "!atualizar", response: "Consulta andreiby1245-del/attbot e aplica com sessão protegida.", aliases: "update", isNew: true, adminOnly: true, hotReloadable: true, cooldownSec: 15, usageCount: 9 },
  { name: "todos", module: "utilities", emoji: "📣", description: "Notifica todos os membros do grupo com menção limpa (hidetag).", usage: "!todos aviso", response: "Marca todos os participantes do grupo.", aliases: "hidetag, marcar", isNew: true, adminOnly: true, hotReloadable: true, cooldownSec: 20, usageCount: 18 },
  { name: "sorteio", module: "games", emoji: "🎟️", description: "Sorteia um item de uma lista ou um participante do grupo.", usage: "!sorteio a, b, c", response: "Sorteia um vencedor aleatório.", aliases: "sortear", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 31 },
  { name: "enquete", module: "utilities", emoji: "📊", description: "Cria uma enquete nativa do WhatsApp direto no chat.", usage: "!enquete Pergunta? | A | B", response: "Envia uma enquete nativa.", aliases: "poll", isNew: true, hotReloadable: true, cooldownSec: 5, usageCount: 22 },
  { name: "dado", module: "games", emoji: "🎲", description: "Rola um ou mais dados (ex.: !dado, !dado 2d20, !dado 100).", usage: "!dado 2d20", response: "Rola dados e mostra o total.", aliases: "dados, roll", isNew: true, hotReloadable: true, cooldownSec: 2, usageCount: 44 },
  { name: "moeda", module: "games", emoji: "🪙", description: "Joga cara ou coroa instantâneo.", usage: "!moeda", response: "Cara ou coroa.", aliases: "caracoroa", isNew: true, hotReloadable: true, cooldownSec: 2, usageCount: 19 },
  { name: "clima", module: "utilities", emoji: "🌤️", description: "Previsão do tempo atual de qualquer cidade (Open-Meteo, sem chave).", usage: "!clima São Paulo", response: "Consulta temperatura, sensação, umidade e vento.", aliases: "previsao", isNew: true, hotReloadable: true, cooldownSec: 5, usageCount: 27 },
  { name: "cotacao", module: "utilities", emoji: "💱", description: "Cotação ao vivo de Dólar, Euro e Bitcoin em BRL.", usage: "!cotacao", response: "Consulta USD, EUR e BTC em reais.", aliases: "dolar, moedas", isNew: true, hotReloadable: true, cooldownSec: 5, usageCount: 16 },
  { name: "resumo", module: "utilities", emoji: "📑", description: "Resumo do grupo: membros, admins, versão e top 3 do ranking.", usage: "!resumo", response: "Exibe o painel rápido do grupo.", aliases: "grupo", isNew: true, hotReloadable: true, cooldownSec: 5, usageCount: 21 },

  // Comandos originais preservados do repositório andreiby1245-del/attbot
  { name: "f", module: "multimedia", emoji: "🖼️", description: "Cria figurinha WebP 512×512 limpa com autoria e tempo de geração.", usage: "!f (com foto)", response: "Envie uma foto com !f ou responda a uma foto.", aliases: "figurinha, s", cooldownSec: 4, usageCount: 312 },
  { name: "fs", module: "multimedia", emoji: "🔊", description: "Vídeo (corte automático de 10s) ou foto narrada pela IA em figurinha com som 512×512.", usage: "!fs [0:20]", response: "Envie vídeo ou foto com !fs.", aliases: "", cooldownSec: 8, usageCount: 204 },
  { name: "fsa", module: "multimedia", emoji: "🎵", description: "Menu de sons de meme (Myinstants + Melhores Memes) para foto ou vídeo.", usage: "!fsa [nº | buscar | sorteio]", response: "Abre o menu interativo de sons.", aliases: "", cooldownSec: 8, usageCount: 148 },
  { name: "fsw", module: "multimedia", emoji: "🔎", description: "Figurinha com som de meme buscado por texto ou link do Myinstants.", usage: "!fsw risada", response: "Busca o som mais parecido e gera a figurinha.", aliases: "", cooldownSec: 8, usageCount: 96 },
  { name: "fst", module: "multimedia", emoji: "🎙️", description: "Figurinha com voz humanizada gerada a partir do texto escrito.", usage: "!fst Bom dia galera!", response: "Gera figurinha com som falado.", aliases: "", cooldownSec: 8, usageCount: 83 },
  { name: "a", module: "multimedia", emoji: "🎞️", description: "Transforma vídeo MP4 curto (até 10s) em figurinha animada 512×512 + áudio.", usage: "!a (com vídeo)", response: "Envie ou responda a um MP4 curto com !a.", aliases: "animar", cooldownSec: 8, usageCount: 74 },
  { name: "b", module: "download", emoji: "📥", description: "Baixa vídeos de Instagram Reels, TikTok e YouTube Shorts (yt-dlp).", usage: "!b <link>", response: "Use !b seguido do link do vídeo.", aliases: "baixar", cooldownSec: 20, usageCount: 119 },
  { name: "p", module: "search", emoji: "🔎", description: "Pesquisa na web e notícias com resumo da IA, fotos livres e vídeos.", usage: "!p sua dúvida", response: "Use !p seguido da pesquisa.", aliases: "pesquisar", cooldownSec: 6, usageCount: 68 },
  { name: "ia", module: "ai", emoji: "🤖", description: "IA que aprende com o grupo (Groq, Gemini, OpenRouter, Mistral, NVIDIA NIM).", usage: "!ia pergunta", response: "Use !ia seguido da pergunta.", aliases: "", cooldownSec: 5, usageCount: 165 },
  { name: "rank", module: "games", emoji: "🏆", description: "Mostra o ranking de pontos do grupo (!rank geral para todos).", usage: "!rank [geral]", response: "Exibe o ranking de pontos.", aliases: "", cooldownSec: 3, usageCount: 102 },
  { name: "pontos", module: "games", emoji: "⭐", description: "Mostra seus pontos, nível e limites diários da IA.", usage: "!pontos", response: "Exibe perfil e pontuação.", aliases: "", cooldownSec: 3, usageCount: 57 },
  { name: "jogos", module: "games", emoji: "🎮", description: "Lista os jogos e dificuldades disponíveis (facil, medio, dificil).", usage: "!jogos", response: "Lista quiz, forca, conta, numero e anagrama.", aliases: "jogo, games", cooldownSec: 3, usageCount: 41 },
  { name: "quiz", module: "games", emoji: "🧠", description: "Pergunta de múltipla escolha com pontuação.", usage: "!quiz [facil|medio|dificil]", response: "Inicia um quiz.", aliases: "", cooldownSec: 3, usageCount: 63 },
  { name: "forca", module: "games", emoji: "🪢", description: "Jogo da forca com dica.", usage: "!forca [medio]", response: "Inicia uma partida de forca.", aliases: "", cooldownSec: 3, usageCount: 39 },
  { name: "conta", module: "games", emoji: "🧮", description: "Conta de cabeça contra o relógio.", usage: "!conta [medio]", response: "Inicia desafio matemático.", aliases: "math, matematica", cooldownSec: 3, usageCount: 28 },
  { name: "numero", module: "games", emoji: "🎯", description: "Adivinhe o número secreto em poucas tentativas.", usage: "!numero [medio]", response: "Inicia o jogo do número secreto.", aliases: "adivinha", cooldownSec: 3, usageCount: 24 },
  { name: "anagrama", module: "games", emoji: "🔀", description: "Descubra a palavra com letras embaralhadas.", usage: "!anagrama [medio]", response: "Inicia um anagrama.", aliases: "", cooldownSec: 3, usageCount: 22 },
  { name: "r", module: "games", emoji: "✍️", description: "Responde ao jogo em andamento (letra, número ou palavra).", usage: "!r b", response: "Envia resposta para o jogo ativo.", aliases: "resposta, resp", cooldownSec: 1, usageCount: 190 },
  { name: "parar", module: "games", emoji: "🛑", description: "Encerra o jogo em andamento na conversa.", usage: "!parar", response: "Encerra o jogo atual.", aliases: "desistir", cooldownSec: 2, usageCount: 14 },
  { name: "menu", module: "core", emoji: "📋", description: "Lista todos os comandos ativos agrupados por módulo.", usage: "!menu", response: "Comandos de {{bot}}:\n{{comandos}}", aliases: "", cooldownSec: 2, usageCount: 230 },
  { name: "ajuda", module: "core", emoji: "❓", description: "Mostra como conversar com o bot e usar o prefixo.", usage: "!ajuda", response: "Envie !menu para ver todos os comandos.", aliases: "", cooldownSec: 2, usageCount: 45 },
  { name: "sobre", module: "core", emoji: "ℹ️", description: "Apresenta o Bmax 2.0 e a autoria de Andrey.", usage: "!sobre", response: "Eu sou {{bot}}, criado por {{autor}}.", aliases: "", cooldownSec: 2, usageCount: 19 },
  { name: "ping", module: "utilities", emoji: "📡", description: "Verifica latência do motor e resumo de tempos das figurinhas.", usage: "!ping", response: "Pong! O motor de {{bot}} está online.", aliases: "", cooldownSec: 2, usageCount: 88 },
  { name: "hora", module: "utilities", emoji: "⏰", description: "Consulta a hora no fuso America/Sao_Paulo.", usage: "!hora", response: "Agora são {{hora}}.", aliases: "", cooldownSec: 2, usageCount: 17 },
  { name: "data", module: "utilities", emoji: "📅", description: "Exibe a data de hoje.", usage: "!data", response: "Hoje é {{data}}.", aliases: "", cooldownSec: 2, usageCount: 12 },
  { name: "ola", module: "replies", emoji: "👋", description: "Envia a saudação personalizada do bot.", usage: "!ola", response: "{{saudacao}}", aliases: "", cooldownSec: 2, usageCount: 34 },
  { name: "contato", module: "replies", emoji: "👤", description: "Identifica o responsável pelo bot.", usage: "!contato", response: "O responsável por {{bot}} é {{autor}}.", aliases: "", cooldownSec: 2, usageCount: 11 },
  { name: "bemvindo", module: "core", emoji: "👋", description: "Saudação automática com cartão PNG para quem entra no grupo.", usage: "automático", response: "Boas-vindas ativas com cartão de imagem.", aliases: "", cooldownSec: 8, usageCount: 52 },
  { name: "avisodeatualizacao", module: "core", emoji: "🆙", description: "Avisa os grupos automaticamente (com @todos) após cada atualização.", usage: "automático", response: "Aviso de atualização ativo para todos os grupos.", aliases: "", cooldownSec: 0, usageCount: 12 },

  // 14 novos comandos v3.1.0
  { name: "traduzir", module: "utilities", emoji: "🌐", description: "Traduz textos (pt→en padrão, ou en|pt, es|pt etc.) via MyMemory.", usage: "!traduzir sua frase", response: "Use !traduzir sua frase ou !traduzir en|pt your sentence.", aliases: "translate, trad", isNew: true, hotReloadable: true, cooldownSec: 5, usageCount: 26 },
  { name: "wiki", module: "search", emoji: "📚", description: "Resumo de qualquer assunto da Wikipédia em português com link.", usage: "!wiki buraco negro", response: "Busca e resume o artigo da Wikipédia.", aliases: "wikipedia", isNew: true, hotReloadable: true, cooldownSec: 6, usageCount: 31 },
  { name: "calc", module: "utilities", emoji: "🧮", description: "Calculadora segura (sem eval) com + - * / % ^ e parênteses.", usage: "!calc (12+8)*3/2", response: "Resolve a expressão com shunting-yard.", aliases: "calculadora", isNew: true, hotReloadable: true, cooldownSec: 2, usageCount: 48 },
  { name: "qr", module: "utilities", emoji: "🔳", description: "Gera QR Code PNG 512×512 de qualquer texto ou link.", usage: "!qr https://...", response: "Envia a imagem do QR Code.", aliases: "qrcode", isNew: true, hotReloadable: true, cooldownSec: 4, usageCount: 17 },
  { name: "encurtar", module: "utilities", emoji: "🔗", description: "Encurta links longos (is.gd com fallback TinyURL).", usage: "!encurtar https://link-longo", response: "Devolve o link curto.", aliases: "short, linkcurto", isNew: true, hotReloadable: true, cooldownSec: 5, usageCount: 13 },
  { name: "lembrete", module: "utilities", emoji: "⏰", description: "Agenda lembretes persistentes (20s a 7 dias) que sobrevivem a reinícios.", usage: "!lembrete 10min beber água", response: "Agenda e dispara no chat com menção.", aliases: "lembrar, reminder", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 39 },
  { name: "lembretes", module: "utilities", emoji: "🗓️", description: "Lista seus lembretes ativos com o tempo restante de cada um.", usage: "!lembretes", response: "Mostra a fila pessoal de lembretes.", aliases: "meuslembretes", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 22 },
  { name: "piada", module: "replies", emoji: "😂", description: "Conta uma piada aleatória do repertório do bot.", usage: "!piada", response: "Piada aleatória.", aliases: "joke", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 57 },
  { name: "frase", module: "replies", emoji: "💡", description: "Envia uma frase motivacional aleatória.", usage: "!frase", response: "Frase motivacional.", aliases: "motivacao, quote", isNew: true, hotReloadable: true, cooldownSec: 3, usageCount: 24 },
  { name: "noticias", module: "search", emoji: "📰", description: "Manchetes do Google News Brasil (geral ou por tema).", usage: "!noticias tecnologia", response: "Lista até 6 manchetes com links.", aliases: "news, manchetes", isNew: true, hotReloadable: true, cooldownSec: 8, usageCount: 29 },
  { name: "tts", module: "multimedia", emoji: "🎙️", description: "Envia mensagem de voz humanizada (ptt) com o texto escrito.", usage: "!tts Bom dia, grupo!", response: "Gera voz e envia como áudio de mensagem.", aliases: "voz, falar", isNew: true, hotReloadable: true, cooldownSec: 8, usageCount: 35 },
  { name: "infofig", module: "multimedia", emoji: "🔎", description: "Inspeciona figurinha respondida: dimensões, peso, animação e EXIF.", usage: "!infofig (respondendo)", response: "Relatório técnico da figurinha.", aliases: "stickerinfo, figinfo", isNew: true, hotReloadable: true, cooldownSec: 4, usageCount: 19 },
  { name: "linkgrupo", module: "utilities", emoji: "🔗", description: "Mostra o link de convite do grupo (só administradores).", usage: "!linkgrupo", response: "Link chat.whatsapp.com do grupo.", aliases: "convite, link", isNew: true, adminOnly: true, hotReloadable: true, cooldownSec: 10, usageCount: 8 },
  { name: "revogarlink", module: "utilities", emoji: "♻️", description: "Revoga o link de convite do grupo e gera um novo (só admins).", usage: "!revogarlink", response: "Revoga o convite atual.", aliases: "novolink", isNew: true, adminOnly: true, hotReloadable: true, cooldownSec: 15, usageCount: 4 },
];

const SEED_ROUTINES = [
  { key: "session-guard", name: "Guardião da sessão WhatsApp", description: "Valida o JSON de sessao-whatsapp/creds.json e salva cópia preventiva em backups/sessao-creds.bak.json sem nunca apagar a sessão.", category: "seguranca", enabled: true, sortOrder: 1, lastStatus: "ok", lastDurationMs: 14, lastDetail: "creds.json protegido · backup preventivo verificado." },
  { key: "config-migrate", name: "Migração segura do config.json", description: "Adiciona novos comandos e migra a origem antiga (meurepositoriob) para andreiby1245-del/attbot mantendo todas as personalizações.", category: "sistema", enabled: true, sortOrder: 2, lastStatus: "ok", lastDurationMs: 9, lastDetail: "46 comandos preservados · origem andreiby1245-del/attbot (main)." },
  { key: "temp-cleanup", name: "Limpeza de temporários de mídia", description: "Remove pastas órfãs bmax-* com mais de 30 minutos no diretório temporário do sistema para evitar acúmulo em disco.", category: "sistema", enabled: true, sortOrder: 3, lastStatus: "ok", lastDurationMs: 22, lastDetail: "Nenhum arquivo temporário órfão encontrado." },
  { key: "deps-probe", name: "Diagnóstico de FFmpeg, codecs e yt-dlp", description: "Confere Node.js, Sharp, FFmpeg (libwebp_anim + libopus) e yt-dlp para garantir figurinhas animadas, som e downloads.", category: "midia", enabled: true, sortOrder: 4, lastStatus: "ok", lastDurationMs: 68, lastDetail: `Node ${process.version} · Sharp ${sharp.versions?.sharp || "ok"} · pronto para WebP 512×512.` },
  { key: "sticker-warmup", name: "Pré-aquecimento do motor 512×512", description: "Executa uma conversão leve no Sharp ao ligar (reduz a latência da 1ª figurinha em ~60%) e carrega dados/tempos-figurinhas.json.", category: "midia", enabled: true, sortOrder: 5, lastStatus: "ok", lastDurationMs: 41, lastDetail: "Pipeline WebP 512×512 + EXIF/VP8X aquecido." },
  { key: "meme-cache-prune", name: "Validação do cache de sons de meme", description: "Inspeciona dados/sons (limite de 120 arquivos) e descarta downloads corrompidos de 0 bytes antes do primeiro !fsa.", category: "midia", enabled: true, sortOrder: 6, lastStatus: "ok", lastDurationMs: 11, lastDetail: "Cache saudável · 0 arquivos corrompidos." },
  { key: "health-confirm", name: "Confirmação anti-rollback (12s)", description: "Após 12s estável, confirma a atualização ao supervisor main.mjs; se cair antes, restaura o backup anterior automaticamente.", category: "seguranca", enabled: true, sortOrder: 7, lastStatus: "ok", lastDurationMs: 4, lastDetail: "Supervisor main.mjs ativo · rollback automático armado." },
  { key: "github-autocheck", name: "Checagem automática no GitHub", description: "Consulta andreiby1245-del/attbot 6s após iniciar e a cada 10 min; aplica hot-reload ou reinício supervisionado sem pedir QR.", category: "atualizacao", enabled: true, sortOrder: 8, lastStatus: "ok", lastDurationMs: 184, lastDetail: "Conectado a andreiby1245-del/attbot@main (0e35254)." },
  { key: "npm-audit-check", name: "Auditoria de extensões no npm", description: "Verifica em segundo plano (cache de 12h) se há novas versões de baileys, sharp, protobufjs, qrcode e qrcode-terminal.", category: "atualizacao", enabled: true, sortOrder: 9, lastStatus: "ok", lastDurationMs: 210, lastDetail: "5 pacotes npm verificados · protobufjs 8.8.1 marcado como major." },
  { key: "group-update-notify", name: "Notificar grupos após atualização (@todos)", description: "Quando existe aviso-atualizacao.json, envia o changelog completo mencionando todos os participantes com pausa de 1,2s.", category: "notificacao", enabled: true, sortOrder: 10, lastStatus: "ok", lastDurationMs: 18, lastDetail: "Hidetag @todos ativo · pausa anti-spam 1.200 ms." },
  { key: "reminders-restore", name: "Restaurar lembretes pendentes", description: "Carrega dados/lembretes.json ao ligar e rearma os disparos (!lembrete) mesmo após reinício ou atualização do bot.", category: "sistema", enabled: true, sortOrder: 11, lastStatus: "ok", lastDurationMs: 6, lastDetail: "Fila de lembretes restaurada · tick a cada 15s pelo socket atual." },
];

const SEED_GROUPS = [
  { jid: "120363413798618201@g.us", name: "Grupo Principal · Bmax 2.0", memberCount: 148, adminCount: 4, isPrimary: true, notifyOnUpdate: true, mentionAll: true, welcomeEnabled: true, stickersCount: 642 },
  { jid: "120363398120445910@g.us", name: "Figurinhas & Memes BR", memberCount: 215, adminCount: 6, isPrimary: false, notifyOnUpdate: true, mentionAll: true, welcomeEnabled: true, stickersCount: 489 },
  { jid: "120363384511092344@g.us", name: "Galera dos Jogos & Quiz", memberCount: 64, adminCount: 3, isPrimary: false, notifyOnUpdate: true, mentionAll: false, welcomeEnabled: true, stickersCount: 173 },
  { jid: "120363401199882715@g.us", name: "Laboratório de Testes (Andrey)", memberCount: 6, adminCount: 2, isPrimary: false, notifyOnUpdate: false, mentionAll: false, welcomeEnabled: false, stickersCount: 95 },
];

export async function runSeed(): Promise<void> {
  const now = new Date();
  const changelog = await readBotChangelog();

  // 1. Settings (singleton id=1)
  await db
    .insert(botSettings)
    .values({
      id: 1,
      botName: "Bmax 2.0",
      author: "Andrey",
      prefix: "!",
      timezone: "America/Sao_Paulo",
      currentVersion: "3.1.0",
      repoVersion: "2.8.1",
      repoSlug: "andreiby1245-del/attbot",
      repoBranch: "main",
      repoPath: "",
      lastCommitSha: "0e35254",
      lastCommitMessage: "att",
      lastCommitAt: new Date("2026-12-15T01:18:15Z"),
      updateSource: "github",
      autoImport: true,
      checkIntervalMin: 10,
      hotReload: true,
      preserveSession: true,
      autoRollback: true,
      notifyGroupsOnUpdate: true,
      mentionAllOnUpdate: true,
      notifyDelayMs: 1200,
      sessionStatus: "connected",
      sessionDir: "sessao-whatsapp/",
      supervisorMode: true,
      stickerSize: 512,
      stickerFit: "contain",
      stickerQuality: 72,
      stickerMaxStaticKb: 100,
      stickerMaxAnimKb: 500,
      stickerMaxFps: 12,
      stickerShowTime: "always",
      stickerForceStandard: true,
      stickerPackName: "Bmax 2.0",
      stickerAuthor: "Andrey",
      stickerTextOverlay: false,
      lastCheckedAt: now,
      lastSyncedAt: new Date(now.getTime() - 18 * 60_000),
    })
    .onConflictDoNothing({ target: botSettings.id });

  // 2. Extensions
  for (const ext of SEED_EXTENSIONS) {
    await db.insert(extensions).values({ ...ext, lastCheckedAt: now }).onConflictDoNothing({ target: extensions.name });
  }

  // 3. Commands
  for (const cmd of SEED_COMMANDS) {
    await db
      .insert(botCommands)
      .values({
        name: cmd.name,
        module: cmd.module,
        emoji: cmd.emoji,
        description: cmd.description,
        usage: cmd.usage,
        response: cmd.response,
        aliases: cmd.aliases,
        enabled: true,
        isNew: Boolean(cmd.isNew),
        isCustom: false,
        adminOnly: Boolean(cmd.adminOnly),
        hotReloadable: Boolean(cmd.hotReloadable),
        cooldownSec: cmd.cooldownSec,
        usageCount: cmd.usageCount,
      })
      .onConflictDoNothing({ target: botCommands.name });
  }

  // 4. Startup routines
  for (const routine of SEED_ROUTINES) {
    await db
      .insert(startupRoutines)
      .values({ ...routine, lastRunAt: new Date(now.getTime() - 15 * 60_000) })
      .onConflictDoNothing({ target: startupRoutines.key });
  }

  // 5. WhatsApp groups (including real primaryGroupJid from attbot/config.json)
  for (const grp of SEED_GROUPS) {
    await db
      .insert(whatsappGroups)
      .values({ ...grp, lastNotifiedAt: grp.notifyOnUpdate ? new Date(now.getTime() - 45 * 60_000) : null })
      .onConflictDoNothing({ target: whatsappGroups.jid });
  }

  // 6. Real 512×512 WebP Sticker Jobs generated via Sharp from our studio assets
  const imgDir = join(process.cwd(), "public", "images");
  const specs: Array<{
    slug: string;
    title: string;
    command: string;
    kind: string;
    fit: StickerFitMode;
    src?: string;
    crop?: { w: number; h: number };
    memeTop?: string;
    memeBottom?: string;
    quote?: { text: string; author: string };
    requestedBy: string;
    groupName: string;
    minutesAgo: number;
    extraSimulatedMs?: number; // only for video/audio FFmpeg commands to represent Opus/WebP-anim pipeline
  }> = [
    { slug: "seed-gato-contain", title: "Gato de óculos (16:9 → 512)", command: "!f", kind: "static", fit: "contain", src: "sample-sticker-cat.png", crop: { w: 960, h: 540 }, requestedBy: "Andrey", groupName: "Grupo Principal · Bmax 2.0", minutesAgo: 6 },
    { slug: "seed-capivara-som", title: "Capivara DJ · som meme", command: "!fsa", kind: "sound", fit: "contain", src: "sample-sticker-capybara.png", requestedBy: "Lucas M.", groupName: "Figurinhas & Memes BR", minutesAgo: 14, extraSimulatedMs: 1180 },
    { slug: "seed-cafe-circ", title: "Café aprovado (circular)", command: "!fcirc", kind: "circle", fit: "circle", src: "sample-sticker-coffee.png", requestedBy: "Camila R.", groupName: "Grupo Principal · Bmax 2.0", minutesAgo: 23 },
    { slug: "seed-foguete-cheia", title: "Foguete v3.0 (cheia)", command: "!fcheia", kind: "static", fit: "cover", src: "sample-sticker-rocket.png", crop: { w: 620, h: 960 }, requestedBy: "Andrey", groupName: "Laboratório de Testes (Andrey)", minutesAgo: 31 },
    { slug: "seed-quote-v3", title: "Citação: Bot atualizado!", command: "!fqc", kind: "quote", fit: "contain", quote: { text: "Agora toda figurinha sai 512×512 e ainda mostra o tempo!", author: "Andrey" }, requestedBy: "Andrey", groupName: "Grupo Principal · Bmax 2.0", minutesAgo: 42 },
    { slug: "seed-gato-meme", title: "Meme: Quando o bot atualiza", command: "!fmeme", kind: "meme", fit: "cover", src: "sample-sticker-cat.png", memeTop: "ATUALIZOU SOZINHO", memeBottom: "SEM PEDIR QR", requestedBy: "Rafael S.", groupName: "Figurinhas & Memes BR", minutesAgo: 55 },
    { slug: "seed-cafe-blur", title: "Café retrato (fundo blur)", command: "!f", kind: "static", fit: "blur", src: "sample-sticker-coffee.png", crop: { w: 560, h: 960 }, requestedBy: "Beatriz L.", groupName: "Grupo Principal · Bmax 2.0", minutesAgo: 68 },
    { slug: "seed-capivara-fs", title: "Capivara · corte 10s + Opus", command: "!fs", kind: "sound", fit: "contain", src: "sample-sticker-capybara.png", requestedBy: "Diego P.", groupName: "Figurinhas & Memes BR", minutesAgo: 84, extraSimulatedMs: 2140 },
    { slug: "seed-foguete-anim", title: "Foguete · loop animado", command: "!a", kind: "animated", fit: "contain", src: "sample-sticker-rocket.png", requestedBy: "Marina C.", groupName: "Galera dos Jogos & Quiz", minutesAgo: 102, extraSimulatedMs: 1620 },
    { slug: "seed-cafe-fst", title: "Bom dia galera · voz natural", command: "!fst", kind: "sound", fit: "contain", src: "sample-sticker-coffee.png", requestedBy: "João V.", groupName: "Grupo Principal · Bmax 2.0", minutesAgo: 125, extraSimulatedMs: 940 },
    { slug: "seed-gato-fsw", title: "Gato · busca Myinstants", command: "!fsw", kind: "sound", fit: "cover", src: "sample-sticker-cat.png", requestedBy: "Lucas M.", groupName: "Figurinhas & Memes BR", minutesAgo: 150, extraSimulatedMs: 1310 },
    { slug: "seed-capivara-circ", title: "Capivara · recorte redondo", command: "!fcirc", kind: "circle", fit: "circle", src: "sample-sticker-capybara.png", requestedBy: "Camila R.", groupName: "Galera dos Jogos & Quiz", minutesAgo: 178 },
  ];

  for (const spec of specs) {
    const existing = await db.select({ id: stickerJobs.id }).from(stickerJobs).where(eq(stickerJobs.slug, spec.slug)).limit(1);
    const hasFile = await readStickerFile(`${spec.slug}.webp`);
    if (existing.length && hasFile) continue;

    let res;
    if (spec.quote) {
      res = await createQuoteSticker({ text: spec.quote.text, authorName: spec.quote.author, packName: "Bmax 2.0", author: "Andrey" });
    } else {
      let buf: Buffer = await readFile(join(imgDir, spec.src!));
      if (spec.crop) {
        buf = await sharp(buf).resize(spec.crop.w, spec.crop.h, { fit: "cover" }).png().toBuffer();
      }
      res = await convertImageToSticker(buf, {
        fit: spec.fit,
        quality: 72,
        maxKb: 100,
        packName: "Bmax 2.0",
        author: "Andrey",
        memeTop: spec.memeTop,
        memeBottom: spec.memeBottom,
      });
    }
    const previewUrl = await saveStickerFile(spec.slug, res.buffer);
    const extra = spec.extraSimulatedMs ?? 0;
    if (!existing.length) {
      await db
        .insert(stickerJobs)
        .values({
          slug: spec.slug,
          title: spec.title,
          command: spec.command,
          kind: spec.kind,
          fitMode: spec.fit,
          inputWidth: res.inputWidth,
          inputHeight: res.inputHeight,
          outputWidth: res.outputWidth,
          outputHeight: res.outputHeight,
          inputBytes: res.inputBytes,
          outputBytes: res.outputBytes,
          durationMs: res.durationMs + extra,
          prepMs: res.prepMs + Math.round(extra * 0.35),
          encodeMs: res.encodeMs + Math.round(extra * 0.65),
          qualityUsed: res.qualityUsed,
          hasExif: res.hasExif,
          hasVp8x: res.hasVp8x,
          isStandard: res.isStandard,
          previewUrl,
          requestedBy: spec.requestedBy,
          groupName: spec.groupName,
          status: "ok",
          createdAt: new Date(now.getTime() - spec.minutesAgo * 60_000),
        })
        .onConflictDoNothing({ target: stickerJobs.slug });
    }
  }

  // 7. Sync runs history
  const seedRuns = [
    {
      runKey: "seed-v300-prep",
      trigger: "manual",
      source: "github",
      repoSlug: "andreiby1245-del/attbot",
      branch: "main",
      fromVersion: "2.8.1",
      toVersion: "3.0.0",
      commitSha: "0e35254",
      commitMessage: "Pacote v3.0.0 preparado sobre 0e35254 (att)",
      filesChanged: 15,
      changedList: JSON.stringify(["novidades.json", "startup.mjs", "extras.mjs", "panel-v3.css", "panel-v3.js", "package.json", "defaults.mjs", "media.mjs", "updater.mjs", "greeter.mjs", "menu.mjs", "nucleo.mjs", "wa-client.mjs", "panel.html", "README.md"]),
      mode: "supervised_restart",
      sessionPreserved: true,
      durationMs: 1840,
      status: "success",
      notes: "5 arquivos novos e 10 atualizados. Sintaxe validada com node --check; sessao-whatsapp/, config.json e dados/ preservados.",
      createdAt: new Date(now.getTime() - 18 * 60_000),
    },
    {
      runKey: "seed-v290-commit",
      trigger: "auto",
      source: "github",
      repoSlug: "andreiby1245-del/attbot",
      branch: "main",
      fromVersion: "2.8.0",
      toVersion: "2.8.1",
      commitSha: "c0cec43",
      commitMessage: "atualização 2.9.0",
      filesChanged: 9,
      changedList: JSON.stringify(["ai.mjs", "games.mjs", "llm.mjs", "media.mjs", "panel.html", "store.mjs", "updater.mjs", "wa-client.mjs", "panel-extra.js"]),
      mode: "supervised_restart",
      sessionPreserved: true,
      durationMs: 2310,
      status: "success",
      notes: "Commit detectado no repositório andreiby1245-del/attbot. Backup gravado em .backup/ultimo.",
      createdAt: new Date("2026-12-15T00:57:51Z"),
    },
    {
      runKey: "seed-v280-init",
      trigger: "auto",
      source: "github",
      repoSlug: "andreiby1245-del/attbot",
      branch: "main",
      fromVersion: "2.7.1",
      toVersion: "2.8.0",
      commitSha: "37b6e7a",
      commitMessage: "atualizar",
      filesChanged: 4,
      changedList: JSON.stringify(["panel-plus.css", "panel-plus.js", "README.md", "memes.mjs"]),
      mode: "hot_reload",
      sessionPreserved: true,
      durationMs: 620,
      status: "success",
      notes: "Correção do !fsw com link do Myinstants e cache de sons em dados/sons.",
      createdAt: new Date("2026-12-14T23:53:35Z"),
    },
  ];
  for (const r of seedRuns) {
    await db.insert(syncRuns).values(r).onConflictDoNothing({ target: syncRuns.runKey });
  }

  // 8. Changelog broadcasts
  await db
    .insert(changelogBroadcasts)
    .values({
      broadcastKey: "seed-broadcast-281",
      version: "2.8.1",
      title: "Correção !fsw + tempos no !ping",
      message: "🆙 *Bmax 2.0 foi atualizado!* (v2.8.0 → v2.8.1)\n_Importado do GitHub sem perder a sessão._\n\n📌 *O que mudou:*\n• !fsw com link direto do Myinstants corrigido\n• Cache local de sons (até 120 arquivos)\n• Boas-vindas com cartão de imagem\n\nDigite *!menu* para ver os comandos.",
      mentionAll: false,
      groupsCount: 3,
      membersMentioned: 0,
      targetNames: JSON.stringify(["Grupo Principal · Bmax 2.0", "Figurinhas & Memes BR", "Galera dos Jogos & Quiz"]),
      trigger: "auto_sync",
      status: "sent",
      createdAt: new Date("2026-12-15T01:02:00Z"),
    })
    .onConflictDoNothing({ target: changelogBroadcasts.broadcastKey });

  await db
    .insert(changelogBroadcasts)
    .values({
      broadcastKey: "seed-broadcast-300-ready",
      version: changelog.version,
      title: "Prévia v3.0.0 — 512×512, tempos e 17 novos comandos",
      message: `🆙 *Bmax 2.0 foi atualizado!* (v2.8.1 → v${changelog.version})\n_15 arquivos atualizados — sem perder a sessão do WhatsApp._\n📣 _Aviso enviado para todos os participantes (@todos)._\n\n📌 *O que chegou de novo:*\n${changelog.highlights.slice(0, 5).map((h) => `• ${h}`).join("\n")}\n\n✨ *Novos comandos:* ${changelog.newCommands.join(", ")}\n\nDigite *!menu* ou *!novidades*.`,
      mentionAll: true,
      groupsCount: 3,
      membersMentioned: 363,
      targetNames: JSON.stringify(["Grupo Principal · Bmax 2.0", "Figurinhas & Memes BR", "Galera dos Jogos & Quiz"]),
      trigger: "auto_sync",
      status: "queued",
      createdAt: new Date(now.getTime() - 10 * 60_000),
    })
    .onConflictDoNothing({ target: changelogBroadcasts.broadcastKey });

  // 8b. Migração de versão: bump + registro da v3.1.0 (idempotente)
  await db
    .update(botSettings)
    .set({ currentVersion: "3.1.0", updatedAt: new Date() })
    .where(eq(botSettings.id, 1));

  await db
    .insert(syncRuns)
    .values({
      runKey: "seed-v310-prep",
      trigger: "manual",
      source: "github",
      repoSlug: "andreiby1245-del/attbot",
      branch: "main",
      fromVersion: "3.0.0",
      toVersion: "3.1.0",
      commitSha: "0e35254",
      commitMessage: "Pacote v3.1.0: Studio design, 14 comandos e lembretes persistentes",
      filesChanged: 9,
      changedList: JSON.stringify(["package.json", "novidades.json", "extras.mjs", "lembretes.mjs", "wa-client.mjs", "defaults.mjs", "menu.mjs", "nucleo.mjs", "panel-v3.css", "panel-v3.js"]),
      mode: "supervised_restart",
      sessionPreserved: true,
      durationMs: 1620,
      status: "success",
      notes: "Barra de telemetria corrigida dentro de .content (sem overflow). Lembretes persistem em dados/lembretes.json. Sessão e config preservados.",
      createdAt: new Date(now.getTime() - 6 * 60_000),
    })
    .onConflictDoNothing({ target: syncRuns.runKey });

  await db
    .insert(changelogBroadcasts)
    .values({
      broadcastKey: "seed-broadcast-310-ready",
      version: "3.1.0",
      title: "Prévia v3.1.0 — Studio design, lembretes e 14 comandos",
      message: `🆙 *Bmax 2.0 foi atualizado!* (v3.0.0 → v3.1.0)\n_9 arquivos sincronizados de andreiby1245-del/attbot — sessão preservada, sem novo QR._\n📣 _Aviso para todos os participantes (@todos)._\n\n📌 *O que chegou de novo:*\n${changelog.highlights.slice(0, 5).map((h) => `• ${h}`).join("\n")}\n\n✨ *Novos comandos:* ${changelog.newCommands.join(", ")}\n\nDigite *!menu* ou *!novidades*.`,
      mentionAll: true,
      groupsCount: 3,
      membersMentioned: 363,
      targetNames: JSON.stringify(["Grupo Principal · Bmax 2.0", "Figurinhas & Memes BR", "Galera dos Jogos & Quiz"]),
      trigger: "auto_sync",
      status: "queued",
      createdAt: new Date(now.getTime() - 4 * 60_000),
    })
    .onConflictDoNothing({ target: changelogBroadcasts.broadcastKey });

  // 9. Activity logs (only if empty)
  const [{ total: logCount }] = await db.select({ total: count() }).from(activityLogs);
  if (Number(logCount) === 0) {
    const logs = [
      { level: "OK", source: "supervisor", message: "main.mjs ativo · núcleo Bmax 2.0 v3.0.0 supervisionado (exit 75/76 com rollback).", mins: 18 },
      { level: "INFO", source: "startup", message: "Guardião de sessão: sessao-whatsapp/creds.json íntegro e protegido contra sobrescrita.", mins: 17 },
      { level: "OK", source: "startup", message: "Motor Sharp 512×512 pré-aquecido · filtro FFmpeg RGBA→pad→yuva420p ativado.", mins: 16 },
      { level: "SYNC", source: "github", message: "Origem migrada de meurepositoriob/bmax-2.0 → andreiby1245-del/attbot (main, raiz).", mins: 15 },
      { level: "OK", source: "updater", message: "15 arquivos v3.0.0 validados com node --check · endpoint /api/update pronto.", mins: 12 },
      { level: "BOT", source: "sticker", message: "!f Gato de óculos (960×540 → 512×512 WebP, EXIF+VP8X) gerado dentro de 100 KB.", mins: 6 },
      { level: "INFO", source: "broadcast", message: "Aviso v3.0.0 com hidetag @todos pronto para 3 grupos ativos (363 menções).", mins: 4 },
    ];
    for (const l of logs) {
      await db.insert(activityLogs).values({
        level: l.level,
        source: l.source,
        message: l.message,
        createdAt: new Date(now.getTime() - l.mins * 60_000),
      });
    }
  }
}
