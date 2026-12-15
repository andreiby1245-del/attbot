import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, botSettings } from "@/db/schema";
import { runSeed } from "@/db/seed-data";
import { BOT_VERSION } from "@/lib/bot-files";

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  const existing = await db
    .select({ id: botSettings.id, currentVersion: botSettings.currentVersion })
    .from(botSettings)
    .where(eq(botSettings.id, 1))
    .limit(1);
  // Semente inicial OU migração de versão (novos comandos/rotinas entram sem apagar nada).
  if (existing.length > 0 && existing[0].currentVersion === BOT_VERSION) return;
  if (!seedPromise) {
    seedPromise = runSeed().finally(() => {
      seedPromise = null;
    });
  }
  await seedPromise;
}

export async function getSettings() {
  await ensureSeeded();
  const [row] = await db.select().from(botSettings).where(eq(botSettings.id, 1)).limit(1);
  return row;
}

export async function addLog(
  level: "OK" | "INFO" | "WARN" | "BOT" | "SYNC",
  source: "supervisor" | "updater" | "sticker" | "startup" | "broadcast" | "github",
  message: string
) {
  await db.insert(activityLogs).values({ level, source, message: message.slice(0, 400) });
}
