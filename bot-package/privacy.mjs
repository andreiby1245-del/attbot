/**
 * Privacidade das mensagens do bot.
 *
 * Erros de rede e do yt-dlp podem trazer IP, host, porta e caminhos internos.
 * Nada disso deve aparecer no WhatsApp. O diagnóstico fica somente no painel
 * local e no aviso privado do Administrador, sempre com IPs e caminhos ocultos.
 */

export const DOWNLOAD_ADMIN_MESSAGE = 'Não consegui baixar o vídeo. Fale com o Administrador.';

const ANSI_RE = /\u001b\[[0-9;]*m/g;
const LOCAL_URL_RE = /https?:\/\/(?:127\.\d+\.\d+\.\d+|localhost|0\.0\.0\.0|\[[0-9a-f:]+\])(?::\d{1,5})?(?:\/[^\s]*)?/gi;
const IP_URL_RE = /https?:\/\/(?:\[[0-9a-f:.]+\]|(?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?(?:\/[^\s]*)?/gi;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g;
const IPV6_RE = /(?:\[[0-9a-f:.]+\](?::\d{1,5})?|\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b|\b[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,}::[0-9a-f:.]*\b)/gi;
const WIN_PATH_RE = /\b[A-Za-z]:\\[^\s]*/g;
const UNIX_PATH_RE = /(?:^|\s)\/(?:home|Users|root|tmp|var|etc|opt|srv|app)\/[^\s]*/g;

/** Remove IPs, endereços locais, portas e caminhos do PC de um texto. */
export function redactNetworkInfo(value) {
  return String(value ?? '')
    .replace(ANSI_RE, '')
    .replace(LOCAL_URL_RE, 'painel local')
    .replace(IP_URL_RE, '[rede oculta]')
    .replace(/\b(?:localhost|0\.0\.0\.0)(?::\d{1,5})?\b/gi, '[oculto]')
    .replace(IPV4_RE, '[rede oculta]')
    .replace(IPV6_RE, '[rede oculta]')
    .replace(WIN_PATH_RE, '[caminho oculto]')
    .replace(UNIX_PATH_RE, ' [caminho oculto]');
}

/** Texto seguro para respostas públicas e logs do painel. */
export function sanitizePublicMessage(value, fallback = 'Não consegui concluir agora. Tente novamente.') {
  const text = redactNetworkInfo(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (text || fallback).slice(0, 700);
}

/** Diagnóstico enxuto para logs: sem IP, mas com o motivo técnico. */
export function safeErrorDetail(error) {
  return sanitizePublicMessage(error?.message || error, 'Falha sem detalhes.').slice(0, 500);
}