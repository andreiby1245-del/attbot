"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Sparkles,
  Terminal,
  Rocket,
  PackageCheck,
  Download,
  ExternalLink,
  Menu,
  X,
  Check,
  Copy,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Visão Geral", icon: LayoutDashboard, badge: null },
  { href: "/estudio", label: "Estúdio 512×512", icon: Sparkles, badge: "Tempos" },
  { href: "/comandos", label: "Comandos", icon: Terminal, badge: "+20" },
  { href: "/inicializacao", label: "Inicialização", icon: Rocket, badge: "Boot" },
  { href: "/atualizacoes", label: "Atualizações & ZIP", icon: PackageCheck, badge: "v2.9" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyOta = async () => {
    try {
      const url = `${window.location.origin}/api/update`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // clipboard fallback ignored
    }
  };

  const renderNav = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-1 px-3" aria-label="Navegação principal">
      {NAV_ITEMS.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`group flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              active
                ? "bg-[#B6ED85]/12 text-[#B6ED85] ring-1 ring-inset ring-[#B6ED85]/25"
                : "text-[#9BA8A0] hover:bg-white/[0.04] hover:text-[#F2F6F3]"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#B6ED85]" : "text-[#6E7D74] group-hover:text-[#C8D3CC]"}`} />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  active ? "bg-[#B6ED85]/20 text-[#B6ED85]" : "bg-white/[0.06] text-[#9BA8A0]"
                }`}
              >
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#0A0E0C]">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/[0.08] bg-[#0D120F] lg:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <img
            src="/samples/bmax-mini-180.png"
            alt="Bmax 2.0"
            className="h-10 w-10 rounded-xl border border-[#B6ED85]/30 object-cover"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold tracking-tight text-[#F2F6F3]">Bmax 2.0</span>
              <span className="rounded bg-[#B6ED85] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0B120C]">
                2.9.0
              </span>
            </div>
            <p className="truncate text-xs text-[#7D8C83]">por Andrey · attbot</p>
          </div>
        </div>

        <div className="px-5 pb-3">
          <div className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#121815] px-3 py-2 text-xs">
            <span className="flex items-center gap-2 text-[#C8D3CC]">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
              OTA pronto
            </span>
            <span className="font-mono text-[11px] text-[#7D8C83]">2.8.1 → 2.9.0</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-1">{renderNav()}</div>

        <div className="space-y-2 border-t border-white/[0.08] p-4">
          <a
            href="/api/update/zip?layout=root&scripts=1"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#B6ED85] px-3 py-2 text-xs font-semibold text-[#0B120C] transition-colors hover:bg-[#9BE35E]"
          >
            <Download className="h-3.5 w-3.5" />
            Baixar v2.9.0 (.zip)
          </a>
          <button
            type="button"
            onClick={copyOta}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-[#C8D3CC] transition-colors hover:bg-white/[0.07] hover:text-white"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#B6ED85]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "URL /api/update copiada" : "Copiar URL /api/update"}
          </button>
          <a
            href="https://github.com/andreiby1245-del/attbot"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-1 pt-1 text-[11px] text-[#7D8C83] transition-colors hover:text-[#B6ED85]"
          >
            <span className="truncate font-mono">andreiby1245-del/attbot</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/[0.08] bg-[#0D120F]/95 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <img
              src="/samples/bmax-mini-180.png"
              alt="Bmax 2.0"
              className="h-8 w-8 rounded-lg border border-[#B6ED85]/30 object-cover"
            />
            <span className="text-sm font-bold text-[#F2F6F3]">Bmax 2.0</span>
            <span className="rounded bg-[#B6ED85] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0B120C]">
              v2.9.0
            </span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/update/zip?layout=root&scripts=1"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B6ED85] px-2.5 py-1.5 text-xs font-semibold text-[#0B120C]"
            >
              <Download className="h-3.5 w-3.5" />
              ZIP
            </a>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Abrir menu"
              className="rounded-lg border border-white/10 p-1.5 text-[#C8D3CC]"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </header>

        {mobileOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
            <div className="relative z-50 flex w-72 flex-col border-r border-white/10 bg-[#0D120F] py-4">
              <div className="mb-4 flex items-center justify-between px-4">
                <span className="text-sm font-bold text-[#F2F6F3]">Bmax 2.0 · v2.9.0</span>
                <button type="button" onClick={() => setMobileOpen(false)} className="p-1 text-[#9BA8A0]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderNav(() => setMobileOpen(false))}
              <div className="mt-auto space-y-2 border-t border-white/10 p-4">
                <button
                  type="button"
                  onClick={copyOta}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-[#F2F6F3]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#B6ED85]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copiado!" : "Copiar /api/update"}
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
