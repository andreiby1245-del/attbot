import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { stickerJobs } from "@/db/schema";
import { ensureSeeded } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const cmd = req.nextUrl.searchParams.get("command")?.trim() || "";
  const kind = req.nextUrl.searchParams.get("kind")?.trim() || "";
  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";

  const all = await db.select().from(stickerJobs).orderBy(desc(stickerJobs.createdAt), desc(stickerJobs.id)).limit(150);
  const filtered = all.filter((item) => {
    if (cmd && cmd !== "all" && item.command !== cmd) return false;
    if (kind && kind !== "all" && item.kind !== kind) return false;
    if (q && !`${item.title} ${item.command} ${item.requestedBy} ${item.groupName}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return NextResponse.json({ stickers: filtered, total: all.length });
}
