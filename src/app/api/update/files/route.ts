import { NextRequest, NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { dependencyChecks } from "@/db/schema";
import {
  BASE_COMMIT,
  BASE_REPO,
  BASE_REPO_VERSION,
  BOT_VERSION,
  FILE_CHANGE_NOTES,
  listBotPackageFiles,
  readBotPackageFile,
  UPDATE_NOTES,
} from "@/lib/bot-package";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const file = req.nextUrl.searchParams.get("file");
    if (file) {
      const entry = await readBotPackageFile(file, false);
      if (!entry) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
      if (req.nextUrl.searchParams.get("download") === "1") {
        return new NextResponse(new Uint8Array(entry.buffer), {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Content-Disposition": `attachment; filename="${file}"`,
            "Cache-Control": "no-store",
          },
        });
      }
      const text = entry.buffer.toString("utf8");
      return NextResponse.json({
        name: file,
        sha: entry.sha,
        size: entry.buffer.length,
        lines: text.split("\n").length,
        summary: FILE_CHANGE_NOTES[file] || null,
        content: text.length > 180_000 ? text.slice(0, 180_000) + "\n// ... (truncado na visualização)" : text,
      });
    }

    await ensureSeeded();
    const [files, dependencies] = await Promise.all([
      listBotPackageFiles(),
      db.select().from(dependencyChecks).orderBy(asc(dependencyChecks.id)),
    ]);

    return NextResponse.json({
      repo: BASE_REPO,
      baseCommit: BASE_COMMIT,
      fromVersion: BASE_REPO_VERSION,
      toVersion: BOT_VERSION,
      notes: UPDATE_NOTES,
      files,
      dependencies,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao listar arquivos." }, { status: 500 });
  }
}
