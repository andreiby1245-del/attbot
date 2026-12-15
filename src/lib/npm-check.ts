import { compareSemver } from "./format";

export async function fetchNpmLatest(pkgName: string): Promise<{ latest: string | null; latest7?: string | null }> {
  if (!/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(pkgName)) {
    return { latest: null };
  }
  try {
    const res = await fetch(`https://registry.npmjs.org/-/package/${encodeURIComponent(pkgName)}/dist-tags`, {
      headers: { Accept: "application/json", "User-Agent": "bmax-attbot-panel/3.0" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return { latest: null };
    const tags = (await res.json()) as Record<string, string>;
    return { latest: tags.latest ?? null, latest7: tags["latest-7"] ?? null };
  } catch {
    return { latest: null };
  }
}

export function classifyUpdate(current: string, target: string): "up_to_date" | "patch" | "minor" | "major" {
  if (compareSemver(current, target) >= 0) return "up_to_date";
  const parse = (v: string) =>
    v.replace(/^[^0-9]*/, "").split("-")[0].split(".").map((n) => Number.parseInt(n, 10) || 0);
  const [cMaj = 0, cMin = 0] = parse(current);
  const [tMaj = 0, tMin = 0] = parse(target);
  if (tMaj > cMaj) return "major";
  if (tMin > cMin) return "minor";
  return "patch";
}
