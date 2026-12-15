import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { extensions } from "@/db/schema";
import { addLog, ensureSeeded } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const rows = await db.select().from(extensions).orderBy(asc(extensions.category), asc(extensions.name));
  return NextResponse.json({ extensions: rows });
}

/** Atualiza todas as extensões seguras (status = 'available', exceto major/caution). */
export async function POST() {
  await ensureSeeded();
  const rows = await db.select().from(extensions);
  const targets = rows.filter((r) => r.status === "available");
  const now = new Date();
  for (const item of targets) {
    await db
      .update(extensions)
      .set({
        currentVersion: item.recommendedVersion,
        status: item.recommendedVersion === item.latestVersion ? "updated" : "caution",
        updateType: item.recommendedVersion === item.latestVersion ? "up_to_date" : "major",
        updatedAt: now,
      })
      .where(eq(extensions.id, item.id));
  }
  if (targets.length) {
    await addLog(
      "OK",
      "updater",
      `${targets.length} extensão(ões) segura(s) atualizada(s): ${targets.map((t) => `${t.name} → ${t.recommendedVersion}`).join(", ")}.`
    );
  }
  const updated = await db.select().from(extensions).orderBy(asc(extensions.category), asc(extensions.name));
  return NextResponse.json({ updatedCount: targets.length, extensions: updated });
}
