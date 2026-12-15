import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import v281Manifest from "@/data/attbot-v281-manifest.json";

export const BOT_VERSION = "2.9.0";
export const BASE_REPO_VERSION = "2.8.1";
export const BASE_REPO = "andreiby1245-del/attbot";
export const BASE_COMMIT = "37b6e7a";
export const UPDATE_NOTES =
  "v2.9.0: tempo de cada figurinha (!tempos + aviso no chat), 512×512 garantido (protobuf + VP8X + EXIF + alpha FFmpeg), 5 enquadramentos, 20 novos comandos, boot inteligente (startup.mjs) e Baileys 7.2.2 (segurança).";

const OTA_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(mjs|js|css|html|json|md)$/;
const SAFE_ANY_RE = /^[A-Za-z0-9._-]{1,64}$/;
const PROTECTED = new Set(["config.json", "package-lock.json"]);

export const FILE_CHANGE_NOTES: Record<string, string> = {
  "package.json": "Versão 2.9.0, Baileys ^7.2.2 (correção crítica de segurança), sharp ^0.35.6, protobufjs ^7.6.6, Node >=20.9 e script npm run check.",
  "media.mjs": "512×512 em passada única (effort 4, até 8 MB/50 MP), correção de VP8X + alpha VP8L, FFmpeg format=rgba antes do pad, 5 enquadramentos, !ft/!qc/!meme/!roubar/!toimg, Opus em 1 passada e stickerTimings persistente.",
  "wa-client.mjs": "Novo sendStandardSticker (width/height 512 no protobuf), cronômetro por etapa + reação ⏳/✅ em toda figurinha, 20 novos comandos, envio seguro em @newsletter, Baileys 7.2.2 (440/516, msgRetryCounterCache, participantes) e ações pós-boot.",
  "sound-sticker.mjs": "Detecta suporte nativo a audioStickerMessage no Baileys 7.2.2 (evita dupla codificação) e força width/height 512×512 no envelope.",
  "startup.mjs": "Novo módulo de inicialização: diagnóstico de ambiente, auditoria Baileys, limpeza de temp bmax-*, backup diário, integridade de creds.json (.bak), warm-up sharp 512×512 e aviso ao dono.",
  "extras.mjs": "Novo módulo com 13 utilitários (!clima, !moeda, !dado, !caraoucoroa, !escolher, !calc seguro, !enquete, !qr, !lembrar persistente, !tempos, !status, !novidades) e formatador de tempo.",
  "defaults.mjs": "Migração automática dos 20 novos comandos, DEFAULT_STARTUP, STICKER_FIT_MODES (5), STICKER_TIME_MODES (4), showStickerTime='always' e repo padrão andreiby1245-del/attbot.",
  "nucleo.mjs": "Executa runStartupRoutines no boot, salva tempos/lembretes ao encerrar, mascara tavilyKey/serperKey/braveKey, novas rotas /api/timings, /api/startup e POST /startup/run.",
  "menu.mjs": "Emojis dos 20 novos comandos, contador no cabeçalho e modo compacto intermediário para caber em 1 mensagem (<3850 chars).",
  "panel-plus.js": "Controles no painel local do PC para os 5 enquadramentos 512×512, modo de exibição do tempo, margem de 16 px, reação ⏳/✅ e aviso de boot ao dono.",
  "INICIAR-WINDOWS.bat": "Detecta mudança no package.json e roda npm install sozinho, exibe versão do Node e verifica FFmpeg + yt-dlp.",
  "iniciar.sh": "Detecta mudança no package.json e atualiza dependências automaticamente, com checagem de FFmpeg e yt-dlp.",
  "README.md": "Documentação completa das novidades e correções da versão 2.9.0.",
};

export function getBotPackageDir(): string {
  return path.join(process.cwd(), "bot-package");
}

/** Mesmo SHA-1 blob do Git usado pelo updater.mjs do Bmax 2.0. */
export function gitBlobSha(buffer: Buffer): string {
  return createHash("sha1").update(`blob ${buffer.length}\0`).update(buffer).digest("hex");
}

export function isOtaUpdatable(name: string): boolean {
  return OTA_FILE_RE.test(name) && !PROTECTED.has(name.toLowerCase());
}

export interface BotFileEntry {
  name: string;
  type: "file";
  sha: string;
  size: number;
  lines: number;
  otaEligible: boolean;
  status: "new" | "modified" | "unchanged";
  prevSize: number | null;
  prevSha: string | null;
  summary: string | null;
}

const origFiles = v281Manifest.files as Record<string, { sha: string; size: number; lines: number }>;

export async function listBotPackageFiles(): Promise<BotFileEntry[]> {
  const dir = getBotPackageDir();
  const names = (await readdir(dir)).sort((a, b) => a.localeCompare(b));
  const out: BotFileEntry[] = [];
  for (const name of names) {
    if (!SAFE_ANY_RE.test(name) || PROTECTED.has(name.toLowerCase())) continue;
    const full = path.join(dir, name);
    const st = await stat(full);
    if (!st.isFile()) continue;
    const buf = await readFile(full);
    const sha = gitBlobSha(buf);
    const prev = origFiles[name];
    const status: BotFileEntry["status"] = !prev ? "new" : prev.sha !== sha ? "modified" : "unchanged";
    out.push({
      name,
      type: "file",
      sha,
      size: buf.length,
      lines: buf.toString("utf8").split("\n").length,
      otaEligible: isOtaUpdatable(name),
      status,
      prevSize: prev ? prev.size : null,
      prevSha: prev ? prev.sha : null,
      summary: FILE_CHANGE_NOTES[name] || null,
    });
  }
  return out;
}

export async function readBotPackageFile(name: string, otaOnly = true): Promise<{ buffer: Buffer; sha: string } | null> {
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) return null;
  if (otaOnly ? !isOtaUpdatable(name) : !SAFE_ANY_RE.test(name) || PROTECTED.has(name.toLowerCase())) return null;
  const dir = getBotPackageDir();
  const full = path.resolve(dir, name);
  if (!full.startsWith(path.resolve(dir) + path.sep)) return null;
  try {
    const st = await stat(full);
    if (!st.isFile()) return null;
    const buffer = await readFile(full);
    return { buffer, sha: gitBlobSha(buffer) };
  } catch {
    return null;
  }
}

export async function buildOtaManifest() {
  const all = await listBotPackageFiles();
  const files = all
    .filter((f) => f.otaEligible)
    .map((f) => ({ name: f.name, type: "file" as const, sha: f.sha, size: f.size }));
  const etag = `"${createHash("sha1")
    .update(BOT_VERSION + "|" + files.map((f) => `${f.name}:${f.sha}`).join("|"))
    .digest("hex")
    .slice(0, 24)}"`;
  return {
    version: BOT_VERSION,
    notes: UPDATE_NOTES,
    repo: BASE_REPO,
    files,
    etag,
  };
}

export async function buildBotZip(opts: { layout: "root" | "subfolder"; includeScripts: boolean; onlyChanged?: boolean }): Promise<Buffer> {
  const zip = new JSZip();
  const dir = getBotPackageDir();
  const entries = await listBotPackageFiles();
  const prefix = opts.layout === "subfolder" ? "bmax-2.0/" : "";

  for (const entry of entries) {
    if (opts.onlyChanged && entry.status === "unchanged") continue;
    const isScript = /\.(bat|sh)$/i.test(entry.name) || entry.name.startsWith(".");
    if (isScript && !opts.includeScripts) continue;
    const buf = await readFile(path.join(dir, entry.name));
    zip.file(`${prefix}${entry.name}`, buf, {
      unixPermissions: entry.name.endsWith(".sh") ? "755" : "644",
    });
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
