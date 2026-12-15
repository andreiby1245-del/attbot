import { NextRequest, NextResponse } from "next/server";
import { buildOtaManifest, readBotPackageFile } from "@/lib/bot-package";

export const dynamic = "force-dynamic";

/**
 * Endpoint OTA 100% compatível com o `updater.mjs` do Bmax 2.0:
 *  - GET /api/update              → { version, notes, files: [{ name, type, sha, size }] }
 *  - GET /api/update?file=x.mjs   → bytes exatos do arquivo (SHA-1 git blob idêntico ao manifesto)
 */
export async function GET(req: NextRequest) {
  const fileName = req.nextUrl.searchParams.get("file");
  if (fileName) {
    const entry = await readBotPackageFile(fileName, true);
    if (!entry) {
      return NextResponse.json({ error: "Arquivo não encontrado ou protegido." }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(entry.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(entry.buffer.length),
        "X-Git-Blob-Sha": entry.sha,
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    });
  }

  const manifest = await buildOtaManifest();
  const inm = req.headers.get("if-none-match");
  if (inm && inm === manifest.etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: manifest.etag } });
  }
  return NextResponse.json(
    {
      version: manifest.version,
      notes: manifest.notes,
      repo: manifest.repo,
      files: manifest.files,
    },
    {
      status: 200,
      headers: {
        ETag: manifest.etag,
        "Cache-Control": "no-cache",
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}
