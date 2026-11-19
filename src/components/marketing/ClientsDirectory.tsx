"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, ChevronDown, Clock, Loader2, MapPin, Store } from "lucide-react";
import MarketingHeader from "@/components/marketing/MarketingHeader";
import { apiFetch } from "@/lib/api-client";

interface ClientUnit {
  id: string;
  name: string;
  slug: string;
  address: string;
  openingHours: string;
  heroUrl: string | null;
}

interface Client {
  slug: string;
  name: string;
  slogan: string;
  logoUrl: string | null;
  accent: string;
  background: string;
  units: ClientUnit[];
}

/** Aba "Barbearias" da vitrine: barbearias clientes; ao abrir uma, aparecem as filiais dela. */
export default function ClientsDirectory() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/api/public/clients", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        const list = (j.clients || []) as Client[];
        setClients(list);
        if (list.length === 1) setOpen(list[0].slug); // um só cliente: já mostra as filiais
      })
      .catch(() => {
        setError("Não foi possível carregar as barbearias agora.");
        setClients([]);
      });
  }, []);

  return (
    <div className="min-h-screen bg-ink-950 text-bone">
      <MarketingHeader active="barbearias" />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <p className="text-xs uppercase tracking-[0.25em] text-brass">Barbearias</p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight mt-2">
          Barbearias que usam o BarberPro
        </h1>
        <p className="text-gray-400 mt-3 max-w-2xl">
          Escolha a barbearia para ver as unidades e agendar direto no site de cada uma.
        </p>

        {error && <p className="mt-8 text-sm text-red-400">{error}</p>}
        {clients === null ? (
          <p className="mt-10 text-sm text-gray-400 inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Carregando...
          </p>
        ) : clients.length === 0 && !error ? (
          <p className="mt-10 text-gray-400">Nenhuma barbearia publicada ainda.</p>
        ) : (
          <ul className="mt-10 space-y-4">
            {clients.map((c) => {
              const isOpen = open === c.slug;
              const panelId = `filiais-${c.slug}`;
              return (
                <li key={c.slug} className="rounded-2xl border border-line overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : c.slug)}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="w-full flex items-center gap-4 p-5 text-left"
                    style={{ background: `linear-gradient(90deg, ${c.background} 0%, #0d0a0c 85%)` }}
                  >
                    {c.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.logoUrl} alt="" className="w-16 h-16 object-contain shrink-0" />
                    ) : (
                      <Store className="w-12 h-12 shrink-0" style={{ color: c.accent }} />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-xl sm:text-2xl font-semibold text-white">{c.name}</span>
                      <span className="block text-sm text-white/60 mt-0.5">
                        {c.units.length} {c.units.length === 1 ? "unidade" : "unidades"}
                        {c.units.length > 0 && ` · ${c.units.map((u) => u.name.replace(`${c.name.split(" ").slice(0, 2).join(" ")} — `, "")).join(" · ")}`}
                      </span>
                    </span>
                    <ChevronDown
                      className={`w-5 h-5 shrink-0 transition ${isOpen ? "rotate-180" : ""}`}
                      style={{ color: c.accent }}
                    />
                  </button>

                  {isOpen && (
                    <div id={panelId} className="border-t border-line bg-ink-900 p-5 space-y-4">
                      <ul className="grid sm:grid-cols-2 gap-4">
                        {c.units.map((u) => (
                          <li key={u.id}>
                            <a
                              href={`/u/${encodeURIComponent(u.slug)}`}
                              className="group block rounded-xl overflow-hidden border border-line hover:border-gray-500 transition"
                            >
                              <div className="relative h-32 bg-ink-800">
                                {u.heroUrl && (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={u.heroUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-95 transition" />
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/85 to-transparent" />
                                <p className="absolute bottom-3 left-4 right-4 font-display text-lg font-semibold text-white">{u.name}</p>
                              </div>
                              <div className="p-4 space-y-2 text-sm text-gray-300">
                                {u.address && (
                                  <p className="flex gap-2">
                                    <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: c.accent }} /> {u.address}
                                  </p>
                                )}
                                {u.openingHours && (
                                  <p className="flex gap-2">
                                    <Clock className="w-4 h-4 shrink-0 mt-0.5" style={{ color: c.accent }} /> {u.openingHours}
                                  </p>
                                )}
                                <span className="inline-flex items-center gap-1.5 font-semibold pt-1" style={{ color: c.accent }}>
                                  Agendar nesta unidade <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                                </span>
                              </div>
                            </a>
                          </li>
                        ))}
                      </ul>
                      <a
                        href={`/c/${encodeURIComponent(c.slug)}`}
                        className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-bone"
                      >
                        Página da {c.name} <ArrowRight className="w-4 h-4" />
                      </a>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
