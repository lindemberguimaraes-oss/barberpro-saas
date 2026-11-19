import React from "react";
import { BarberProLogo } from "@/components/brand/BarberProLogo";

/** Cabeçalho da vitrine do BarberPro (página inicial e Barbearias). */
export default function MarketingHeader({ active }: { active?: "barbearias" }) {
  const link = (isActive: boolean) => (isActive ? "text-bone font-medium" : "text-gray-400 hover:text-bone");
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-ink-950/85 backdrop-blur">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <a href="/" aria-label="BarberPro — início">
          <BarberProLogo />
        </a>
        <nav className="flex items-center gap-3 sm:gap-5 text-sm">
          <a href="/#recursos" className={`hidden md:inline ${link(false)}`}>
            Recursos
          </a>
          <a href="/barbearias" className={link(active === "barbearias")} aria-current={active === "barbearias" ? "page" : undefined}>
            Barbearias
          </a>
          <a href="/login" className={link(false)}>
            Entrar
          </a>
          <a
            href="/#contato"
            className="hidden sm:inline rounded-xl bg-brass text-ink-950 font-semibold px-3.5 py-2 hover:bg-brass-light transition"
          >
            Quero para minha barbearia
          </a>
        </nav>
      </div>
    </header>
  );
}
