/**
 * Bmax 2.0 — montagem do !menu (v2.9.0).
 *
 * Agrupa os comandos ativos por módulo, com emoji e descrição curta, mantendo
 * tudo dentro do limite de uma mensagem do WhatsApp (~3800 caracteres).
 */

export const MODULE_ART = {
  multimedia: { emoji: '🖼️', title: 'Figurinhas 512×512 e som' },
  games: { emoji: '🎮', title: 'Jogos e ranking' },
  ai: { emoji: '🤖', title: 'Inteligência artificial' },
  download: { emoji: '📥', title: 'Downloads' },
  search: { emoji: '🔎', title: 'Pesquisa' },
  utilities: { emoji: '🛠️', title: 'Utilitários e grupo' },
  replies: { emoji: '💬', title: 'Respostas rápidas' },
  core: { emoji: 'ℹ️', title: 'Geral' },
};
const ORDER = ['multimedia', 'games', 'ai', 'download', 'search', 'utilities', 'replies', 'core'];
const MAX_CHARS = 3850;

const COMMAND_EMOJI = {
  f: '🖼️', fc: '⬛', fr: '⚪', ft: '🔤', qc: '💬', meme: '😂', roubar: '🏷️', toimg: '🗂️',
  fs: '🔊', fsa: '🎵', fsw: '🔎', fst: '🎙️', a: '🎞️', b: '📥',
  rank: '🏆', pontos: '⭐', jogos: '🎮', quiz: '🧠', forca: '🪢', conta: '🧮', numero: '🎯', anagrama: '🔀', r: '✍️', parar: '🛑',
  ia: '🤖', p: '🔎', menu: '📋', ajuda: '❓', sobre: 'ℹ️', novidades: '🆕',
  ping: '📡', tempos: '⏱️', status: '📊', hora: '⏰', data: '📅',
  clima: '🌤️', moeda: '💱', dado: '🎲', caraoucoroa: '🪙', escolher: '🎯', calc: '🧮', enquete: '🗳️', qr: '📱', lembrar: '⏰', todos: '📢',
  ola: '👋', contato: '👤', bemvindo: '👋', avisodeatualizacao: '🆙',
};

function shortDescription(text, maxLen = 52) {
  let value = String(text || '').replace(/\s+/g, ' ').trim();
  value = value.replace(/^(use|envie|escreva|diga|responda|acrescente|mostra|lista|conversa|cria|transforma|gera|pesquisa|baixa|figurinha|vídeo|ia)\s+[^.]{0,12}?\s(!|{{prefixo}})[\w-]*\s*/i, '');
  value = value.replace(/^[.!?;:]+/, '');
  if (!value) return '';
  const first = value.split(/(?<=[.!?])\s/)[0].trim();
  return first.length > maxLen ? first.slice(0, maxLen - 2).replace(/[,;:\s]+$/, '') + '…' : first;
}

function emojiFor(command) {
  return COMMAND_EMOJI[command.name] || '•';
}

export function buildMenu({ settings, commands, modules, version = null }) {
  const prefix = settings.prefix || '!';
  const activeModules = new Map(modules.filter(m => m.enabled).map(m => [m.id, m]));
  const active = commands.filter(c => c.enabled && activeModules.has(c.module));
  const groups = new Map();
  for (const id of ORDER) if (activeModules.has(id)) groups.set(id, []);
  for (const id of activeModules.keys()) if (!groups.has(id)) groups.set(id, []);
  for (const command of active) (groups.get(command.module) || groups.set(command.module, []).get(command.module)).push(command);

  const header = `╭───「 *${settings.name}* 」───╮\n` +
    `┃ 🤖 *Figurinhas 512×512, jogos e IA*\n` +
    (version ? `┃ 🏷️ versão ${version} · ${active.length} comandos\n` : `┃ 📋 ${active.length} comandos ativos\n`) +
    `┃ 👤 por *${settings.author}*\n` +
    `╰━━━━━━━━━━━━━━━━━━━━╯\n`;
  const footer = `\n_💡 Prefixo: *${prefix}* · veja tempos em *${prefix}tempos* e novidades em *${prefix}novidades*._` +
    `\n_🏆 Ganhe pontos criando figurinhas e jogando — veja *${prefix}rank*!_`;

  const render = mode => {
    const sections = [];
    for (const [moduleId, list] of groups) {
      if (!list.length) continue;
      const art = MODULE_ART[moduleId] || { emoji: '📦', title: activeModules.get(moduleId)?.name || 'Outros' };
      const lines = list.map(command => {
        let emoji = emojiFor(command);
        if (emoji === art.emoji) emoji = '▫️';
        const name = `${prefix}${command.name}`;
        if (mode === 'names') return `${emoji} *${name}*`;
        const maxLen = mode === 'compact' ? 32 : 52;
        const description = shortDescription(command.description, maxLen);
        return description ? `${emoji} *${name}* — ${description}` : `${emoji} *${name}*`;
      });
      sections.push(`${art.emoji} *${art.title}*\n${mode === 'names' ? lines.join('  ') : lines.join('\n')}`);
    }
    return header + '\n' + sections.join('\n\n') + footer;
  };

  let text = render('full');
  if (text.length > MAX_CHARS) text = render('compact');
  if (text.length > MAX_CHARS) text = render('names');
  return text;
}
