import { NextRequest, NextResponse } from "next/server";
import { BOT_VERSION, buildBotZip } from "@/lib/bot-package";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const layout = req.nextUrl.searchParams.get("layout") === "subfolder" ? "subfolder" : "root";
    const includeScripts = req.nextUrl.searchParams.get("scripts") !== "0";
    const onlyChanged = req.nextUrl.searchParams.get("changed") === "1";

    const buf = await buildBotZip({ layout, includeScripts, onlyChanged });
    const suffix = onlyChanged ? "apenas-alterados" : layout === "subfolder" ? "pasta-bmax-2.0" : "attbot-completo";
    const filename = `bmax-2.0-v${BOT_VERSION}-${suffix}.zip`;

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(buf.length),
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao gerar ZIP." }, { status: 500 });
  }
}
