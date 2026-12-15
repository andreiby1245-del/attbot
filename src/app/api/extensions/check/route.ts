import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { extensions } from "@/db/schema";
import { addLog, ensureSeeded } from "@/lib/db-helpers";
import { classifyUpdate, fetchNpmLatest } from "@/lib/npm-check";

export const dynamic = "force-dynamic";

export async function POST() {
  await ensureSeeded();
  const rows = await db.select().from(extensions);
  const now = new Date();
  let liveChecked = 0;

  await Promise.all(
    rows.map(async (row) => {
      if (row.category !== "npm") {
        await db.update(extensions).set({ lastCheckedAt: now }).where(eq(extensions.id, row.id));
        return;
      }
      const tags = await fetchNpmLatest(row.name);
      if (!tags.latest) {
        await db.update(extensions).set({ lastCheckedAt: now }).where(eq(extensions.id, row.id));
        return;
      }
      liveChecked += 1;
      const latest = tags.latest;
      const recommended = row.name === "protobufjs" && tags.latest7 ? tags.latest7 : latest;
      const kind = classifyUpdate(row.currentVersion, latest);
      const status =
        kind === "up_to_date"
          ? "updated"
          : kind === "major" && classifyUpdate(row.currentVersion, recommended) === "up_to_date"
            ? "caution"
            : kind === "major"
              ? "caution"
              : "available";
      await db
        .update(extensions)
        .set({
          latestVersion: latest,
          recommendedVersion: recommended,
          updateType: kind,
          status,
          lastCheckedAt: now,
          updatedAt: now,
        })
        .where(eq(extensions.id, row.id));
    })
  );

  await addLog("INFO", "updater", `Registro npm consultado ao vivo: ${liveChecked} pacote(s) verificado(s).`);
  const updated = await db.select().from(extensions).orderBy(asc(extensions.category), asc(extensions.name));
  return NextResponse.json({ liveChecked, extensions: updated });
}
