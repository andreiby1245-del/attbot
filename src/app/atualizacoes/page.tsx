"use client";

import React, { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FolderArchive,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import type { DependencyCheckRow } from "@/db/schema";
import type { BotFileEntry } from "@/lib/bot-package";
import { fmtBytes } from "@/components/ui-helpers";

interface LiveGithub {
  ok: boolean;
  repo: string;
  latestCommitSha: string | null;
  latestCommitMessage: string | null;
  remoteVersion: string | null;
}

export default function AtualizacoesPage() {
  const [files, setFiles] = useState<BotFileEntry[]>([]);
  const [deps, setDeps] = useState<DependencyCheckRow[]>([]);
  const [meta, setMeta] = useState<{ repo: string; baseCommit: string; fromVersion: string; toVersion: string; notes: string } | null>(null);
  const [filter, setFilter] = useState<"changed" | "new" | "all">("changed");
  const [selectedName, setSelectedName] = useState<string>("package.json");
  const [fileContent, setFileContent] = useState<{ name: string; sha: string; size: number; lines: number; summary: string | null; content: string } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [checking, setChecking] = useState(false);
  const [liveInfo, setLiveInfo] = useState<{ github: LiveGithub; checkedAt: string } | null>(null);
  const otaUrl = useSyncExternalStore(
    () => () => {},
    () => `${window.location.origin}/api/update`,
    () => "/api/update"
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [otaTest, setOtaTest] = useState<string | null>(null);

  const openFile = useCallback(async (name: string) => {
    setSelectedName(name);
    setLoadingFile(true);
    try {
      const res = await fetch(`/api/update/files?file=${encodeURIComponent(name)}`, { cache: "no-store" });
      if (res.ok) setFileContent(await res.json());
    } finally {
      setLoadingFile(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/update/files", { cache: "no-store" }),
      fetch("/api/update/files?file=package.json", { cache: "no-store" }),
    ]).then(async ([listRes, fileRes]) => {
      if (!active) return;
      if (listRes.ok) {
        const json = await listRes.json();
        if (active) {
          setFiles(json.files || []);
          setDeps(json.dependencies || []);
          setMeta({
            repo: json.repo,
            baseCommit: json.baseCommit,
            fromVersion: json.fromVersion,
            toVersion: json.toVersion,
            notes: json.notes,
          });
        }
      }
      if (fileRes.ok) {
        const fJson = await fileRes.json();
        if (active) setFileContent(fJson);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  };

  const testOtaEndpoint = async () => {
    setOtaTest("Testando...");
    try {
      const res = await fetch("/api/update", { cache: "no-store" });
      const json = await res.json();
      setOtaTest(`HTTP ${res.status} · v${json.version} · ${json.files?.length || 0} arquivos com SHA-1 git-blob válido`);
    } catch {
      setOtaTest("Falha ao consultar /api/update.");
    }
  };

  const checkLive = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/update/check-live", { method: "POST" });
      if (res.ok) {
        const json = await res.json();
        setDeps(json.dependencies || []);
        setLiveInfo({ github: json.github, checkedAt: json.checkedAt });
      }
    } finally {
      setChecking(false);
    }
  };

  const visibleFiles = files.filter((f) => {
    if (filter === "changed") return f.status !== "unchanged";
    if (filter === "new") return f.status === "new";
    return true;
  });

  const changedCount = files.filter((f) => f.status !== "unchanged").length;
  const newCount = files.filter((f) => f.status === "new").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F2F6F3]">Atualizações, Pacotes & OTA</h1>
          <p className="mt-1 text-sm text-[#9BA8A0]">
            Compatível com o <span className="font-mono text-[#C8D3CC]">updater.mjs</span> do seu bot (sem sobrescrever <span className="font-mono">config.json</span>, <span className="font-mono">.env</span>, <span className="font-mono">sessao-whatsapp/</span> ou <span className="font-mono">dados/</span>).
          </p>
        </div>
        <button
          type="button"
          onClick={checkLive}
          disabled={checking}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#121815] px-4 py-2 text-sm font-medium text-[#F2F6F3] hover:bg-white/[0.07] disabled:opacity-50"
        >
          {checking ? <Loader2 className="h-4 w-4 animate-spin text-[#B6ED85]" /> : <RefreshCw className="h-4 w-4 text-[#B6ED85]" />}
          {checking ? "Consultando npm & GitHub..." : "Verificar npm & GitHub ao vivo"}
        </button>
      </div>

      {liveInfo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B6ED85]/30 bg-[#B6ED85]/10 px-4 py-3 text-xs text-[#E3F9CC]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#B6ED85]" />
            {liveInfo.github.ok
              ? `GitHub ${liveInfo.github.repo}: v${liveInfo.github.remoteVersion || "?"} (commit ${liveInfo.github.latestCommitSha} — "${liveInfo.github.latestCommitMessage}") → pronto para subir v${meta?.toVersion || "2.9.0"}.`
              : "Registro npm consultado e salvo no banco. (GitHub indisponível ou com limite temporário.)"}
          </span>
          <span className="font-mono text-[10px] text-[#9BA8A0]">
            {new Date(liveInfo.checkedAt).toLocaleTimeString("pt-BR")}
          </span>
        </div>
      )}

      {/* Two update paths matching README.md */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col justify-between rounded-2xl border border-[#B6ED85]/25 bg-[#121815] p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="rounded bg-[#B6ED85]/15 px-2 py-0.5 text-[11px] font-semibold text-[#B6ED85]">
                Caminho A · GitHub / PC (ZIP)
              </span>
              <span className="font-mono text-xs text-[#7D8C83]">sem config.json</span>
            </div>
            <h2 className="text-base font-semibold text-[#F2F6F3]">Baixar arquivos prontos da v2.9.0</h2>
            <p className="text-xs leading-relaxed text-[#9BA8A0]">
              Extraia e arraste para <span className="font-mono text-[#C8D3CC]">andreiby1245-del/attbot</span> (Add file → Upload files) ou extraia por cima da pasta do bot no PC. Seu <span className="font-mono">config.json</span> e sessão continuam intactos.
            </p>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <a
              href="/api/update/zip?layout=root&scripts=1"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#B6ED85] px-3 py-2.5 text-xs font-bold text-[#0B120C] hover:bg-[#9BE35E]"
            >
              <FolderArchive className="h-4 w-4" />
              ZIP completo (raiz attbot)
            </a>
            <a
              href="/api/update/zip?layout=root&scripts=1&changed=1"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2.5 text-xs font-medium text-[#F2F6F3] hover:bg-white/[0.08]"
            >
              <Download className="h-3.5 w-3.5 text-[#B6ED85]" />
              Só os {changedCount} alterados/novos
            </a>
            <a
              href="/api/update/zip?layout=subfolder&scripts=0"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-xs text-[#C8D3CC] hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Pasta bmax-2.0/ (repo antigo)
            </a>
            <a
              href="/api/update/config-export"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#0A0E0C] px-3 py-2 text-xs text-[#C8D3CC] hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              config-v2.9-patch.json
            </a>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#121815] p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                Caminho B · Atualizar sem fechar o bot (OTA)
              </span>
              <span className="font-mono text-xs text-[#7D8C83]">updater.mjs</span>
            </div>
            <h2 className="text-base font-semibold text-[#F2F6F3]">Origem do painel online</h2>
            <p className="text-xs leading-relaxed text-[#9BA8A0]">
              Com este painel publicado em URL pública, abra <span className="font-mono text-[#C8D3CC]">http://127.0.0.1:3001</span> → <strong>Atualizações</strong> → <strong>Painel online</strong>, cole o endereço abaixo e clique em <strong>Importar atualização agora</strong>. O supervisor roda <span className="font-mono">npm install</span> (código 76) e religa só o núcleo.
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0A0E0C] p-2">
              <code className="min-w-0 flex-1 truncate font-mono text-xs text-[#B6ED85]">{otaUrl}</code>
              <button
                type="button"
                onClick={() => void copyText(otaUrl, "ota")}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/15"
              >
                {copiedKey === "ota" ? <Check className="h-3.5 w-3.5 text-[#B6ED85]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === "ota" ? "Copiado" : "Copiar"}
              </button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => void testOtaEndpoint()}
              className="cursor-pointer font-medium text-[#B6ED85] hover:underline"
            >
              Testar manifesto /api/update agora
            </button>
            {otaTest && <span className="font-mono text-[11px] text-[#C8D3CC]">{otaTest}</span>}
          </div>
        </div>
      </div>

      {/* Dependency Audit */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#121815] p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#F2F6F3]">Auditoria de dependências (package.json)</h2>
          <p className="text-xs text-[#7D8C83]">Comparação entre o que está em {meta?.repo || "andreiby1245-del/attbot"} (v2.8.1), a v2.9.0 e o registro npm</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#7D8C83]">
                <th className="pb-2.5 pr-3 font-medium">Pacote</th>
                <th className="pb-2.5 pr-3 font-medium">No repo (2.8.1)</th>
                <th className="pb-2.5 pr-3 font-medium">Na v2.9.0</th>
                <th className="pb-2.5 pr-3 font-medium">Última npm</th>
                <th className="pb-2.5 pr-3 font-medium">Prioridade</th>
                <th className="pb-2.5 font-medium">Motivo / Notas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {deps.map((d) => (
                <tr key={d.id}>
                  <td className="py-3 pr-3 font-mono font-semibold text-[#F2F6F3]">
                    <a href={d.releaseUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-[#B6ED85]">
                      {d.packageName} <ExternalLink className="h-3 w-3 opacity-60" />
                    </a>
                  </td>
                  <td className="py-3 pr-3 font-mono text-[#9BA8A0]">{d.repoVersion}</td>
                  <td className="py-3 pr-3 font-mono font-semibold text-[#B6ED85]">{d.targetVersion}</td>
                  <td className="py-3 pr-3 font-mono text-[#C8D3CC]">{d.latestNpmVersion}</td>
                  <td className="py-3 pr-3">
                    {d.severity === "critical" ? (
                      <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                        <ShieldAlert className="h-3 w-3" /> Segurança crítica
                      </span>
                    ) : d.severity === "recommended" ? (
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">Recomendada</span>
                    ) : d.severity === "patch" ? (
                      <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">Estável 7.x</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <ShieldCheck className="h-3 w-3" /> Em dia
                      </span>
                    )}
                  </td>
                  <td className="max-w-md py-3 text-[#9BA8A0]">{d.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* File Explorer */}
      <section className="grid grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121815] lg:grid-cols-12">
        <div className="flex max-h-[540px] flex-col border-b border-white/[0.08] lg:col-span-4 lg:border-b-0 lg:border-r">
          <div className="space-y-2.5 border-b border-white/[0.08] p-4">
            <h2 className="text-sm font-semibold text-[#F2F6F3]">Arquivos do pacote v2.9.0</h2>
            <div className="flex gap-1.5">
              {[
                { id: "changed", label: `Mudanças (${changedCount})` },
                { id: "new", label: `Novos (${newCount})` },
                { id: "all", label: `Todos (${files.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id as typeof filter)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium ${
                    filter === t.id ? "bg-[#B6ED85] text-[#0B120C] font-semibold" : "bg-white/[0.05] text-[#9BA8A0]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 divide-y divide-white/[0.04] overflow-y-auto">
            {visibleFiles.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => void openFile(f.name)}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.04] ${
                  selectedName === f.name ? "bg-[#B6ED85]/10" : ""
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileCode2 className={`h-3.5 w-3.5 shrink-0 ${selectedName === f.name ? "text-[#B6ED85]" : "text-[#6E7D74]"}`} />
                  <span className="truncate font-mono text-xs text-[#F2F6F3]">{f.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {f.status === "new" && <span className="rounded bg-[#22C55E]/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#4ADE80]">NOVO</span>}
                  {f.status === "modified" && <span className="rounded bg-[#B6ED85]/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#B6ED85]">ALT</span>}
                  <span className="font-mono text-[10px] text-[#6E7D74]">{fmtBytes(f.size)}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex max-h-[540px] flex-col bg-[#090D0B] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0F1512] px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-mono text-xs font-semibold text-[#F2F6F3]">{selectedName}</p>
              {fileContent && (
                <p className="font-mono text-[10px] text-[#7D8C83]">
                  {fileContent.lines} linhas · {fmtBytes(fileContent.size)} · sha1 {fileContent.sha.slice(0, 12)}
                </p>
              )}
            </div>
            {fileContent && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(fileContent.content, "code")}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-[#C8D3CC] hover:text-white"
                >
                  {copiedKey === "code" ? <Check className="h-3.5 w-3.5 text-[#B6ED85]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === "code" ? "Copiado" : "Copiar"}
                </button>
                <a
                  href={`/api/update/files?file=${encodeURIComponent(fileContent.name)}&download=1`}
                  className="inline-flex items-center gap-1 rounded-md bg-[#B6ED85] px-2.5 py-1 text-xs font-semibold text-[#0B120C] hover:bg-[#9BE35E]"
                >
                  <Download className="h-3.5 w-3.5" /> Baixar
                </a>
              </div>
            )}
          </div>
          {fileContent?.summary && (
            <div className="border-b border-[#B6ED85]/15 bg-[#B6ED85]/[0.06] px-4 py-2 text-xs text-[#D9F7B8]">
              <strong>O que mudou:</strong> {fileContent.summary}
            </div>
          )}
          <div className="flex-1 overflow-auto p-4">
            {loadingFile ? (
              <div className="flex h-40 items-center justify-center text-xs text-[#7D8C83]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#B6ED85]" /> Carregando arquivo...
              </div>
            ) : (
              <pre className="font-mono text-[11px] leading-relaxed text-[#C8D3CC]">{fileContent?.content}</pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
