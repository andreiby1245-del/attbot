"use client";

import React, { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { CommandTimingSummary } from "@/lib/timing-stats";
import { fmtMs } from "./ui-helpers";

export function TimingChart({ data, height = 240 }: { data: CommandTimingSummary[]; height?: number }) {
  const [view, setView] = useState<"stages" | "spread">("stages");

  if (!data.length) {
    return (
      <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-white/10 text-sm text-[#7D8C83]">
        Nenhuma figurinha medida ainda. Gere uma no Estúdio 512×512.
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9BA8A0]">
          {view === "stages" ? (
            <>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#38BDF8]" />Leitura</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#B6ED85]" />Resize 512</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#C084FC]" />Máscara/Texto</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#22C55E]" />WebP</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#FBBF24]" />EXIF</span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#38BDF8]" />Mínimo</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#B6ED85]" />Média</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#F59E0B]" />P95</span>
            </>
          )}
        </div>
        <div className="inline-flex rounded-lg border border-white/10 bg-[#0A0E0C] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setView("stages")}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
              view === "stages" ? "bg-[#1B251F] text-[#F2F6F3]" : "text-[#7D8C83] hover:text-[#C8D3CC]"
            }`}
          >
            Por etapa
          </button>
          <button
            type="button"
            onClick={() => setView("spread")}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
              view === "spread" ? "bg-[#1B251F] text-[#F2F6F3]" : "text-[#7D8C83] hover:text-[#C8D3CC]"
            }`}
          >
            Mín / Média / P95
          </button>
        </div>
      </div>

      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="command"
              tick={{ fill: "#C8D3CC", fontSize: 12, fontFamily: "var(--font-mono)" }}
              axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: "#7D8C83", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              unit="ms"
            />
            <Tooltip
              cursor={{ fill: "rgba(182, 237, 133, 0.06)" }}
              contentStyle={{
                backgroundColor: "#0F1512",
                border: "1px solid rgba(255,255,255,0.14)",
                borderRadius: 10,
                fontSize: 12,
                color: "#F2F6F3",
              }}
              formatter={(value, name) => [fmtMs(Number(value ?? 0)), String(name)]}
            />
            {view === "stages" ? (
              <>
                <Bar dataKey="avgDecodeMs" name="Leitura" stackId="a" fill="#38BDF8" radius={[0, 0, 0, 0]} maxBarSize={42} />
                <Bar dataKey="avgResizeMs" name="Resize 512×512" stackId="a" fill="#B6ED85" maxBarSize={42} />
                <Bar dataKey="avgOverlayMs" name="Máscara/Texto" stackId="a" fill="#C084FC" maxBarSize={42} />
                <Bar dataKey="avgEncodeMs" name="WebP" stackId="a" fill="#22C55E" maxBarSize={42} />
                <Bar dataKey="avgExifMs" name="VP8X + EXIF" stackId="a" fill="#FBBF24" radius={[5, 5, 0, 0]} maxBarSize={42} />
              </>
            ) : (
              <>
                <Bar dataKey="minMs" name="Mínimo" fill="#38BDF8" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="avgMs" name="Média" fill="#B6ED85" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="p95Ms" name="P95" fill="#F59E0B" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
