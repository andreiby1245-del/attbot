import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

export const BOT_VERSION = "3.3.2";
export const BOT_PACKAGE_DIR = resolve(process.cwd(), "bot-package");

const UPDATABLE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(mjs|js|css|html|json|md)$/;
const PROTECTED = new Set(["config.json", "config.example.json", "package-lock.json"]);
const LAUNCHERS = new Set(["INICIAR-WINDOWS.bat", "MODO-CONSOLE.bat", "iniciar.sh", ".gitignore"]);

export interface BotFileEntry {
  name: string;
  type: "file";
  sha: string;
  size: number;
  hotReloadable: boolean;
  isNewInV3: boolean;
  isModifiedInV3: boolean;
  touchedInV31: boolean;
}

export const NEW_IN_V3 = new Set([
  "novidades.json",
  "startup.mjs",
  "extras.mjs",
  "youtube-login.mjs",
  "privacy.mjs",
  "panel-v3.css",
  "panel-v3.js",
]);

export const MODIFIED_IN_V3 = new Set([
  "package.json",
  "defaults.mjs",
  "download.mjs",
  "ai.mjs",
  "media.mjs",
  "updater.mjs",
  "greeter.mjs",
  "menu.mjs",
  "nucleo.mjs",
  "wa-client.mjs",
  "panel.html",
  "README.md",
]);

export const TOUCHED_IN_V31 = new Set([
  "package.json",
  "novidades.json",
  "defaults.mjs",
  "download.mjs",
  "ai.mjs",
  "youtube-login.mjs",
  "privacy.mjs",
  "menu.mjs",
  "extras.mjs",
  "startup.mjs",
  "wa-client.mjs",
  "nucleo.mjs",
  "updater.mjs",
  "greeter.mjs",
  "media.mjs",
  "panel.html",
  "panel-v3.css",
  "panel-v3.js",
  "README.md",
]);

export function gitBlobSha(buffer: Buffer): string {
  return createHash("sha1").update(`blob ${buffer.length}\0`).update(buffer).digest("hex");
}

export function isUpdatableBotFile(name: string): boolean {
  return UPDATABLE_RE.test(name) && !PROTECTED.has(name.toLowerCase());
}

export function isHotReloadableFile(name: string): boolean {
  if (name === "extras.mjs") return true;
  if (name === "package.json") return false;
  return !name.endsWith(".mjs");
}

export async function listBotPackageFiles(includeLaunchers = false): Promise<BotFileEntry[]> {
  const names = (await readdir(BOT_PACKAGE_DIR)).sort();
  const entries: BotFileEntry[] = [];
  for (const name of names) {
    const allowed = isUpdatableBotFile(name) || (includeLaunchers && LAUNCHERS.has(name));
    if (!allowed) continue;
    const full = resolve(BOT_PACKAGE_DIR, name);
    if (!full.startsWith(BOT_PACKAGE_DIR + sep)) continue;
    const info = await stat(full);
    if (!info.isFile()) continue;
    const buf = await readFile(full);
    entries.push({
      name,
      type: "file",
      sha: gitBlobSha(buf),
      size: buf.length,
      hotReloadable: isHotReloadableFile(name),
      isNewInV3: NEW_IN_V3.has(name),
      isModifiedInV3: MODIFIED_IN_V3.has(name),
      touchedInV31: TOUCHED_IN_V31.has(name),
    });
  }
  return entries;
}

export async function readBotPackageFile(name: string, allowLauncher = false): Promise<Buffer | null> {
  if (!isUpdatableBotFile(name) && !(allowLauncher && LAUNCHERS.has(name))) return null;
  const full = resolve(BOT_PACKAGE_DIR, name);
  if (!full.startsWith(BOT_PACKAGE_DIR + sep)) return null;
  try {
    return await readFile(full);
  } catch {
    return null;
  }
}

export interface BotChangelog {
  version: string;
  previousVersion: string;
  releasedAt: string;
  repo: string;
  branch: string;
  title: string;
  summary: string;
  highlights: string[];
  newCommands: string[];
  protectedPaths: string[];
}

export async function readBotChangelog(): Promise<BotChangelog> {
  const raw = await readFile(join(BOT_PACKAGE_DIR, "novidades.json"), "utf8");
  return JSON.parse(raw) as BotChangelog;
}
