import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, botSettings } from "@/db/schema";
import { runSeed } from "@/db/seed-data";

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  const existing = await db
    .select({ id: botSettings.id, currentVersion: botSettings.currentVersion })
    .from(botSettings)
    .where(eq(botSettings.id, 1))
    .limit(1);
  const oldVersions = new Set(["3.0.0", "3.1.0", "3.1.1", "3.1.2", "3.1.3", "3.1.4", "3.1.5", "3.1.6", "3.1.7", "3.2.0", "3.2.1", "3.2.2", "3.2.3", "3.2.4", "3.3.0", "3.3.1"]);
  if (existing.length > 0 && !oldVersions.has(existing[0].currentVersion)) return;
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
