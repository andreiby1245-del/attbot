import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Plus_Jakarta_Sans, JetBrains_Mono, Noto_Color_Emoji } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const notoEmoji = Noto_Color_Emoji({
  subsets: ["emoji"],
  weight: ["400"],
  variable: "--font-noto-emoji",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bmax 2.0 · Central attbot v3.0.0",
  description:
    "Painel de controle, estúdio de figurinhas 512×512 com tempo de geração, atualização automática pelo GitHub sem perder a conexão e avisos para grupos do Bmax 2.0.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${plusJakarta.variable} ${jetbrainsMono.variable} ${notoEmoji.variable}`}>
      <body className="min-h-screen overflow-x-clip bg-[#F5F7F6] font-sans text-slate-900 antialiased selection:bg-emerald-200 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
