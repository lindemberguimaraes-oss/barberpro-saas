"use client";

import React from "react";
import { ArrowRight, Clock, Instagram, MapPin, Phone } from "lucide-react";
import type { BarbershopSettings } from "@/types/database";
import type { PublicUnit } from "@/lib/public-portal-data";

/**
 * Página inicial quando a marca tem mais de uma unidade: cada unidade é um site
 * separado (/u/<slug>) e aqui o cliente só escolhe para qual quer ir.
 */
export default function UnitChooser({ settings, units }: { settings: BarbershopSettings; units: PublicUnit[] }) {
  const accent = settings.primary_color || "#eabc81";
  const base = settings.secondary_color || "#391f2a";
  const instaHandle = (raw: string) => raw.replace(/^@/, "").trim();

  return (
    <main
      className="min-h-screen text-white"
      style={{ background: `radial-gradient(120% 80% at 50% 0%, ${base} 0%, #0d0a0c 70%)` }}
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <header className="text-center space-y-4">
          {settings.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={settings.logo_url}
              alt={settings.name}
              className="w-28 h-28 sm:w-32 sm:h-32 mx-auto object-contain mix-blend-lighten"
            />
          )}
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight">{settings.name}</h1>
          {settings.slogan && <p className="text-white/70 max-w-xl mx-auto">{settings.slogan}</p>}
          <p className="text-xs uppercase tracking-[0.25em] pt-4" style={{ color: accent }}>
            Escolha sua unidade
          </p>
        </header>

        <ul className={`mt-8 grid gap-5 ${units.length > 1 ? "sm:grid-cols-2" : "max-w-md mx-auto"}`}>
          {units.map((u) => (
            <li key={u.id}>
              <a
                href={`/u/${encodeURIComponent(u.slug)}`}
                className="group block rounded-2xl overflow-hidden border border-white/10 bg-black/30 hover:border-white/30 transition focus-visible:outline focus-visible:outline-2"
                style={{ outlineColor: accent }}
              >
                <div className="relative h-44 sm:h-52 bg-black/40">
                  {u.hero_banner_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={u.hero_banner_url}
                      alt=""
                      className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-95 group-hover:scale-[1.02] transition duration-500"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                  <h2 className="absolute bottom-4 left-5 right-5 font-display text-2xl font-semibold">{u.name}</h2>
                </div>
                <div className="p-5 space-y-2.5 text-sm text-white/80">
                  {u.address && (
                    <p className="flex gap-2">
                      <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accent }} /> {u.address}
                    </p>
                  )}
                  {u.opening_hours && (
                    <p className="flex gap-2">
                      <Clock className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accent }} /> {u.opening_hours}
                    </p>
                  )}
                  {u.phone && (
                    <p className="flex gap-2">
                      <Phone className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accent }} /> {u.phone}
                    </p>
                  )}
                  {u.instagram && (
                    <p className="flex gap-2">
                      <Instagram className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accent }} /> @{instaHandle(u.instagram)}
                    </p>
                  )}
                  <span
                    className="mt-3 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-semibold text-[15px]"
                    style={{ background: accent, color: "#1a1214" }}
                  >
                    Agendar nesta unidade <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                  </span>
                </div>
              </a>
            </li>
          ))}
        </ul>

        <footer className="mt-12 text-center text-xs text-white/40 space-x-4">
          <a href="/login" className="hover:text-white/70">
            Área da equipe
          </a>
          <a href="/" className="hover:text-white/70">
            Feito com BarberPro
          </a>
        </footer>
      </div>
    </main>
  );
}
