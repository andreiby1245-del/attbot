import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  BOT_VERSION,
  isUpdatableBotFile,
  listBotPackageFiles,
  readBotChangelog,
  readBotPackageFile,
} from "@/lib/bot-files";

export const dynamic = "force-dynamic";

/**
 * Endpoint compatível com o updater.mjs nativo do Bmax 2.0 (andreiby1245-del/attbot).
 * - GET /api/update              -> manifesto { version, notes, files: [{ name, type, sha, size }] }
 * - GET /api/update?file=x.mjs   -> bytes brutos do arquivo (SHA-1 git blob idêntico ao manifesto)
 */
export async function GET(req: NextRequest) {
  const fileName = req.nextUrl.searchParams.get("file");
  if (fileName !== null) {
    if (!isUpdatableBotFile(fileName)) {
      return NextResponse.json({ error: "Arquivo não permitido ou protegido." }, { status: 400 });
    }
    const buf = await readBotPackageFile(fileName, false);
    if (!buf) {
      return NextResponse.json({ error: "Arquivo não encontrado no pacote." }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(buf.length),
        "Cache-Control": "no-store",
        "X-Bot-Version": BOT_VERSION,
      },
    });
  }

  const [files, changelog] = await Promise.all([listBotPackageFiles(false), readBotChangelog()]);
  const manifestFiles = files.map(({ name, type, sha, size }) => ({ name, type, sha, size }));
  const etag = `"${createHash("sha1")
    .update(manifestFiles.map((f) => `${f.name}:${f.sha}`).join("|"))
    .digest("hex")}"`;

  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  const notes = changelog.highlights.map((h) => `• ${h}`).join("\n");
  return NextResponse.json(
    {
      version: BOT_VERSION,
      repo: changelog.repo,
      branch: changelog.branch,
      releasedAt: changelog.releasedAt,
      notes,
      summary: changelog.summary,
      protectedPaths: changelog.protectedPaths,
      files: manifestFiles,
    },
    {
      headers: {
        ETag: etag,
        "Cache-Control": "no-store",
      },
    }
  );
}
