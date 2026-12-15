import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { performance } from "node:perf_hooks";
import os from "node:os";
import QRCode from "qrcode";
import { db } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { botCommands, botSettings, reminders, stickerJobs } from "@/db/schema";
import {
  formatBytes,
  formatMs,
  MODULE_LABELS,
  parseReminderDelay,
  rollDice,
  safeCalc,
} from "@/lib/command-catalog";
import { computeTimingSummary } from "@/lib/timing-stats";
import { processQuoteSticker, processTextSticker, TEXT_THEMES, type TextThemeId } from "@/lib/sticker-engine";
import { BOT_VERSION } from "@/lib/bot-package";

export const dynamic = "force-dynamic";

const WMO: Record<number, string> = {
  0: "☀️ Céu limpo", 1: "🌤️ Predomínio de sol", 2: "⛅ Parcialmente nublado", 3: "☁️ Nublado",
  45: "🌫️ Neblina", 51: "🌦️ Garoa fraca", 53: "🌦️ Garoa", 61: "🌧️ Chuva fraca",
  63: "🌧️ Chuva moderada", 65: "🌧️ Chuva forte", 80: "🌦️ Pancadas de chuva", 95: "⛈️ Tempestade",
};

export async function POST(req: NextRequest) {
  const t0 = performance.now();
  try {
    await ensureSeeded();
    const body = await req.json();
    const raw = String(body?.input || "").trim();
    const [settings] = await db.select().from(botSettings).where(eq(botSettings.id, 1));
    const prefix = settings?.prefix || "!";
    const botName = settings?.botName || "Bmax 2.0";
    const author = settings?.author || "Andrey";
    const tz = settings?.timezone || "America/Sao_Paulo";

    if (!raw) {
      return NextResponse.json({ error: "Digite um comando para testar." }, { status: 400 });
    }
    if (!raw.startsWith(prefix)) {
      return NextResponse.json({
        reply: settings?.strictCommands
          ? `_(Ignorado em silêncio — modo "Só comandos" ativo. Comece com *${prefix}*, ex.: ${prefix}menu)_`
          : `Use o prefixo *${prefix}* para testar aqui (ex.: ${prefix}tempos, ${prefix}dado 2d20, ${prefix}ft Olá!).`,
        ignored: Boolean(settings?.strictCommands),
        elapsedMs: Math.round(performance.now() - t0),
      });
    }

    const rest = raw.slice(prefix.length).trim();
    const sp = rest.search(/\s/);
    const token = (sp < 0 ? rest : rest.slice(0, sp)).toLowerCase();
    const args = (sp < 0 ? "" : rest.slice(sp)).trim();

    const commands = await db.select().from(botCommands).orderBy(asc(botCommands.sortOrder));
    const cmd = commands.find((c) => c.name === token || (c.aliases || []).includes(token));
    if (!cmd) {
      return NextResponse.json({
        reply: `_(Comando *${prefix}${token}* não reconhecido. Envie *${prefix}menu* para ver os ativos.)_`,
        ignored: true,
        elapsedMs: Math.round(performance.now() - t0),
      });
    }
    if (!cmd.enabled) {
      return NextResponse.json({
        reply: `⏸️ O comando *${prefix}${cmd.name}* está pausado no painel (no WhatsApp será ignorado).`,
        ignored: true,
        elapsedMs: Math.round(performance.now() - t0),
      });
    }

    const now = new Date();
    const hora = now.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
    const data = now.toLocaleDateString("pt-BR", { timeZone: tz, dateStyle: "long" });

    let reply = "";
    let imageDataUrl: string | null = null;
    let isSticker = false;
    let poll: { name: string; values: string[] } | null = null;

    switch (cmd.name) {
      case "menu": {
        const active = commands.filter((c) => c.enabled);
        const groups = new Map<string, typeof active>();
        for (const c of active) {
          const arr = groups.get(c.module) || [];
          arr.push(c);
          groups.set(c.module, arr);
        }
        const sections = [...groups.entries()].map(([mod, list]) => {
          const art = MODULE_LABELS[mod] || { emoji: "📦", label: mod };
          return `${art.emoji} *${art.label}*\n${list.map((c) => `• *${prefix}${c.name}*${c.isNew ? " 🆕" : ""} — ${c.description.slice(0, 44)}`).join("\n")}`;
        });
        reply = `╭───「 *${botName}* 」───╮\n┃ 🏷️ versão ${BOT_VERSION} · ${active.length} comandos\n┃ 👤 por *${author}*\n╰━━━━━━━━━━━━━━━━━━━━╯\n\n${sections.join("\n\n")}`;
        break;
      }
      case "ping":
      case "tempos": {
        const jobs = await db.select().from(stickerJobs).orderBy(desc(stickerJobs.createdAt)).limit(120);
        const stats = computeTimingSummary(jobs);
        const lines = stats.byCommand.map(
          (r) => `• *${r.command}* (${r.count}x) — média *${formatMs(r.avgMs)}* · mín ${formatMs(r.minMs)} · p95 ${formatMs(r.p95Ms)} · última ${formatMs(r.lastMs)}`
        );
        if (cmd.name === "ping") {
          reply = `🏓 *Pong!* ${botName} v${BOT_VERSION} online.\n📐 Padrão: *512×512* (${stats.compliancePct}% conforme)\n\n⏱️ *Tempo das figurinhas:*\n${lines.join("\n") || "_Nenhuma ainda._"}`;
        } else {
          const recent = jobs.slice(0, 5).map((j) => `▫️ ${j.command} — *${formatMs(j.totalMs)}* (${j.outputWidth}×${j.outputHeight} · ${formatBytes(j.outputBytes)} · ${j.fitMode})`);
          reply = `⏱️ *Tempo de cada figurinha (512×512)*\n\n${lines.join("\n") || "_Nenhuma ainda._"}\n\n🕒 *Últimas geradas:*\n${recent.join("\n")}`;
        }
        break;
      }
      case "status": {
        const jobs = await db.select().from(stickerJobs).limit(120);
        const stats = computeTimingSummary(jobs);
        const active = commands.filter((c) => c.enabled).length;
        reply = [
          `📊 *Status — ${botName} v${BOT_VERSION}*`,
          `👤 Autoria: *${author}*`,
          `📋 Comandos ativos: *${active}/${commands.length}* (prefixo *${prefix}*)`,
          `🖼️ Padrão: *512×512 WebP* · modo *${settings.stickerFit}* · tempo *${settings.showStickerTime}*`,
          `⏱️ Figurinhas medidas: *${stats.totalCount}* (média ${formatMs(stats.overallAvgMs)})`,
          `💾 RAM livre: ${formatBytes(os.freemem())} · Node ${process.versions.node}`,
          `🔒 Baileys alvo: *^7.2.2* · sharp *^0.35.6*`,
        ].join("\n");
        break;
      }
      case "novidades":
        reply = [
          `🆕 *Novidades do ${botName} — v${BOT_VERSION}*`,
          "• ⏱️ Tempo real de cada figurinha no chat + `!tempos` persistente",
          "• 📐 512×512 garantido (protobuf + VP8X + EXIF + alpha FFmpeg)",
          "• ✂️ 5 modos: contain, cover, rounded, circle e fill",
          "• 🎨 20 novos comandos (!fc, !fr, !ft, !qc, !meme, !roubar, !toimg, !clima, !moeda, !qr, !enquete, !lembrar, !todos...)",
          "• 🚀 11 rotinas de boot configuráveis (startup.mjs)",
          "• 🔒 Baileys 7.2.2 (segurança crítica) + sharp 0.35.6",
        ].join("\n");
        break;
      case "dado":
        reply = rollDice(args);
        break;
      case "caraoucoroa":
        reply = Math.random() < 0.5 ? "🪙 Deu *CARA*!" : "🪙 Deu *COROA*!";
        break;
      case "escolher": {
        const sep = args.includes("|") ? "|" : args.includes(",") ? "," : /\s+ou\s+/i;
        const opts = args.split(sep).map((s) => s.trim()).filter(Boolean).slice(0, 20);
        reply = opts.length >= 2
          ? `🎯 Entre ${opts.length} opções, eu escolho: *${opts[Math.floor(Math.random() * opts.length)]}*!`
          : `Use: *${prefix}escolher pizza | sushi | lanche*`;
        break;
      }
      case "calc":
        try {
          reply = `🧮 \`${args}\` = *${safeCalc(args)}*`;
        } catch (e) {
          reply = `⚠️ ${e instanceof Error ? e.message : "Expressão inválida."}`;
        }
        break;
      case "enquete": {
        const parts = args.split("|").map((s) => s.trim()).filter(Boolean);
        if (parts.length < 3) {
          reply = `Use: *${prefix}enquete Qual jogo? | Quiz | Forca | Dado*`;
        } else {
          poll = { name: parts[0].slice(0, 180), values: [...new Set(parts.slice(1))].slice(0, 12) };
          reply = `🗳️ Enquete nativa criada no WhatsApp!`;
        }
        break;
      }
      case "qr": {
        const target = args || "https://github.com/andreiby1245-del/attbot";
        imageDataUrl = await QRCode.toDataURL(target.slice(0, 900), { width: 320, margin: 2 });
        reply = `📱 QR Code PNG 512×512 gerado para: _${target.slice(0, 80)}_`;
        break;
      }
      case "lembrar": {
        const [first, ...tail] = args.split(/\s+/).filter(Boolean);
        if (!first || first.toLowerCase() === "lista") {
          const list = await db.select().from(reminders).where(eq(reminders.status, "pending")).orderBy(asc(reminders.dueAt));
          reply = list.length
            ? `⏰ *Lembretes pendentes (${list.length}):*\n` + list.map((r) => `• *${r.delayLabel}* — ${r.message}`).join("\n")
            : `⏰ Nenhum lembrete pendente. Crie com *${prefix}lembrar 15m beber água*`;
        } else {
          const delayMs = parseReminderDelay(first);
          const msg = tail.join(" ").trim();
          if (!delayMs || !msg) {
            reply = `Use: *${prefix}lembrar 10m tirar o bolo* (ex.: 30s, 15m, 2h, 1d).`;
          } else {
            const dueAt = new Date(Date.now() + delayMs);
            await db.insert(reminders).values({ message: msg.slice(0, 240), delayLabel: first, dueAt, status: "pending" });
            const when = dueAt.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
            reply = `⏰ Lembrete salvo no banco para *${when}* (em ${first}): _"${msg}"_\n_Será restaurado automaticamente no próximo boot!_`;
          }
        }
        break;
      }
      case "clima": {
        const city = args || "São Paulo";
        try {
          const gRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=pt&format=json`, { signal: AbortSignal.timeout(6000) });
          const g = await gRes.json();
          const place = g?.results?.[0];
          if (!place) {
            reply = `Não encontrei a cidade "${city}".`;
          } else {
            const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`, { signal: AbortSignal.timeout(6000) });
            const w = await wRes.json();
            const c = w.current;
            reply = `📍 *Clima em ${place.name}${place.admin1 ? ", " + place.admin1 : ""}*\n${WMO[c.weather_code] || "🌡️ Tempo estável"}\n🌡️ Agora: *${Math.round(c.temperature_2m)}°C* (sensação ${Math.round(c.apparent_temperature)}°C)\n💧 Umidade: ${c.relative_humidity_2m}% · 💨 Vento: ${Math.round(c.wind_speed_10m)} km/h\n📅 Mín ${Math.round(w.daily.temperature_2m_min[0])}°C / Máx ${Math.round(w.daily.temperature_2m_max[0])}°C`;
          }
        } catch {
          reply = `⚠️ Não consegui consultar a Open-Meteo agora (no seu PC o comando consulta direto).`;
        }
        break;
      }
      case "moeda": {
        const parts = args.toUpperCase().split(/\s+/).filter(Boolean);
        const code = parts[0] && /^[A-Z]{3,4}$/.test(parts[0]) ? parts[0] : "USD";
        const qty = parts[1] && Number(parts[1].replace(",", ".")) > 0 ? Number(parts[1].replace(",", ".")) : 1;
        try {
          const res = await fetch(`https://economia.awesomeapi.com.br/json/last/${code}-BRL`, { signal: AbortSignal.timeout(6000) });
          if (!res.ok) throw new Error("not found");
          const json = await res.json();
          const item = Object.values(json)[0] as { name: string; code: string; bid: string; pctChange: string };
          const bid = Number(item.bid);
          const pct = Number(item.pctChange || 0);
          const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
          reply = `💱 *${item.name}*\n1 ${item.code} = *${fmt(bid)}* (${pct >= 0 ? "📈 +" : "📉 "}${pct.toFixed(2).replace(".", ",")}%)` + (qty !== 1 ? `\n🧮 ${qty} ${item.code} = *${fmt(bid * qty)}*` : "");
        } catch {
          reply = `⚠️ Cotação indisponível para *${code}* no momento. Tente USD, EUR, GBP ou BTC.`;
        }
        break;
      }
      case "ft": {
        let theme: TextThemeId = "bmax";
        let text = args || "Bora de figurinha!";
        if (text.includes("|")) {
          const [t, ...r] = text.split("|");
          if (t.trim().toLowerCase() in TEXT_THEMES) {
            theme = t.trim().toLowerCase() as TextThemeId;
            text = r.join("|").trim() || "Bmax 2.0";
          }
        }
        const res = await processTextSticker({ text, theme, packName: botName, author });
        await db.insert(stickerJobs).values({
          command: "!ft", label: `Simulador: ${text.slice(0, 22)}`, sourceKind: "text",
          inputWidth: 512, inputHeight: 512, inputBytes: res.inputBytes, inputFormat: "svg",
          outputWidth: 512, outputHeight: 512, outputBytes: res.inspection.bytes,
          fitMode: "contain", safeMargin: true, qualityUsed: res.qualityUsed,
          isStandard512: res.inspection.isStandard512, hasVp8x: res.inspection.hasVp8x,
          hasExif: res.inspection.hasExif, hasAlpha: res.inspection.hasAlpha, isAnimated: false,
          withinLimit: res.inspection.withinLimit, ...res.timings, packName: botName, author, previewDataUrl: res.dataUrl,
        });
        imageDataUrl = res.dataUrl;
        isSticker = true;
        reply = `_⏱️ *${formatMs(res.timings.totalMs)}* · 512×512 · ${formatBytes(res.inspection.bytes)} · !ft_`;
        break;
      }
      case "qc": {
        const text = args || "Essa atualização v2.9.0 ficou rápida demais!";
        const res = await processQuoteSticker({ text, quoteAuthor: author, packName: botName, author });
        await db.insert(stickerJobs).values({
          command: "!qc", label: `Simulador: ${text.slice(0, 22)}`, sourceKind: "quote",
          inputWidth: 512, inputHeight: 512, inputBytes: res.inputBytes, inputFormat: "svg",
          outputWidth: 512, outputHeight: 512, outputBytes: res.inspection.bytes,
          fitMode: "contain", safeMargin: true, qualityUsed: res.qualityUsed,
          isStandard512: res.inspection.isStandard512, hasVp8x: res.inspection.hasVp8x,
          hasExif: res.inspection.hasExif, hasAlpha: res.inspection.hasAlpha, isAnimated: false,
          withinLimit: res.inspection.withinLimit, ...res.timings, packName: botName, author, previewDataUrl: res.dataUrl,
        });
        imageDataUrl = res.dataUrl;
        isSticker = true;
        reply = `_⏱️ *${formatMs(res.timings.totalMs)}* · 512×512 · ${formatBytes(res.inspection.bytes)} · !qc_`;
        break;
      }
      case "todos":
        reply = `📢 *Aviso (24 membros — simulação admin):*\n${args || "Atenção, pessoal!"}\n_@todos marcados silenciosamente via mentions._`;
        break;
      default:
        reply = (cmd.response || cmd.description)
          .replace(/\{\{bot\}\}/g, botName)
          .replace(/\{\{autor\}\}/g, author)
          .replace(/\{\{prefixo\}\}/g, prefix)
          .replace(/\{\{saudacao\}\}/g, `Olá! Sou o ${botName}. Envie ${prefix}menu para começar.`)
          .replace(/\{\{hora\}\}/g, hora)
          .replace(/\{\{data\}\}/g, data);
    }

    return NextResponse.json({
      command: cmd.name,
      reply,
      imageDataUrl,
      isSticker,
      poll,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao simular comando." }, { status: 500 });
  }
}
