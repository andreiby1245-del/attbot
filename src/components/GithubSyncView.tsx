"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  GitCommitHorizontal,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type { BotChangelog, BotSettings, GitHubCheckPayload, SyncRun } from "./types";
import { Badge, ToggleSwitch } from "./ui";
import { formatBytes, formatDateTime, formatMs } from "@/lib/format";

const PIPELINE_STEPS = [
  { id: 1, title: "1. Comparar SHA-1", desc: "Consulta GitHub (ETag) e baixa só o que mudou para pasta temporária." },
  { id: 2, title: "2. Validar sintaxe", desc: "Roda node --check em cada .mjs e JSON.parse antes de tocar no bot." },
  { id: 3, title: "3. Backup & troca atômica", desc: "Salva em backups/ e renomeia .novo sem nunca tocar em sessao-whatsapp/." },
  { id: 4, title: "4. Hot-reload / Aviso @todos", desc: "Aplica ao vivo ou religa via main.mjs (exit 75/76) e avisa o grupo." },
];

export function GithubSyncView({
  settings,
  syncRuns,
  changelog,
  ghCheck,
  checking,
  syncing,
  onCheck,
  onSync,
  onRollback,
  onUpdateSettings,
  onToast,
}: {
  settings: BotSettings;
  syncRuns: SyncRun[];
  changelog: BotChangelog;
  ghCheck: GitHubCheckPayload | null;
  checking: boolean;
  syncing: boolean;
  onCheck: (silent?: boolean) => Promise<void>;
  onSync: (opts?: { mode?: "auto" | "hot_reload" | "supervised_restart"; notifyGroups?: boolean }) => Promise<void>;
  onRollback: () => Promise<void>;
  onUpdateSettings: (patch: Partial<BotSettings>) => Promise<void>;
  onToast: (kind: "success" | "error" | "info", message: string) => void;
}) {
  const [repoSlug, setRepoSlug] = useState(settings.repoSlug);
  const [repoBranch, setRepoBranch] = useState(settings.repoBranch);
  const [repoPath, setRepoPath] = useState(settings.repoPath);
  const [intervalMin, setIntervalMin] = useState(settings.checkIntervalMin);
  const [saving, setSaving] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [diffFilter, setDiffFilter] = useState<"changed" | "all">("changed");
  const [rollingBack, setRollingBack] = useState(false);
  const [originUrl] = useState(() =>
    typeof window !== "undefined" ? `${window.location.origin}/api/update` : "/api/update"
  );

  useEffect(() => {
    if (!ghCheck && !checking) {
      void onCheck(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveOrigin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateSettings({
        repoSlug,
        repoBranch,
        repoPath,
        checkIntervalMin: Number(intervalMin) || 10,
      });
      onToast("success", "Origem do GitHub salva. O bot continuará buscando atualizações nela.");
      await onCheck();
    } finally {
      setSaving(false);
    }
  };

  const copyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(originUrl);
      setCopiedUrl(true);
      onToast("success", "Endereço /api/update copiado!");
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onToast("info", originUrl);
    }
  };

  const visibleDiff = (ghCheck?.diff ?? []).filter((d) =>
    diffFilter === "changed" ? d.status !== "igual" : true
  );

  return (
    <div className="animate-view space-y-6">
      {/* Zero-downtime Pipeline Banner */}
      <section className="card-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold text-slate-900">
                Importação automática sem perder a conexão do WhatsApp
              </h2>
              <Badge tone="emerald">
                <ShieldCheck className="h-3 w-3" />
                Zero novo QR Code
              </Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              O supervisor <code className="font-mono text-slate-700">main.mjs</code> mantém a janela aberta e o{" "}
              <code className="font-mono text-slate-700">updater.mjs</code> continua buscando novas versões direto de{" "}
              <strong className="text-slate-800">{settings.repoSlug}</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checking}
              onClick={() => void onCheck()}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
              {checking ? "Verificando..." : "Verificar GitHub"}
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void onSync({ mode: "auto" })}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              <Zap className="h-3.5 w-3.5" />
              {syncing ? "Importando..." : "Importar & atualizar agora"}
            </button>
            <button
              type="button"
              disabled={rollingBack || syncing}
              onClick={async () => {
                setRollingBack(true);
                try {
                  await onRollback();
                } finally {
                  setRollingBack(false);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {rollingBack ? "Restaurando..." : "Rollback"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STEPS.map((step) => (
            <div
              key={step.id}
              className={`rounded-xl border p-3.5 transition ${
                syncing
                  ? "border-emerald-300 bg-emerald-50/40"
                  : "border-slate-200/80 bg-slate-50/60"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{step.title}</span>
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">{step.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 font-medium text-slate-700">
            <Lock className="h-3.5 w-3.5 text-emerald-700" />
            Nunca sobrescritos:
          </span>
          {changelog.protectedPaths.map((p) => (
            <code key={p} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
              {p}
            </code>
          ))}
        </div>
      </section>

      {ghCheck?.warning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{ghCheck.warning}</span>
        </div>
      )}

      {/* Config + Export/Publish to GitHub */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form onSubmit={handleSaveOrigin} className="card-surface space-y-4 p-5 lg:col-span-6">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">Origem &amp; automação contínua</h3>
            <p className="text-xs text-slate-500">
              Migrado automaticamente de <code className="font-mono">meurepositoriob/bmax-2.0</code> para a raiz de{" "}
              <code className="font-mono">attbot</code>
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Repositório GitHub</label>
              <input
                type="text"
                value={repoSlug}
                onChange={(e) => setRepoSlug(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Branch</label>
              <input
                type="text"
                value={repoBranch}
                onChange={(e) => setRepoBranch(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subpasta <span className="text-slate-400">(vazio = raiz do repo)</span>
              </label>
              <input
                type="text"
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                placeholder="raiz (recomendado para attbot)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Intervalo (min)</label>
              <input
                type="number"
                min={5}
                max={720}
                value={intervalMin}
                onChange={(e) => setIntervalMin(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs tabular-nums focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-slate-800">Importar automaticamente novas versões</p>
                <p className="text-slate-500">Busca commits novos no GitHub e aplica sozinho</p>
              </div>
              <ToggleSwitch
                checked={settings.autoImport}
                onChange={(v) => void onUpdateSettings({ autoImport: v })}
                label="Importar automaticamente"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-slate-800">Hot-reload sem reiniciar o socket</p>
                <p className="text-slate-500">Para extras.mjs, painel (.html/.css/.js) e novidades.json</p>
              </div>
              <ToggleSwitch
                checked={settings.hotReload}
                onChange={(v) => void onUpdateSettings({ hotReload: v })}
                label="Hot-reload"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-slate-800">Rollback automático se falhar no boot</p>
                <p className="text-slate-500">Restaura o último backup e marca o hash rejeitado</p>
              </div>
              <ToggleSwitch
                checked={settings.autoRollback}
                onChange={(v) => void onUpdateSettings({ autoRollback: v })}
                label="Rollback automático"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-slate-800">Notificar grupos com @todos após atualizar</p>
                <p className="text-slate-500">Envia novidades.json mencionando todos os participantes</p>
              </div>
              <ToggleSwitch
                checked={settings.notifyGroupsOnUpdate}
                onChange={(v) => void onUpdateSettings({ notifyGroupsOnUpdate: v })}
                label="Notificar grupos"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Salvando..." : "Salvar origem"}
            </button>
          </div>
        </form>

        <section className="card-surface flex flex-col justify-between space-y-4 p-5 lg:col-span-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Publicar v{changelog.version} no seu bot / GitHub
                </h3>
                <p className="text-xs text-slate-500">
                  Compatível com o <code className="font-mono">updater.mjs</code> já instalado no seu PC (v2.2+)
                </p>
              </div>
              <Badge tone="emerald">
                GitHub v{ghCheck?.remoteVersion ?? settings.repoVersion} → v{changelog.version}
              </Badge>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-semibold text-slate-800">Caminho A · Importar direto pelo painel do PC</p>
              <p className="mt-0.5 text-[11.5px] text-slate-500">
                Em <code className="font-mono">http://127.0.0.1:3001</code> → Atualizações → Painel online, cole a URL abaixo:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <input
                  readOnly
                  value={originUrl}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => void copyEndpoint()}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? "Copiado" : "Copiar"}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
              <p className="text-xs font-semibold text-slate-900">
                Caminho B · Subir para andreiby1245-del/attbot (recomendado)
              </p>
              <p className="mt-0.5 text-[11.5px] text-slate-600">
                Baixe o ZIP sem <code className="font-mono">config.json</code>, envie os arquivos na raiz do GitHub e as próximas atualizações serão puxadas automaticamente pelo bot.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href="/api/update/zip?layout=root"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  ZIP raiz (attbot)
                </a>
                <a
                  href="/api/update/zip?layout=folder"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  ZIP pasta bmax-2.0/
                </a>
                <a
                  href="/api/update/zip?layout=root&mode=full"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Completo (+ .bat/.sh)
                </a>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
            <span className="text-slate-500">
              {ghCheck?.live ? "Conectado ao vivo à API do GitHub" : "Snapshot do repositório"}
            </span>
            <a
              href={`https://github.com/${settings.repoSlug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Abrir no GitHub
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>
      </div>

      {/* Live File Diff + Recent Commits */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="card-surface overflow-hidden lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-emerald-700" />
              <div>
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Comparação de arquivos (git blob SHA-1)
                </h3>
                <p className="text-xs text-slate-500">
                  {ghCheck
                    ? `${ghCheck.summary.newInPackage} novos · ${ghCheck.summary.modified} alterados · ${ghCheck.summary.unchanged} idênticos preservados`
                    : "Carregando comparação com o repositório..."}
                </p>
              </div>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setDiffFilter("changed")}
                className={`cursor-pointer rounded-md px-2.5 py-1 ${diffFilter === "changed" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"}`}
              >
                Mudanças
              </button>
              <button
                type="button"
                onClick={() => setDiffFilter("all")}
                className={`cursor-pointer rounded-md px-2.5 py-1 ${diffFilter === "all" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"}`}
              >
                Todos ({ghCheck?.diff.length ?? 0})
              </button>
            </div>
          </div>
          <div className="thin-scroll max-h-[340px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Arquivo</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Aplicação</th>
                  <th className="px-3 py-2.5">SHA-1</th>
                  <th className="px-5 py-2.5 text-right">Tamanho</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleDiff.map((f) => (
                  <tr key={f.name} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2 font-mono font-medium text-slate-900">{f.name}</td>
                    <td className="px-3 py-2">
                      {f.status === "novo_v3" ? (
                        <Badge tone="emerald">Novo v3.0</Badge>
                      ) : f.status === "alterado" ? (
                        <Badge tone="amber">Atualizado</Badge>
                      ) : f.status === "somente_github" ? (
                        <Badge tone="sky">No GitHub</Badge>
                      ) : (
                        <Badge tone="neutral">Preservado</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                      {f.hotReloadable ? "Hot-reload" : "Supervisor (exit 75)"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                      {(f.localSha ?? f.remoteSha ?? "").slice(0, 7)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-2 text-right font-mono tabular-nums text-slate-600">
                      {formatBytes(f.localSize || f.remoteSize)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card-surface p-5 lg:col-span-4">
          <div className="mb-3 flex items-center gap-2">
            <GitCommitHorizontal className="h-4 w-4 text-emerald-700" />
            <h3 className="text-[15px] font-semibold text-slate-900">Commits no GitHub</h3>
          </div>
          <div className="space-y-3">
            {(ghCheck?.commits ?? []).map((c) => (
              <a
                key={c.sha}
                href={c.url}
                target="_blank"
                rel="noreferrer"
                className="block rounded-xl border border-slate-200/80 p-3 transition hover:border-emerald-300 hover:bg-emerald-50/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                    {c.shortSha}
                  </code>
                  <span className="text-[11px] text-slate-400">{formatDateTime(c.date)}</span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-slate-900">{c.message}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">por {c.author}</p>
              </a>
            ))}
          </div>
        </section>
      </div>

      {/* Sync Runs History */}
      <section className="card-surface overflow-hidden">
        <div className="border-b border-slate-100 p-5">
          <h3 className="text-[15px] font-semibold text-slate-900">Histórico de sincronizações</h3>
          <p className="text-xs text-slate-500">Todas as importações e rollbacks registrados no banco</p>
        </div>
        <div className="thin-scroll overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Versão</th>
                <th className="px-3 py-3">Commit</th>
                <th className="px-3 py-3">Modo</th>
                <th className="px-3 py-3">Arquivos</th>
                <th className="px-3 py-3">Sessão</th>
                <th className="px-3 py-3">Duração</th>
                <th className="px-5 py-3 text-right">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {syncRuns.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-5 py-3 font-mono font-semibold text-slate-900">
                    v{r.fromVersion} → v{r.toVersion}
                  </td>
                  <td className="px-3 py-3">
                    <span className="font-mono text-slate-700">{r.commitSha}</span>{" "}
                    <span className="text-slate-500">· {r.commitMessage}</span>
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={r.mode === "rollback" ? "amber" : r.mode === "hot_reload" ? "sky" : "emerald"}>
                      {r.mode === "hot_reload" ? "Hot-reload" : r.mode === "rollback" ? "Rollback" : "Supervisionado"}
                    </Badge>
                  </td>
                  <td className="px-3 py-3 font-mono tabular-nums text-slate-700">{r.filesChanged}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-emerald-700">
                    {r.sessionPreserved ? "✓ Preservada" : "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono tabular-nums text-slate-600">
                    {formatMs(r.durationMs)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right text-slate-500">
                    {formatDateTime(r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
