import type { Metadata, Viewport } from "next";
import { Barlow, Bebas_Neue, Cinzel, Fraunces, Inter } from "next/font/google";
import "./globals.css";

// Identidade BarberPro: Fraunces (títulos) + Inter (texto).
const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  axes: ["opsz", "SOFT"]
});
// Fontes dos temas alternativos do CMS (white-label).
const cinzel = Cinzel({ subsets: ["latin"], variable: "--font-classic", display: "swap" });
const bebas = Bebas_Neue({ weight: "400", subsets: ["latin"], variable: "--font-bebas", display: "swap" });
const barlow = Barlow({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-barlow",
  display: "swap"
});

export const metadata: Metadata = {
  title: "BarberPro • Agende seu horário",
  description:
    "Agende seu corte em segundos: escolha o serviço, o barbeiro e o horário. Confirmação imediata por e-mail, sem cadastro."
};

export const viewport: Viewport = {
  themeColor: "#0B0D10",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} ${fraunces.variable} ${cinzel.variable} ${bebas.variable} ${barlow.variable}`}
    >
      <body className="font-sans antialiased min-h-screen">{children}</body>
    </html>
  );
}
