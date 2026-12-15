import { NextRequest, NextResponse } from "next/server";
import { readStickerFile } from "@/lib/sticker-engine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const buf = await readStickerFile(name);
  if (!buf) {
    return NextResponse.json({ error: "Figurinha não encontrada." }, { status: 404 });
  }
  const download = req.nextUrl.searchParams.get("download") === "1";
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(buf.length),
      "Cache-Control": "public, max-age=3600",
      ...(download ? { "Content-Disposition": `attachment; filename="${name}"` } : {}),
    },
  });
}
