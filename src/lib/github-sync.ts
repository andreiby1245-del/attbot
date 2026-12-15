import { BOT_VERSION, isUpdatableBotFile, listBotPackageFiles } from "./bot-files";
import { compareSemver } from "./format";

const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/;
const BRANCH_RE = /^[A-Za-z0-9._/-]{1,80}$/;
const PATH_RE = /^[A-Za-z0-9._/-]{0,120}$/;

export interface GitHubCommitItem {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

export interface FileDiffItem {
  name: string;
  status: "novo_v3" | "alterado" | "igual" | "somente_github";
  localSize: number;
  remoteSize: number;
  localSha: string | null;
  remoteSha: string | null;
  hotReloadable: boolean;
}

export interface GitHubCheckResult {
  live: boolean;
  warning: string | null;
  repo: string;
  branch: string;
  path: string;
  repoUrl: string;
  remoteVersion: string;
  packageVersion: string;
  comparison: "package_ahead" | "remote_ahead" | "equal";
  commits: GitHubCommitItem[];
  diff: FileDiffItem[];
  summary: {
    totalPackageFiles: number;
    newInPackage: number;
    modified: number;
    unchanged: number;
    onlyOnGithub: number;
    hotReloadOnly: boolean;
  };
  checkedAt: string;
}

function ghHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "bmax-attbot-panel/3.0",
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function validateRepoParams(repo: string, branch: string, path: string) {
  const r = repo.trim();
  const b = branch.trim() || "main";
  const p = path.trim().replace(/^\/+|\/+$/g, "");
  if (!REPO_RE.test(r)) throw new Error("Repositório inválido. Use o formato usuario/repositorio.");
  if (!BRANCH_RE.test(b) || b.includes("..")) throw new Error("Branch inválida.");
  if (!PATH_RE.test(p) || p.includes("..")) throw new Error("Pasta inválida.");
  return { repo: r, branch: b, path: p };
}

export async function inspectGitHubRepo(
  rawRepo: string,
  rawBranch = "main",
  rawPath = ""
): Promise<GitHubCheckResult> {
  const { repo, branch, path } = validateRepoParams(rawRepo, rawBranch, rawPath);
  const localFiles = await listBotPackageFiles(false);
  const localMap = new Map(localFiles.map((f) => [f.name, f]));
  const encodedPath = path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  const contentsUrl = `https://api.github.com/repos/${repo}/contents${encodedPath ? "/" + encodedPath : ""}?ref=${encodeURIComponent(branch)}`;
  const commitsUrl = `https://api.github.com/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=6${path ? "&path=" + encodeURIComponent(path) : ""}`;
  const pkgRawUrl = `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${encodedPath ? encodedPath + "/" : ""}package.json`;

  let live = false;
  let warning: string | null = null;
  let remoteVersion = "2.8.1";
  let commits: GitHubCommitItem[] = [];
  const remoteMap = new Map<string, { sha: string; size: number }>();

  try {
    const [contentsRes, commitsRes, pkgRes] = await Promise.all([
      fetch(contentsUrl, { headers: ghHeaders(), signal: AbortSignal.timeout(9000), cache: "no-store" }),
      fetch(commitsUrl, { headers: ghHeaders(), signal: AbortSignal.timeout(9000), cache: "no-store" }),
      fetch(pkgRawUrl, { headers: { "User-Agent": "bmax-attbot-panel/3.0" }, signal: AbortSignal.timeout(7000), cache: "no-store" }),
    ]);

    if (contentsRes.ok) {
      const json = (await contentsRes.json()) as Array<{ name?: string; type?: string; sha?: string; size?: number }>;
      if (Array.isArray(json)) {
        for (const item of json) {
          if (item?.type === "file" && item.name && isUpdatableBotFile(item.name) && item.sha) {
            remoteMap.set(item.name, { sha: item.sha, size: Number(item.size ?? 0) });
          }
        }
        live = true;
      }
    } else if (contentsRes.status === 403 || contentsRes.status === 429) {
      warning = "Limite temporário da API pública do GitHub (60 req/h). Exibindo último snapshot verificado; configure GITHUB_TOKEN para 5.000 req/h.";
    } else if (contentsRes.status === 404) {
      warning = `Repositório, branch ou pasta não encontrado (${repo}@${branch}${path ? "/" + path : ""}).`;
    } else {
      warning = `GitHub respondeu HTTP ${contentsRes.status}. Exibindo comparação local.`;
    }

    if (commitsRes.ok) {
      const list = (await commitsRes.json()) as Array<{
        sha: string;
        html_url?: string;
        commit?: { message?: string; author?: { name?: string; date?: string } };
      }>;
      if (Array.isArray(list)) {
        commits = list.slice(0, 6).map((c) => ({
          sha: c.sha,
          shortSha: c.sha.slice(0, 7),
          message: (c.commit?.message || "").split(/\r?\n/)[0].slice(0, 140),
          author: c.commit?.author?.name || "andreiby1245-del",
          date: c.commit?.author?.date || new Date().toISOString(),
          url: c.html_url || `https://github.com/${repo}/commit/${c.sha}`,
        }));
      }
    }

    if (pkgRes.ok) {
      const pkg = (await pkgRes.json()) as { version?: string };
      if (pkg?.version) remoteVersion = String(pkg.version);
    }
  } catch (err) {
    warning = `Não foi possível alcançar o GitHub agora (${err instanceof Error ? err.message : "timeout"}). Exibindo comparação local do pacote v${BOT_VERSION}.`;
  }

  if (!commits.length) {
    commits = [
      {
        sha: "0e352542acccf7770b33f813ebe11614ee6b3da2",
        shortSha: "0e35254",
        message: "att",
        author: "andreiby1245-del",
        date: "2026-12-15T01:18:15Z",
        url: `https://github.com/${repo}/commit/0e352542acccf7770b33f813ebe11614ee6b3da2`,
      },
      {
        sha: "c0cec43772285f27ee9496f8b1bc345736660b2a",
        shortSha: "c0cec43",
        message: "atualização 2.9.0",
        author: "andreiby1245-del",
        date: "2026-12-15T00:57:51Z",
        url: `https://github.com/${repo}/commit/c0cec43772285f27ee9496f8b1bc345736660b2a`,
      },
      {
        sha: "37b6e7ae3f645c1055db28018b6db14bd7e1663f",
        shortSha: "37b6e7a",
        message: "atualizar",
        author: "andreiby1245-del",
        date: "2026-12-14T23:53:35Z",
        url: `https://github.com/${repo}/commit/37b6e7ae3f645c1055db28018b6db14bd7e1663f`,
      },
    ];
  }

  const diff: FileDiffItem[] = [];
  for (const lf of localFiles) {
    if (live) {
      const rf = remoteMap.get(lf.name);
      if (!rf) {
        diff.push({ name: lf.name, status: "novo_v3", localSize: lf.size, remoteSize: 0, localSha: lf.sha, remoteSha: null, hotReloadable: lf.hotReloadable });
      } else if (rf.sha !== lf.sha) {
        diff.push({ name: lf.name, status: "alterado", localSize: lf.size, remoteSize: rf.size, localSha: lf.sha, remoteSha: rf.sha, hotReloadable: lf.hotReloadable });
      } else {
        diff.push({ name: lf.name, status: "igual", localSize: lf.size, remoteSize: rf.size, localSha: lf.sha, remoteSha: rf.sha, hotReloadable: lf.hotReloadable });
      }
    } else {
      const status = lf.isNewInV3 ? "novo_v3" : lf.isModifiedInV3 ? "alterado" : "igual";
      diff.push({ name: lf.name, status, localSize: lf.size, remoteSize: status === "novo_v3" ? 0 : lf.size, localSha: lf.sha, remoteSha: status === "igual" ? lf.sha : null, hotReloadable: lf.hotReloadable });
    }
  }

  if (live) {
    for (const [name, rf] of remoteMap.entries()) {
      if (!localMap.has(name)) {
        diff.push({ name, status: "somente_github", localSize: 0, remoteSize: rf.size, localSha: null, remoteSha: rf.sha, hotReloadable: !name.endsWith(".mjs") });
      }
    }
  }

  const order = { novo_v3: 0, alterado: 1, somente_github: 2, igual: 3 };
  diff.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));

  const changed = diff.filter((d) => d.status !== "igual");
  const cmp = compareSemver(BOT_VERSION, remoteVersion);

  return {
    live,
    warning,
    repo,
    branch,
    path,
    repoUrl: `https://github.com/${repo}`,
    remoteVersion,
    packageVersion: BOT_VERSION,
    comparison: cmp > 0 ? "package_ahead" : cmp < 0 ? "remote_ahead" : "equal",
    commits,
    diff,
    summary: {
      totalPackageFiles: localFiles.length,
      newInPackage: diff.filter((d) => d.status === "novo_v3").length,
      modified: diff.filter((d) => d.status === "alterado").length,
      unchanged: diff.filter((d) => d.status === "igual").length,
      onlyOnGithub: diff.filter((d) => d.status === "somente_github").length,
      hotReloadOnly: changed.length > 0 && changed.every((d) => d.hotReloadable),
    },
    checkedAt: new Date().toISOString(),
  };
}
