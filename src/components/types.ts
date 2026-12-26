export type NavTab =
  | "overview"
  | "youtube"
  | "stickers"
  | "github"
  | "extensions"
  | "commands"
  | "groups";

export interface BotSettings {
  id: number;
  botName: string;
  author: string;
  prefix: string;
  timezone: string;
  currentVersion: string;
  repoVersion: string;
  repoSlug: string;
  repoBranch: string;
  repoPath: string;
  lastCommitSha: string;
  lastCommitMessage: string;
  lastCommitAt: string | null;
  updateSource: "github" | "url";
  autoImport: boolean;
  checkIntervalMin: number;
  hotReload: boolean;
  preserveSession: boolean;
  autoRollback: boolean;
  notifyGroupsOnUpdate: boolean;
  mentionAllOnUpdate: boolean;
  notifyDelayMs: number;
  sessionStatus: string;
  sessionDir: string;
  supervisorMode: boolean;
  stickerSize: number;
  stickerFit: "contain" | "cover" | "blur" | "fill";
  stickerQuality: number;
  stickerMaxStaticKb: number;
  stickerMaxAnimKb: number;
  stickerMaxFps: number;
  stickerShowTime: "always" | "ping";
  stickerForceStandard: boolean;
  stickerPackName: string;
  stickerAuthor: string;
  stickerTextOverlay: boolean;
  lastCheckedAt: string | null;
  lastSyncedAt: string | null;
  updatedAt: string;
}

export interface StickerJob {
  id: number;
  slug: string;
  title: string;
  command: string;
  kind: string;
  fitMode: string;
  inputWidth: number;
  inputHeight: number;
  outputWidth: number;
  outputHeight: number;
  inputBytes: number;
  outputBytes: number;
  durationMs: number;
  prepMs: number;
  encodeMs: number;
  qualityUsed: number;
  hasExif: boolean;
  hasVp8x: boolean;
  isStandard: boolean;
  previewUrl: string;
  requestedBy: string;
  groupName: string;
  status: string;
  createdAt: string;
}

export interface TimingByCommand {
  command: string;
  count: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  lastMs: number;
}

export interface ExtensionItem {
  id: number;
  name: string;
  category: string;
  description: string;
  repoVersion: string;
  currentVersion: string;
  recommendedVersion: string;
  latestVersion: string;
  updateType: string;
  status: string;
  compatNote: string;
  installCmd: string;
  lastCheckedAt: string;
  updatedAt: string;
}

export interface BotCommand {
  id: number;
  name: string;
  module: string;
  emoji: string;
  description: string;
  usage: string;
  response: string;
  aliases: string;
  enabled: boolean;
  isNew: boolean;
  isCustom: boolean;
  adminOnly: boolean;
  hotReloadable: boolean;
  cooldownSec: number;
  usageCount: number;
  createdAt: string;
}

export interface StartupRoutine {
  id: number;
  key: string;
  name: string;
  description: string;
  category: string;
  enabled: boolean;
  sortOrder: number;
  lastStatus: string;
  lastDurationMs: number;
  lastDetail: string;
  lastRunAt: string | null;
}

export interface WhatsappGroup {
  id: number;
  jid: string;
  name: string;
  memberCount: number;
  adminCount: number;
  isPrimary: boolean;
  notifyOnUpdate: boolean;
  mentionAll: boolean;
  welcomeEnabled: boolean;
  stickersCount: number;
  lastNotifiedAt: string | null;
  createdAt: string;
}

export interface SyncRun {
  id: number;
  runKey: string;
  trigger: string;
  source: string;
  repoSlug: string;
  branch: string;
  fromVersion: string;
  toVersion: string;
  commitSha: string;
  commitMessage: string;
  filesChanged: number;
  changedList: string;
  mode: string;
  sessionPreserved: boolean;
  durationMs: number;
  status: string;
  notes: string;
  createdAt: string;
}

export interface ChangelogBroadcast {
  id: number;
  broadcastKey: string;
  version: string;
  title: string;
  message: string;
  mentionAll: boolean;
  groupsCount: number;
  membersMentioned: number;
  targetNames: string;
  trigger: string;
  status: string;
  createdAt: string;
}

export interface ActivityLog {
  id: number;
  level: string;
  source: string;
  message: string;
  createdAt: string;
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

export interface OverviewKpis {
  totalStickers: number;
  avgStickerMs: number;
  avgStaticMs: number;
  standardPct: number;
  standardCount: number;
  extensionsTotal: number;
  extensionsAvailable: number;
  extensionsCaution: number;
  extensionsUpgradedInV3: number;
  commandsTotal: number;
  commandsEnabled: number;
  commandsNew: number;
  routinesEnabled: number;
  routinesTotal: number;
  bootTotalMs: number;
  groupsTotal: number;
  groupsNotify: number;
  mentionableMembers: number;
  packageFilesCount: number;
}

export interface OverviewData {
  settings: BotSettings;
  kpis: OverviewKpis;
  timingByCommand: TimingByCommand[];
  stickers: StickerJob[];
  extensions: ExtensionItem[];
  commands: BotCommand[];
  routines: StartupRoutine[];
  groups: WhatsappGroup[];
  syncRuns: SyncRun[];
  broadcasts: ChangelogBroadcast[];
  logs: ActivityLog[];
  changelog: BotChangelog;
}

export interface GitHubCheckPayload {
  live: boolean;
  warning: string | null;
  repo: string;
  branch: string;
  path: string;
  repoUrl: string;
  remoteVersion: string;
  packageVersion: string;
  comparison: "package_ahead" | "remote_ahead" | "equal";
  commits: Array<{
    sha: string;
    shortSha: string;
    message: string;
    author: string;
    date: string;
    url: string;
  }>;
  diff: Array<{
    name: string;
    status: "novo_v3" | "alterado" | "igual" | "somente_github";
    localSize: number;
    remoteSize: number;
    localSha: string | null;
    remoteSha: string | null;
    hotReloadable: boolean;
  }>;
  summary: {
    totalPackageFiles: number;
    newInPackage: number;
    modified: number;
    unchanged: number;
    onlyOnGithub: number;
    hotReloadOnly: boolean;
  };
  checkedAt: string;
}

export interface ToastItem {
  id: string;
  kind: "success" | "error" | "info";
  message: string;
}
