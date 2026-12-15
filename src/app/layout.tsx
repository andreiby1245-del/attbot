import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bmax 2.0 · Central v2.9.0 (attbot)",
  description:
    "Atualização v2.9.0 do bot WhatsApp Bmax 2.0 (andreiby1245-del/attbot): estúdio de figurinhas 512×512 com tempo por etapa, 20 novos comandos, rotinas de inicialização e servidor OTA /api/update.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${plusJakarta.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#0A0E0C] font-sans text-[#F2F6F3] antialiased selection:bg-[#B6ED85]/30 selection:text-[#F2F6F3]">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
