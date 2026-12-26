"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Download,
  ExternalLink,
  GitBranch,
  LayoutDashboard,
  Megaphone,
  Menu,
  Package,
  RefreshCw,
  ShieldCheck,
  Sticker,
  TerminalSquare,
  X,
  Youtube,
} from "lucide-react";
import type { BotSettings, GitHubCheckPayload, NavTab, OverviewData, ToastItem } from "./types";
import { ToastHost } from "./ui";
import { OverviewView } from "./OverviewView";
import { StickersView } from "./StickersView";
import { GithubSyncView } from "./GithubSyncView";
import { ExtensionsView } from "./ExtensionsView";
import { CommandsBootView } from "./CommandsBootView";
import { GroupsBroadcastView } from "./GroupsBroadcastView";
import { YoutubeView } from "./YoutubeView";

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: "overview",
    label: "Visão Geral",
    title: "Visão Geral",
    subtitle: "Telemetria de figurinhas 512×512, sessão protegida e sincronização com attbot",
    icon: LayoutDashboard,
  },
  {
    id: "youtube",
    label: "YouTube & Downloads",
    title: "YouTube & Downloads",
    subtitle: "Conexão fácil, novos atalhos e falhas sem exposição de IP",
    icon: Youtube,
  },
  {
    id: "stickers",
    label: "Figurinhas",
    title: "Figurinhas 512×512 & Tempos",
    subtitle: "Conversor real com Sharp, padronização EXIF/VP8X e cronômetro por comando",
    icon: Sticker,
  },
  {
    id: "github",
    label: "GitHub & Sync",
    title: "GitHub & Atualização Automática",
    subtitle: "Importação contínua sem perder a conexão do WhatsApp e pacote v3.3.1",
    icon: GitBranch,
  },
  {
    id: "extensions",
    label: "Extensões",
    title: "Extensões & Dependências",
    subtitle: "Verificação ao vivo no npm e ferramentas do PC (FFmpeg, yt-dlp, Node.js)",
    icon: Package,
  },
  {
    id: "commands",
    label: "Comandos & Boot",
    title: "Comandos & Inicialização",
    subtitle: "Comandos novos, !musica e figurinhas 512×512, catálogo original preservado e rotinas de boot",
    icon: TerminalSquare,
  },
  {
    id: "groups",
    label: "Grupos & Avisos",
    title: "Grupos & Avisos de Novidades",
    subtitle: "Notificação automática pós-atualização com menção @todos (hidetag)",
    icon: Megaphone,
  },
];

export function AppShell() {
  const [tab, setTab] = useState<NavTab>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ghCheck, setGhCheck] = useState<GitHubCheckPayload | null>(null);
  const [checkingGh, setCheckingGh] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((kind: ToastItem["kind"], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/overview", { cache: "no-store" });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || "Falha ao carregar painel.");
    }
    const json = (await res.json()) as OverviewData;
    setData(json);
    setError(null);
  }, []);

  useEffect(() => {
    let active = true;
    const syncHash = () => {
      const hash = window.location.hash.replace("#", "") as NavTab;
      if (NAV_ITEMS.some((n) => n.id === hash)) setTab(hash);
    };
    const raf = requestAnimationFrame(syncHash);
    window.addEventListener("hashchange", syncHash);
    fetch("/api/overview", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || "Falha ao carregar painel.");
        }
        return (await res.json()) as OverviewData;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Erro ao conectar.");
      });
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("hashchange", syncHash);
    };
  }, []);

  const navigate = (next: NavTab) => {
    setTab(next);
    setMobileOpen(false);
    window.history.replaceState(null, "", `#${next}`);
  };

  const handleCheckGithub = useCallback(async (silent = false) => {
    setCheckingGh(true);
    try {
      const res = await fetch("/api/github/check", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro ao consultar GitHub.");
      setGhCheck(json as GitHubCheckPayload);
      await loadOverview();
      if (!silent) {
        pushToast(
          json.live ? "success" : "info",
          json.live
            ? `GitHub ${json.repo} verificado (commit ${json.commits?.[0]?.shortSha ?? "ok"}).`
            : "Exibindo snapshot local (limite temporário do GitHub)."
        );
      }
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Falha ao verificar GitHub.");
    } finally {
      setCheckingGh(false);
    }
  }, [loadOverview, pushToast]);

  const handleSync = useCallback(
    async (opts?: { mode?: "auto" | "hot_reload" | "supervised_restart"; notifyGroups?: boolean }) => {
      setSyncing(true);
      try {
        const res = await fetch("/api/github/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(opts ?? {}),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Falha ao sincronizar.");
        if (json.check) setGhCheck(json.check);
        await loadOverview();
        pushToast(
          "success",
          `v${json.run.toVersion} sincronizada sem perder a sessão${json.broadcast ? ` · ${json.broadcast.groupsCount} grupo(s) avisado(s)!` : "!"}`
        );
      } catch (err) {
        pushToast("error", err instanceof Error ? err.message : "Erro ao sincronizar.");
      } finally {
        setSyncing(false);
      }
    },
    [loadOverview, pushToast]
  );

  const handleRollback = useCallback(async () => {
    const res = await fetch("/api/github/rollback", { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      pushToast("error", json.error || "Falha no rollback.");
      return;
    }
    await loadOverview();
    pushToast("info", `Rollback concluído para v${json.settings.currentVersion} (sessão preservada).`);
  }, [loadOverview, pushToast]);

  const handleUpdateSettings = useCallback(
    async (patch: Partial<BotSettings>) => {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) {
        pushToast("error", json.error || "Erro ao salvar configuração.");
        throw new Error(json.error || "Erro ao salvar.");
      }
      await loadOverview();
    },
    [loadOverview, pushToast]
  );

  const currentMeta = NAV_ITEMS.find((n) => n.id === tab) ?? NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0C1211] text-slate-300">
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <div className="flex items-center gap-3">
          <img
            src="/images/bmax-avatar.png"
            alt="Bmax 2.0"
            className="h-10 w-10 rounded-xl object-cover ring-1 ring-emerald-500/30"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-white">
                {data?.settings.botName ?? "Bmax 2.0"}
              </span>
              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/25">
                v{data?.settings.currentVersion ?? "3.0.0"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">por {data?.settings.author ?? "Andrey"} · attbot</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Fechar menu"
          className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Session status pill */}
      <div className="mx-4 mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.07] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </span>
          <span className="text-xs font-semibold text-emerald-200">Sessão protegida</span>
        </div>
        <p className="mt-1 flex items-center gap-1 font-mono text-[10.5px] text-slate-400">
          <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-400" />
          sessao-whatsapp/ · main.mjs
        </p>
      </div>

      <nav className="flex-1 space-y-1 px-3" aria-label="Navegação principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const badge =
            item.id === "extensions" && (data?.kpis.extensionsAvailable ?? 0) > 0
              ? String(data?.kpis.extensionsAvailable)
              : item.id === "commands" && (data?.kpis.commandsNew ?? 0) > 0
                ? `+${data?.kpis.commandsNew}`
                : null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex w-full cursor-pointer items-center justify-between gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${
                active
                  ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-500/25"
                  : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-emerald-400" : "text-slate-500"}`} />
                {item.label}
              </span>
              {badge && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    item.id === "extensions"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <a
          href={`https://github.com/${data?.settings.repoSlug ?? "andreiby1245-del/attbot"}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
        >
          <span className="truncate font-mono text-[11px]">
            {data?.settings.repoSlug ?? "andreiby1245-del/attbot"}
          </span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </a>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full overflow-x-clip">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[#1B2523] bg-[#0C1211] lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[82vw]">{renderSidebarContent()}</aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-[#F5F7F6]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menu"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                {currentMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">{currentMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-600 md:inline-flex">
              <GitBranch className="h-3.5 w-3.5 text-emerald-700" />
              {data?.settings.repoBranch ?? "main"} · {data?.settings.lastCommitSha ?? "0e35254"}
            </span>
            <button
              type="button"
              disabled={checkingGh}
              onClick={() => void handleCheckGithub()}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingGh ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Verificar GitHub</span>
            </button>
            <a
              href="/api/update/zip?layout=root"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Baixar v3.3.1</span>
            </a>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {error ? (
            <div className="card-surface p-8 text-center">
              <p className="text-sm font-semibold text-rose-700">{error}</p>
              <button
                type="button"
                onClick={() => void loadOverview()}
                className="mt-3 cursor-pointer rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Tentar novamente
              </button>
            </div>
          ) : !data ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                ))}
              </div>
              <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          ) : tab === "overview" ? (
            <OverviewView
              data={data}
              onNavigate={navigate}
              onQuickSync={() => handleSync({ mode: "auto" })}
              syncing={syncing}
              onToast={pushToast}
            />
          ) : tab === "youtube" ? (
            <YoutubeView prefix={data.settings.prefix} onToast={pushToast} />
          ) : tab === "stickers" ? (
            <StickersView
              settings={data.settings}
              stickers={data.stickers}
              timingByCommand={data.timingByCommand}
              onRefresh={loadOverview}
              onUpdateSettings={handleUpdateSettings}
              onToast={pushToast}
            />
          ) : tab === "github" ? (
            <GithubSyncView
              settings={data.settings}
              syncRuns={data.syncRuns}
              changelog={data.changelog}
              ghCheck={ghCheck}
              checking={checkingGh}
              syncing={syncing}
              onCheck={handleCheckGithub}
              onSync={handleSync}
              onRollback={handleRollback}
              onUpdateSettings={handleUpdateSettings}
              onToast={pushToast}
            />
          ) : tab === "extensions" ? (
            <ExtensionsView
              extensions={data.extensions}
              onRefresh={loadOverview}
              onToast={pushToast}
            />
          ) : tab === "commands" ? (
            <CommandsBootView
              commands={data.commands}
              routines={data.routines}
              prefix={data.settings.prefix}
              onRefresh={loadOverview}
              onToast={pushToast}
            />
          ) : (
            <GroupsBroadcastView
              settings={data.settings}
              groups={data.groups}
              broadcasts={data.broadcasts}
              changelog={data.changelog}
              onRefresh={loadOverview}
              onUpdateSettings={handleUpdateSettings}
              onToast={pushToast}
            />
          )}
        </main>
      </div>

      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
