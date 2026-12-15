import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
} from "drizzle-orm/pg-core";

export const botSettings = pgTable("bot_settings", {
  id: integer("id").primaryKey().default(1),
  botName: text("bot_name").notNull().default("Bmax 2.0"),
  author: text("author").notNull().default("Andrey"),
  prefix: text("prefix").notNull().default("!"),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  repo: text("repo").notNull().default("andreiby1245-del/attbot"),
  branch: text("branch").notNull().default("main"),
  repoPath: text("repo_path").notNull().default(""),
  currentVersion: text("current_version").notNull().default("2.8.1"),
  targetVersion: text("target_version").notNull().default("2.9.0"),
  stickerFit: text("sticker_fit").notNull().default("contain"), // contain | cover | fill | rounded | circle
  stickerSafeMargin: boolean("sticker_safe_margin").notNull().default(false),
  stickerTextOverlay: boolean("sticker_text_overlay").notNull().default(false),
  showStickerTime: text("show_sticker_time").notNull().default("always"), // always | detailed | slow | off
  stickerReaction: boolean("sticker_reaction").notNull().default(true),
  strictCommands: boolean("strict_commands").notNull().default(true),
  welcomeImage: boolean("welcome_image").notNull().default(true),
  autoUpdate: boolean("auto_update").notNull().default(false),
  primaryGroupJid: text("primary_group_jid").notNull().default("120363413798618201@g.us"),
  bioTemplate: text("bio_template").notNull().default("🤖 {{bot}} v{{versao}} · online desde {{hora}} · {{prefixo}}menu"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const stickerJobs = pgTable("sticker_jobs", {
  id: serial("id").primaryKey(),
  command: text("command").notNull().default("!f"),
  label: text("label").notNull(),
  sourceKind: text("source_kind").notNull().default("sample"), // upload | sample | text | quote | meme | benchmark
  inputWidth: integer("input_width").notNull(),
  inputHeight: integer("input_height").notNull(),
  inputBytes: integer("input_bytes").notNull(),
  inputFormat: text("input_format").notNull().default("jpeg"),
  outputWidth: integer("output_width").notNull().default(512),
  outputHeight: integer("output_height").notNull().default(512),
  outputBytes: integer("output_bytes").notNull(),
  fitMode: text("fit_mode").notNull().default("contain"),
  safeMargin: boolean("safe_margin").notNull().default(false),
  qualityUsed: integer("quality_used").notNull().default(78),
  isStandard512: boolean("is_standard_512").notNull().default(true),
  hasVp8x: boolean("has_vp8x").notNull().default(true),
  hasExif: boolean("has_exif").notNull().default(true),
  hasAlpha: boolean("has_alpha").notNull().default(false),
  isAnimated: boolean("is_animated").notNull().default(false),
  withinLimit: boolean("within_limit").notNull().default(true),
  decodeMs: doublePrecision("decode_ms").notNull().default(0),
  resizeMs: doublePrecision("resize_ms").notNull().default(0),
  overlayMs: doublePrecision("overlay_ms").notNull().default(0),
  encodeMs: doublePrecision("encode_ms").notNull().default(0),
  exifMs: doublePrecision("exif_ms").notNull().default(0),
  totalMs: doublePrecision("total_ms").notNull(),
  packName: text("pack_name").notNull().default("Bmax 2.0"),
  author: text("author").notNull().default("Andrey"),
  previewDataUrl: text("preview_data_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const botCommands = pgTable("bot_commands", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
  module: text("module").notNull().default("utilities"),
  description: text("description").notNull(),
  usage: text("usage").notNull().default(""),
  response: text("response").notNull().default(""),
  cooldownSec: integer("cooldown_sec").notNull().default(0),
  enabled: boolean("enabled").notNull().default(true),
  isNew: boolean("is_new").notNull().default(false),
  isCustom: boolean("is_custom").notNull().default(false),
  adminOnly: boolean("admin_only").notNull().default(false),
  sinceVersion: text("since_version").notNull().default("2.0.0"),
  sortOrder: integer("sort_order").notNull().default(100),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const startupRoutines = pgTable("startup_routines", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull().default("sistema"), // sistema | seguranca | midia | whatsapp
  enabled: boolean("enabled").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(1),
  configJson: jsonb("config_json").$type<Record<string, string | number | boolean>>().notNull().default({}),
  lastStatus: text("last_status").notNull().default("pending"), // pending | ok | warn | fail | skipped
  lastDurationMs: integer("last_duration_ms").notNull().default(0),
  lastMessage: text("last_message").notNull().default("Aguardando execução."),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
});

export interface BootStepRecord {
  key: string;
  title: string;
  status: "ok" | "warn" | "fail" | "skipped";
  ms: number;
  message: string;
}

export const bootRuns = pgTable("boot_runs", {
  id: serial("id").primaryKey(),
  trigger: text("trigger").notNull().default("manual"), // seed | manual | api
  totalMs: integer("total_ms").notNull(),
  status: text("status").notNull().default("ok"), // ok | warn | fail
  okCount: integer("ok_count").notNull().default(0),
  warnCount: integer("warn_count").notNull().default(0),
  failCount: integer("fail_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  stepsJson: jsonb("steps_json").$type<BootStepRecord[]>().notNull().default([]),
  ownerMessage: text("owner_message").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dependencyChecks = pgTable("dependency_checks", {
  id: serial("id").primaryKey(),
  packageName: text("package_name").notNull().unique(),
  repoVersion: text("repo_version").notNull(),
  targetVersion: text("target_version").notNull(),
  latestNpmVersion: text("latest_npm_version").notNull(),
  severity: text("severity").notNull().default("ok"), // critical | recommended | patch | ok
  status: text("status").notNull().default("updated"), // updated | current | check_major
  summary: text("summary").notNull(),
  releaseUrl: text("release_url").notNull().default(""),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reminders = pgTable("reminders", {
  id: serial("id").primaryKey(),
  message: text("message").notNull(),
  delayLabel: text("delay_label").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("pending"), // pending | fired
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type BotSettingsRow = typeof botSettings.$inferSelect;
export type StickerJobRow = typeof stickerJobs.$inferSelect;
export type BotCommandRow = typeof botCommands.$inferSelect;
export type StartupRoutineRow = typeof startupRoutines.$inferSelect;
export type BootRunRow = typeof bootRuns.$inferSelect;
export type DependencyCheckRow = typeof dependencyChecks.$inferSelect;
export type ReminderRow = typeof reminders.$inferSelect;
