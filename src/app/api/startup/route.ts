import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { bootRuns, botSettings, reminders, startupRoutines } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeeded();
    const [routines, runs, pendingReminders, settingsRows] = await Promise.all([
      db.select().from(startupRoutines).orderBy(asc(startupRoutines.sortOrder), asc(startupRoutines.id)),
      db.select().from(bootRuns).orderBy(desc(bootRuns.createdAt), desc(bootRuns.id)).limit(10),
      db.select().from(reminders).where(eq(reminders.status, "pending")).orderBy(asc(reminders.dueAt)),
      db.select().from(botSettings).where(eq(botSettings.id, 1)),
    ]);
    return NextResponse.json({ routines, runs, reminders: pendingReminders, settings: settingsRows[0] });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao carregar inicialização." }, { status: 500 });
  }
}
