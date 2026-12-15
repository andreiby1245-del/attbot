import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, botSettings } from "@/db/schema";
import { runSeed } from "@/db/seed-data";

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  const existing = await db.select({ id: botSettings.id }).from(botSettings).where(eq(botSettings.id, 1)).limit(1);
  if (existing.length > 0) return;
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
