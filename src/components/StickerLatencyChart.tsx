"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { StickerJob, TimingByCommand } from "./types";
import { formatMs } from "@/lib/format";

export function StickerLatencyChart({
  byCommand,
  stickers,
}: {
  byCommand: TimingByCommand[];
  stickers: StickerJob[];
}) {
  const [mode, setMode] = useState<"command" | "recent">("command");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const recentData = [...stickers]
    .slice(0, 12)
    .reverse()
    .map((s, idx) => ({
      label: `#${idx + 1} ${s.command}`,
      title: s.title,
      ms: s.durationMs,
      prepMs: s.prepMs,
      encodeMs: s.encodeMs,
      command: s.command,
    }));

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">
            Tempo de geração por figurinha
          </h2>
          <p className="text-xs text-slate-500">
            Sharp 512×512 (estática) · FFmpeg + Opus (som e animada)
          </p>
        </div>
        <div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setMode("command")}
            className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 transition ${
              mode === "command" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Por comando
          </button>
          <button
            type="button"
            onClick={() => setMode("recent")}
            className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 transition ${
              mode === "recent" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Últimas 12
          </button>
        </div>
      </div>

      <div className="h-[235px] w-full min-w-0">
        {!mounted ? (
          <div className="h-full w-full animate-pulse rounded-xl bg-slate-50" />
        ) : mode === "command" ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={byCommand} margin={{ top: 8, right: 10, left: 2, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1E2A24" />
              <XAxis
                dataKey="command"
                tick={{ fontSize: 11.5, fill: "#8CA096", fontFamily: "var(--font-jetbrains-mono)" }}
                axisLine={{ stroke: "#243229" }}
                tickLine={false}
              />
              <YAxis
                width={50}
                tick={{ fontSize: 11, fill: "#6E8278" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${v}ms`)}
              />
              <Tooltip
                cursor={{ fill: "rgba(52, 211, 153, 0.07)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as TimingByCommand;
                  return (
                    <div className="rounded-xl border border-[#2B3B32] bg-[#101613] px-3 py-2.5 text-xs shadow-xl">
                      <p className="font-mono font-semibold text-[#EEF5EF]">{row.command}</p>
                      <p className="mt-1 text-[#A9BBB0]">
                        Média: <strong className="tabular-nums text-emerald-300">{formatMs(row.avgMs)}</strong> ({row.count}x)
                      </p>
                      <p className="tabular-nums text-[#8CA096]">
                        Mín {formatMs(row.minMs)} · Máx {formatMs(row.maxMs)}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="avgMs" radius={[8, 8, 2, 2]} maxBarSize={42}>
                {byCommand.map((entry) => (
                  <Cell
                    key={entry.command}
                    fill={entry.avgMs < 500 ? "#34D399" : entry.avgMs < 1500 ? "#2DD4BF" : "#64748B"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={recentData} margin={{ top: 8, right: 10, left: 2, bottom: 0 }}>
              <defs>
                <linearGradient id="bmaxLatencyFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34D399" stopOpacity={0.30} />
                  <stop offset="100%" stopColor="#34D399" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1E2A24" />
              <XAxis
                dataKey="command"
                tick={{ fontSize: 11, fill: "#8CA096", fontFamily: "var(--font-jetbrains-mono)" }}
                axisLine={{ stroke: "#243229" }}
                tickLine={false}
              />
              <YAxis
                width={50}
                tick={{ fontSize: 11, fill: "#6E8278" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${v}ms`)}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof recentData)[number];
                  return (
                    <div className="rounded-xl border border-[#2B3B32] bg-[#101613] px-3 py-2.5 text-xs shadow-xl">
                      <p className="font-semibold text-[#EEF5EF]">{row.title}</p>
                      <p className="mt-1 font-mono text-emerald-300">
                        {row.command} · {formatMs(row.ms)}
                      </p>
                      <p className="tabular-nums text-[#8CA096]">
                        Preparo {formatMs(row.prepMs)} · WebP {formatMs(row.encodeMs)}
                      </p>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="ms"
                stroke="#34D399"
                strokeWidth={2.25}
                fill="url(#bmaxLatencyFill)"
                dot={{ r: 3.5, fill: "#34D399", stroke: "#0A0F0D", strokeWidth: 1.5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[#1C2620] pt-3 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
          Estática (&lt; 500 ms)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-teal-400" />
          Voz / Meme (0,5–1,5s)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" />
          Vídeo + Opus (&gt; 1,5s)
        </span>
      </div>
    </div>
  );
}
