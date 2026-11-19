"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Copy, ExternalLink, Loader2, MapPin, Pencil, Phone, Scissors, Store, Users } from "lucide-react";
import { apiFetch } from "@/lib/api-client";

interface ClientBranch {
  id: string;
  name: string;
  slug: string | null;
  address: string;
  phone: string;
  active: boolean;
  isMatrix: boolean;
  isTest: boolean;
  services: number;
  barbers: number;
  team: number;
}

interface Client {
  slug: string | null;
  name: string;
  logoUrl: string | null;
  accent: string;
  background: string;
  branches: ClientBranch[];
}

const ghost =
  "px-3 py-1.5 rounded-lg border border-line text-xs text-gray-300 hover:text-bone hover:border-gray-500 inline-flex items-center gap-1.5 transition";

/** Barbearias clientes e as filiais de cada uma, com os links públicos para copiar ou abrir. */
export default function ClientsOverview({ onEditBranches }: { onEditBranches: () => void }) {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/crm/clients", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Falha ao carregar.");
        setClients([]);
        return;
      }
      const list = (json.clients || []) as Client[];
      setClients(list);
      if (list.length === 1) setOpen(list[0].slug || list[0].name);
    } catch {
      setError("Não foi possível conectar à API.");
      setClients([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToast("Link copiado.");
    } catch {
      window.prompt("Copie o link:", text);
      return;
    }
    window.setTimeout(() => setToast(null), 2500);
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-400">
        Barbearias clientes e as filiais de cada uma. Abra uma barbearia para ver os links de agendamento das unidades,
        o tamanho do catálogo e da equipe. Para cadastrar ou editar filiais, use a aba Filiais.
      </p>

      {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

      {clients === null ? (
        <p className="text-sm text-gray-400 inline-flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando...
        </p>
      ) : (
        <ul className="space-y-4">
          {clients.map((c) => {
            const key = c.slug || c.name;
            const isOpen = open === key;
            const panelId = `filiais-${key}`;
            const activeBranches = c.branches.filter((b) => b.active);
            const realBranches = activeBranches.filter((b) => !b.isTest);
            const clientUrl = c.slug ? `${origin}/c/${c.slug}` : null;
            return (
              <li key={key} className="rounded-2xl border border-line overflow-hidden bg-ink-800">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : key)}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  className="w-full flex items-center gap-4 p-5 text-left"
                  style={{ background: `linear-gradient(90deg, ${c.background} 0%, transparent 85%)` }}
                >
                  {c.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.logoUrl} alt="" className="w-14 h-14 object-contain shrink-0" />
                  ) : (
                    <Store className="w-10 h-10 shrink-0" style={{ color: c.accent }} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-xl font-semibold">{c.name}</span>
                    <span className="block text-sm text-gray-400 mt-0.5">
                      {realBranches.length} {realBranches.length === 1 ? "filial" : "filiais"}
                      {realBranches.length > 0 && ` · ${realBranches.map((b) => b.name.split(" — ").pop()).join(" · ")}`}
                      {activeBranches.length > realBranches.length && " · + filial de teste"}
                    </span>
                  </span>
                  <ChevronDown className={`w-5 h-5 shrink-0 transition ${isOpen ? "rotate-180" : ""}`} style={{ color: c.accent }} />
                </button>

                {isOpen && (
                  <div id={panelId} className="border-t border-line p-5 space-y-5">
                    {clientUrl && (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="text-gray-400">Página da barbearia (escolha de unidade):</span>
                        <code className="text-xs bg-ink-900 border border-line rounded px-2 py-1">{clientUrl}</code>
                        <button type="button" className={ghost} onClick={() => copy(clientUrl)}>
                          <Copy className="w-3.5 h-3.5" /> Copiar
                        </button>
                        <a href={`/c/${c.slug}`} target="_blank" rel="noreferrer" className={ghost}>
                          <ExternalLink className="w-3.5 h-3.5" /> Abrir
                        </a>
                      </div>
                    )}

                    <ul className="grid lg:grid-cols-2 gap-4">
                      {activeBranches.map((b) => {
                        const url = b.slug ? `${origin}/u/${b.slug}` : null;
                        return (
                          <li key={b.id} className={`rounded-xl border border-line bg-ink-900 p-4 space-y-3 ${b.active ? "" : "opacity-60"}`}>
                            <div className="flex items-start justify-between gap-3">
                              <p className="font-semibold">
                                {b.name}
                                {b.isMatrix && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-brass/15 text-brass align-middle">Matriz</span>}
                                {b.isTest && (
                                  <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 align-middle">
                                    Teste · fora da página do cliente
                                  </span>
                                )}
                              </p>
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap ${
                                  b.active ? "bg-emerald-500/15 text-emerald-300" : "bg-gray-500/15 text-gray-400"
                                }`}
                              >
                                {b.active ? "Ativa" : "Desativada"}
                              </span>
                            </div>
                            {b.address && (
                              <p className="text-sm text-gray-400 flex gap-2">
                                <MapPin className="w-4 h-4 shrink-0 mt-0.5" /> {b.address}
                              </p>
                            )}
                            {b.phone && (
                              <p className="text-sm text-gray-400 flex gap-2">
                                <Phone className="w-4 h-4 shrink-0 mt-0.5" /> {b.phone}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-3 text-xs">
                              <span className={`inline-flex items-center gap-1 ${b.services ? "text-gray-300" : "text-amber-300"}`}>
                                <Scissors className="w-3.5 h-3.5" /> {b.services} serviço(s)
                              </span>
                              <span className={`inline-flex items-center gap-1 ${b.barbers ? "text-gray-300" : "text-amber-300"}`}>
                                <Users className="w-3.5 h-3.5" /> {b.barbers} profissional(is) · {b.team} na equipe
                              </span>
                            </div>
                            {b.active && b.barbers === 0 && (
                              <p className="text-xs text-amber-300">Sem profissionais: o site mostra o catálogo, mas ninguém consegue agendar.</p>
                            )}
                            <div className="flex flex-wrap gap-2 pt-1">
                              {url && b.active && (
                                <>
                                  <button type="button" className={ghost} onClick={() => copy(url)}>
                                    <Copy className="w-3.5 h-3.5" /> Copiar link de agendamento
                                  </button>
                                  <a href={`/u/${b.slug}`} target="_blank" rel="noreferrer" className={ghost}>
                                    <ExternalLink className="w-3.5 h-3.5" /> Abrir site
                                  </a>
                                </>
                              )}
                              <button type="button" className={ghost} onClick={onEditBranches}>
                                <Pencil className="w-3.5 h-3.5" /> Editar filial
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-xl border border-emerald-500/40 bg-ink-850 px-4 py-3 text-sm text-emerald-300 shadow-lift inline-flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4" /> {toast}
        </div>
      )}
    </div>
  );
}
