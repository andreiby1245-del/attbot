import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { BOT_VERSION, listBotPackageFiles, readBotPackageFile } from "@/lib/bot-files";

export const dynamic = "force-dynamic";

/**
 * Gera o pacote .zip real do Bmax 2.0 v3.0.0 pronto para subir no GitHub
 * (andreiby1245-del/attbot na raiz ou em bmax-2.0/). Nunca inclui config.json
 * nem sessao-whatsapp/ para preservar a conexão e as configurações do usuário.
 */
export async function GET(req: NextRequest) {
  const layout = req.nextUrl.searchParams.get("layout") === "folder" ? "folder" : "root";
  const includeLaunchers = req.nextUrl.searchParams.get("mode") === "full";
  const files = await listBotPackageFiles(includeLaunchers);

  const zip = new JSZip();
  const target = layout === "folder" ? zip.folder("bmax-2.0")! : zip;

  for (const entry of files) {
    const buf = await readBotPackageFile(entry.name, includeLaunchers);
    if (buf) target.file(entry.name, buf);
  }

  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  const suffix = layout === "folder" ? "bmax-2.0" : includeLaunchers ? "completo" : "attbot-github";
  const filename = `bmax-v${BOT_VERSION}-${suffix}.zip`;

  return new NextResponse(new Uint8Array(out), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(out.length),
      "Cache-Control": "no-store",
    },
  });
}
