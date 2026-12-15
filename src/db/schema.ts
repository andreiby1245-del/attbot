import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";

export const botSettings = pgTable("bot_settings", {
  id: integer("id").primaryKey().default(1),
  botName: text("bot_name").notNull().default("Bmax 2.0"),
  author: text("author").notNull().default("Andrey"),
  prefix: text("prefix").notNull().default("!"),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  currentVersion: text("current_version").notNull().default("3.1.1"),
  repoVersion: text("repo_version").notNull().default("2.8.1"),
  repoSlug: text("repo_slug").notNull().default("andreiby1245-del/attbot"),
  repoBranch: text("repo_branch").notNull().default("main"),
  repoPath: text("repo_path").notNull().default(""),
  lastCommitSha: text("last_commit_sha").notNull().default("0e35254"),
  lastCommitMessage: text("last_commit_message").notNull().default("att"),
  lastCommitAt: timestamp("last_commit_at", { withTimezone: true }),
  updateSource: text("update_source").notNull().default("github"),
  autoImport: boolean("auto_import").notNull().default(true),
  checkIntervalMin: integer("check_interval_min").notNull().default(10),
  hotReload: boolean("hot_reload").notNull().default(true),
  preserveSession: boolean("preserve_session").notNull().default(true),
  autoRollback: boolean("auto_rollback").notNull().default(true),
  notifyGroupsOnUpdate: boolean("notify_groups_on_update").notNull().default(true),
  mentionAllOnUpdate: boolean("mention_all_on_update").notNull().default(true),
  notifyDelayMs: integer("notify_delay_ms").notNull().default(1200),
  sessionStatus: text("session_status").notNull().default("connected"),
  sessionDir: text("session_dir").notNull().default("sessao-whatsapp/"),
  supervisorMode: boolean("supervisor_mode").notNull().default(true),
  stickerSize: integer("sticker_size").notNull().default(512),
  stickerFit: text("sticker_fit").notNull().default("contain"),
  stickerQuality: integer("sticker_quality").notNull().default(72),
  stickerMaxStaticKb: integer("sticker_max_static_kb").notNull().default(100),
  stickerMaxAnimKb: integer("sticker_max_anim_kb").notNull().default(500),
  stickerMaxFps: integer("sticker_max_fps").notNull().default(12),
  stickerShowTime: text("sticker_show_time").notNull().default("always"),
  stickerForceStandard: boolean("sticker_force_standard").notNull().default(true),
  stickerPackName: text("sticker_pack_name").notNull().default("Bmax 2.0"),
  stickerAuthor: text("sticker_author").notNull().default("Andrey"),
  stickerTextOverlay: boolean("sticker_text_overlay").notNull().default(false),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const stickerJobs = pgTable("sticker_jobs", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  command: text("command").notNull().default("!f"),
  kind: text("kind").notNull().default("static"), // static | animated | sound | circle | meme | quote | filtered
  fitMode: text("fit_mode").notNull().default("contain"), // contain | cover | blur | fill | circle
  filterMode: text("filter_mode").notNull().default("none"), // none | pb | sepia | negativo | blur | nitidez | vintage
  inputWidth: integer("input_width").notNull().default(1024),
  inputHeight: integer("input_height").notNull().default(1024),
  outputWidth: integer("output_width").notNull().default(512),
  outputHeight: integer("output_height").notNull().default(512),
  inputBytes: integer("input_bytes").notNull().default(0),
  outputBytes: integer("output_bytes").notNull().default(0),
  durationMs: integer("duration_ms").notNull(),
  prepMs: integer("prep_ms").notNull().default(0),
  encodeMs: integer("encode_ms").notNull().default(0),
  qualityUsed: integer("quality_used").notNull().default(72),
  hasExif: boolean("has_exif").notNull().default(true),
  hasVp8x: boolean("has_vp8x").notNull().default(true),
  isStandard: boolean("is_standard").notNull().default(true),
  previewUrl: text("preview_url").notNull(),
  requestedBy: text("requested_by").notNull().default("Andrey"),
  groupName: text("group_name").notNull().default("Grupo Principal Bmax"),
  status: text("status").notNull().default("ok"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const extensions = pgTable("extensions", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  category: text("category").notNull().default("npm"), // npm | system
  description: text("description").notNull(),
  repoVersion: text("repo_version").notNull(),
  currentVersion: text("current_version").notNull(),
  recommendedVersion: text("recommended_version").notNull(),
  latestVersion: text("latest_version").notNull(),
  updateType: text("update_type").notNull().default("up_to_date"), // up_to_date | patch | minor | major | system
  status: text("status").notNull().default("updated"), // updated | available | caution
  compatNote: text("compat_note").notNull().default(""),
  installCmd: text("install_cmd").notNull().default(""),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const botCommands = pgTable("bot_commands", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  module: text("module").notNull().default("utilities"),
  emoji: text("emoji").notNull().default("✨"),
  description: text("description").notNull(),
  usage: text("usage").notNull(),
  response: text("response").notNull().default(""),
  aliases: text("aliases").notNull().default(""),
  enabled: boolean("enabled").notNull().default(true),
  isNew: boolean("is_new").notNull().default(false),
  isCustom: boolean("is_custom").notNull().default(false),
  adminOnly: boolean("admin_only").notNull().default(false),
  hotReloadable: boolean("hot_reloadable").notNull().default(false),
  cooldownSec: integer("cooldown_sec").notNull().default(3),
  usageCount: integer("usage_count").notNull().default(0),
  versionAdded: text("version_added").notNull().default("2.8.1"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const startupRoutines = pgTable("startup_routines", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull().default("sistema"), // seguranca | midia | sistema | atualizacao | notificacao
  enabled: boolean("enabled").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(1),
  lastStatus: text("last_status").notNull().default("ok"), // ok | warn | skipped | idle
  lastDurationMs: integer("last_duration_ms").notNull().default(0),
  lastDetail: text("last_detail").notNull().default(""),
  versionAdded: text("version_added").notNull().default("3.0.0"),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
});

export const whatsappGroups = pgTable("whatsapp_groups", {
  id: serial("id").primaryKey(),
  jid: text("jid").notNull().unique(),
  name: text("name").notNull(),
  memberCount: integer("member_count").notNull().default(1),
  adminCount: integer("admin_count").notNull().default(1),
  isPrimary: boolean("is_primary").notNull().default(false),
  notifyOnUpdate: boolean("notify_on_update").notNull().default(true),
  mentionAll: boolean("mention_all").notNull().default(true),
  welcomeEnabled: boolean("welcome_enabled").notNull().default(true),
  stickersCount: integer("stickers_count").notNull().default(0),
  lastNotifiedAt: timestamp("last_notified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncRuns = pgTable("sync_runs", {
  id: serial("id").primaryKey(),
  runKey: text("run_key").notNull().unique(),
  trigger: text("trigger").notNull().default("manual"), // auto | manual | command | rollback
  source: text("source").notNull().default("github"),
  repoSlug: text("repo_slug").notNull().default("andreiby1245-del/attbot"),
  branch: text("branch").notNull().default("main"),
  fromVersion: text("from_version").notNull(),
  toVersion: text("to_version").notNull(),
  commitSha: text("commit_sha").notNull(),
  commitMessage: text("commit_message").notNull(),
  filesChanged: integer("files_changed").notNull().default(0),
  changedList: text("changed_list").notNull().default("[]"),
  mode: text("mode").notNull().default("supervised_restart"), // hot_reload | supervised_restart | check_only | rollback
  sessionPreserved: boolean("session_preserved").notNull().default(true),
  durationMs: integer("duration_ms").notNull().default(0),
  status: text("status").notNull().default("success"), // success | rolled_back | up_to_date | error
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const changelogBroadcasts = pgTable("changelog_broadcasts", {
  id: serial("id").primaryKey(),
  broadcastKey: text("broadcast_key").notNull().unique(),
  version: text("version").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  mentionAll: boolean("mention_all").notNull().default(true),
  groupsCount: integer("groups_count").notNull().default(0),
  membersMentioned: integer("members_mentioned").notNull().default(0),
  targetNames: text("target_names").notNull().default("[]"),
  trigger: text("trigger").notNull().default("manual"), // auto_sync | manual
  status: text("status").notNull().default("sent"), // sent | queued
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activityLogs = pgTable("activity_logs", {
  id: serial("id").primaryKey(),
  level: text("level").notNull().default("INFO"), // OK | INFO | WARN | BOT | SYNC
  source: text("source").notNull().default("supervisor"),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reminders = pgTable("reminders", {
  id: serial("id").primaryKey(),
  reminderKey: text("reminder_key").notNull().unique(),
  text: text("text").notNull(),
  fireAt: timestamp("fire_at", { withTimezone: true }).notNull(),
  groupJid: text("group_jid").notNull().default(""),
  groupName: text("group_name").notNull().default(""),
  requester: text("requester").notNull().default("Andrey"),
  status: text("status").notNull().default("pending"), // pending | sent | cancelled
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiProviders = pgTable("ai_providers", {
  id: serial("id").primaryKey(),
  providerId: text("provider_id").notNull().unique(), // groq | gemini | openrouter | mistral | nvidia | sambanova
  label: text("label").notNull(),
  description: text("description").notNull().default(""),
  hasKey: boolean("has_key").notNull().default(false),
  keyPreview: text("key_preview").notNull().default(""),
  enabled: boolean("enabled").notNull().default(true),
  supportsVision: boolean("supports_vision").notNull().default(false),
  lastStatus: text("last_status").notNull().default("idle"), // idle | ok | error
  lastLatencyMs: integer("last_latency_ms").notNull().default(0),
  lastError: text("last_error").notNull().default(""),
  modelsCount: integer("models_count").notNull().default(0),
  lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
});
