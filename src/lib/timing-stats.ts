import type { StickerJobRow } from "@/db/schema";

export interface CommandTimingSummary {
  command: string;
  count: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  p95Ms: number;
  lastMs: number;
  avgBytes: number;
  avgDecodeMs: number;
  avgResizeMs: number;
  avgOverlayMs: number;
  avgEncodeMs: number;
  avgExifMs: number;
}

export function computeTimingSummary(jobs: StickerJobRow[]) {
  const ordered = [...jobs].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const byCmd = new Map<string, StickerJobRow[]>();
  for (const job of ordered) {
    const list = byCmd.get(job.command) || [];
    list.push(job);
    byCmd.set(job.command, list);
  }
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const byCommand: CommandTimingSummary[] = [...byCmd.entries()]
    .map(([command, list]) => {
      const totals = list.map((j) => j.totalMs).sort((a, b) => a - b);
      const avg = (fn: (j: StickerJobRow) => number) => list.reduce((acc, j) => acc + fn(j), 0) / list.length;
      const p95 = totals[Math.min(totals.length - 1, Math.floor(totals.length * 0.95))];
      return {
        command,
        count: list.length,
        avgMs: round1(avg((j) => j.totalMs)),
        minMs: round1(totals[0]),
        maxMs: round1(totals[totals.length - 1]),
        p95Ms: round1(p95),
        lastMs: round1(list[list.length - 1].totalMs),
        avgBytes: Math.round(avg((j) => j.outputBytes)),
        avgDecodeMs: round1(avg((j) => j.decodeMs)),
        avgResizeMs: round1(avg((j) => j.resizeMs)),
        avgOverlayMs: round1(avg((j) => j.overlayMs)),
        avgEncodeMs: round1(avg((j) => j.encodeMs)),
        avgExifMs: round1(avg((j) => j.exifMs)),
      };
    })
    .sort((a, b) => b.count - a.count || a.avgMs - b.avgMs);

  const totalCount = jobs.length;
  const standardCount = jobs.filter((j) => j.isStandard512 && j.withinLimit).length;
  const overallAvgMs = totalCount ? round1(jobs.reduce((a, j) => a + j.totalMs, 0) / totalCount) : 0;
  const fastestMs = totalCount ? round1(Math.min(...jobs.map((j) => j.totalMs))) : 0;
  const avgOutputBytes = totalCount ? Math.round(jobs.reduce((a, j) => a + j.outputBytes, 0) / totalCount) : 0;

  return {
    totalCount,
    standardCount,
    compliancePct: totalCount ? Math.round((standardCount / totalCount) * 100) : 100,
    overallAvgMs,
    fastestMs,
    avgOutputBytes,
    byCommand,
  };
}
