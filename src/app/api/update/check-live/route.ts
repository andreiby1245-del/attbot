import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { dependencyChecks } from "@/db/schema";
import { BASE_REPO, BOT_VERSION } from "@/lib/bot-package";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await ensureSeeded();
    const deps = await db.select().from(dependencyChecks).orderBy(asc(dependencyChecks.id));
    const now = new Date();

    const npmResults = await Promise.all(
      deps.map(async (dep) => {
        try {
          const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(dep.packageName)}/latest`, {
            signal: AbortSignal.timeout(7000),
            headers: { Accept: "application/json", "User-Agent": "bmax-studio/2.9.0" },
          });
          if (!res.ok) return { dep, latest: dep.latestNpmVersion, ok: false };
          const json = await res.json();
          const latest = typeof json?.version === "string" ? json.version : dep.latestNpmVersion;
          await db
            .update(dependencyChecks)
            .set({ latestNpmVersion: latest, checkedAt: now })
            .where(eq(dependencyChecks.id, dep.id));
          return { dep, latest, ok: true };
        } catch {
          return { dep, latest: dep.latestNpmVersion, ok: false };
        }
      })
    );

    let github: {
      ok: boolean;
      repo: string;
      latestCommitSha: string | null;
      latestCommitMessage: string | null;
      latestCommitDate: string | null;
      remoteVersion: string | null;
    } = {
      ok: false,
      repo: BASE_REPO,
      latestCommitSha: null,
      latestCommitMessage: null,
      latestCommitDate: null,
      remoteVersion: null,
    };

    try {
      const [cRes, pRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${BASE_REPO}/commits?sha=main&per_page=1`, {
          signal: AbortSignal.timeout(7000),
          headers: { Accept: "application/vnd.github+json", "User-Agent": "bmax-studio/2.9.0" },
        }),
        fetch(`https://raw.githubusercontent.com/${BASE_REPO}/main/package.json`, {
          signal: AbortSignal.timeout(7000),
          headers: { "User-Agent": "bmax-studio/2.9.0" },
        }),
      ]);
      if (cRes.ok) {
        const commits = await cRes.json();
        const c = commits?.[0];
        github.ok = true;
        github.latestCommitSha = c?.sha ? String(c.sha).slice(0, 7) : null;
        github.latestCommitMessage = c?.commit?.message ? String(c.commit.message).split("\n")[0].slice(0, 120) : null;
        github.latestCommitDate = c?.commit?.committer?.date || null;
      }
      if (pRes.ok) {
        const pkg = await pRes.json();
        github.remoteVersion = typeof pkg?.version === "string" ? pkg.version : null;
      }
    } catch {
      github = { ...github, ok: false };
    }

    const updatedDeps = await db.select().from(dependencyChecks).orderBy(asc(dependencyChecks.id));
    return NextResponse.json({
      checkedAt: now.toISOString(),
      targetVersion: BOT_VERSION,
      npmReachable: npmResults.some((r) => r.ok),
      github,
      dependencies: updatedDeps,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao verificar atualizações." }, { status: 500 });
  }
}
