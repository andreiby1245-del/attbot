"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Cookie,
  Copy,
  Download,
  ExternalLink,
  LockKeyhole,
  ShieldCheck,
  Terminal,
  Youtube,
} from "lucide-react";

const DOWNLOAD_COMMANDS = [
  { name: "yt", aliases: "shorts", description: "Vídeo ou Shorts do YouTube", example: "https://youtube.com/shorts/..." },
  { name: "ig", aliases: "instagram, reels", description: "Reels e vídeos do Instagram", example: "https://www.instagram.com/reel/..." },
  { name: "ttk", aliases: "tiktok, tt", description: "Vídeos do TikTok", example: "https://www.tiktok.com/@user/video/..." },
  { name: "x", aliases: "twitter", description: "Vídeos e GIFs do X/Twitter", example: "https://x.com/usuario/status/..." },
  { name: "fb", aliases: "facebook", description: "Vídeos públicos do Facebook", example: "https://www.facebook.com/watch/..." },
];

export function YoutubeView({
  prefix,
  onToast,
}: {
  prefix: string;
  onToast: (kind: "success" | "error" | "info", message: string) => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      onToast("success", "Comando copiado.");
      setTimeout(() => setCopied(null), 1800);
    } catch {
      onToast("info", `Copie manualmente: ${text}`);
    }
  };

  return (
    <div className="animate-view space-y-6">
      <section className="card-surface overflow-hidden">
        <div className="grid gap-0 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="p-6 sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-100">
              <Youtube className="h-4 w-4" />
              Conexão fácil · v3.3.2
            </div>
            <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              YouTube conectado em um clique
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
              No PC onde o bot está rodando, abra o painel local, clique em <strong>Conectar YouTube</strong> e faça login na janela oficial.
              O navegador agora abre sem controle remoto, sem o aviso de "navegador não seguro" do Google. No Firefox a sessão é salva automaticamente; no Chrome/Edge, feche a janela e clique em <strong>Já entrei — concluir</strong>. A senha nunca passa pelo bot.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ["1", "Conectar", "Clique em Conectar YouTube no painel local."],
                ["2", "Entrar", "Use sua conta na janela oficial do navegador."],
                ["3", "Testar", "Clique em Testar conexão e confira o status."],
              ].map(([step, title, text]) => (
                <div key={step} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">{step}</span>
                  <p className="mt-3 text-sm font-semibold text-slate-900">{title}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{text}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-5 text-emerald-900">
              <strong>Correção do aviso do Google:</strong> a janela antiga usava depuração remota e por isso podia mostrar
              "This browser or app may not be secure". Agora o login acontece em um navegador comum, com perfil isolado e sem automação.
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-xs text-slate-700">
                <Terminal className="h-4 w-4 text-emerald-700" />
                localhost:3001 → Login YouTube / X
              </span>
              <a
                href="/api/update/zip?layout=root"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
              >
                <Download className="h-4 w-4" />
                Baixar pacote v3.3.2
              </a>
            </div>
          </div>
          <div className="flex flex-col justify-center border-t border-slate-200 bg-slate-950 p-6 text-white lg:border-l lg:border-t-0 sm:p-8">
            <div className="flex items-center gap-2 text-emerald-300">
              <ShieldCheck className="h-5 w-5" />
              <span className="text-sm font-semibold">Privacidade nas falhas</span>
            </div>
            <div className="mt-5 rounded-2xl rounded-tl-md bg-white/10 p-4 ring-1 ring-white/10">
              <p className="text-sm leading-6 text-slate-100">Não consegui baixar o vídeo. Fale com o Administrador.</p>
              <p className="mt-2 text-right text-[10px] text-slate-400">resposta única no WhatsApp</p>
            </div>
            <ul className="mt-5 space-y-3 text-xs text-slate-300">
              {["Nenhum IP ou endereço de rede", "Nenhum host, porta ou caminho do PC", "Nenhum erro bruto do yt-dlp", "Diagnóstico somente no painel local"].map(item => (
                <li key={item} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="card-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Novos comandos de download</h3>
            <p className="mt-1 text-xs text-slate-500">Atalhos com validação para não misturar links de plataformas diferentes.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold text-sky-700">
            <Cookie className="h-3.5 w-3.5" />
            Cookies compartilhados com segurança local
          </span>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {DOWNLOAD_COMMANDS.map(command => {
            const example = `${prefix}${command.name} ${command.example}`;
            return (
              <div key={command.name} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-emerald-800">{prefix}{command.name}</span>
                  <button
                    type="button"
                    onClick={() => void copy(example)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-500 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    {copied === example ? "Copiado" : "Copiar"}
                  </button>
                </div>
                <p className="mt-2 text-sm font-medium text-slate-800">{command.description}</p>
                <p className="mt-1 text-[11px] text-slate-500">Também: {command.aliases}</p>
                <p className="mt-3 truncate rounded-lg bg-slate-50 px-2.5 py-2 font-mono text-[10px] text-slate-500">{example}</p>
              </div>
            );
          })}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-center gap-2 text-emerald-800">
              <LockKeyhole className="h-4 w-4" />
              <span className="text-sm font-semibold">Já existentes</span>
            </div>
            <p className="mt-3 text-xs leading-5 text-emerald-900">
              <strong>{prefix}youtube</strong> no privado do Administrador conecta ou testa a conta Google e aceita envio de <code>cookies.txt</code>.
              <br />
              <strong>{prefix}b &lt;link&gt;</strong> e <strong>{prefix}musica &lt;link ou nome&gt;</strong> seguem ativos com aviso privado apenas para o Administrador.
            </p>
          </div>
        </div>
      </section>

      <section className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-emerald-400">
            <ExternalLink className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Atualize o bot no PC</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Importe o pacote pela aba GitHub &amp; Sync ou substitua os arquivos uma vez. Sessão, configurações e ranking são preservados.
            </p>
          </div>
        </div>
        <a
          href="/api/update/zip?layout=root"
          className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <Download className="h-4 w-4" />
          Baixar atualização
        </a>
      </section>
    </div>
  );
}