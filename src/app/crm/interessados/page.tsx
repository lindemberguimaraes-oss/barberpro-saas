"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Inbox, Loader2, Mail, Phone } from "lucide-react";
import { apiFetch } from "@/lib/api-client";

interface Lead {
  id: string;
  name: string;
  shop_name: string;
  city: string | null;
  email: string;
  phone: string | null;
  units: number | null;
  message: string | null;
  status: "NOVO" | "CONTATADO" | "FECHADO" | "DESCARTADO";
  created_at: string;
}

const STATUS: { id: Lead["status"]; label: string; tone: string }[] = [
  { id: "NOVO", label: "Novo", tone: "bg-sky-500/15 text-sky-300" },
  { id: "CONTATADO", label: "Contatado", tone: "bg-amber-500/15 text-amber-300" },
  { id: "FECHADO", label: "Virou cliente", tone: "bg-emerald-500/15 text-emerald-300" },
  { id: "DESCARTADO", label: "Descartado", tone: "bg-gray-500/15 text-gray-400" }
];

/** Pedidos do formulário "Quero para minha barbearia" da vitrine do BarberPro. */
export default function InteressadosPage() {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/crm/leads", { cache: "no-store" });
      const json = await res.json();
      setLeads(json.leads || []);
      setError(json.error || null);
    } catch {
      setError("Não foi possível conectar à API.");
      setLeads([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function setStatus(lead: Lead, status: Lead["status"]) {
    setLeads((prev) => prev?.map((l) => (l.id === lead.id ? { ...l, status } : l)) ?? null);
    const res = await apiFetch(`/api/crm/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });
    if (!res.ok) {
      setError("Não foi possível atualizar.");
      void load();
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Interessados</h1>
        <p className="text-sm text-gray-400 mt-1">
          Barbearias que pediram o BarberPro pelo formulário da página inicial. Cada pedido também chega por e-mail.
        </p>
      </header>
      {error && <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{error}</div>}
      {leads === null ? (
        <p className="text-sm text-gray-400 inline-flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando...
        </p>
      ) : leads.length === 0 ? (
        <div className="rounded-2xl border border-line bg-ink-800 p-8 text-center text-gray-400">
          <Inbox className="w-8 h-8 mx-auto text-brass" />
          <p className="mt-2">Nenhum pedido ainda.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {leads.map((l) => {
            const st = STATUS.find((s) => s.id === l.status) || STATUS[0];
            return (
              <li key={l.id} className="rounded-2xl border border-line bg-ink-800 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-lg">
                      {l.shop_name}
                      <span className={`ml-2 text-xs px-2 py-0.5 rounded-full align-middle ${st.tone}`}>{st.label}</span>
                    </p>
                    <p className="text-sm text-gray-400">
                      {l.name}
                      {l.city ? ` · ${l.city}` : ""}
                      {l.units ? ` · ${l.units >= 10 ? "6+" : l.units} unidade(s)` : ""} ·{" "}
                      {new Date(l.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                    </p>
                  </div>
                  <label className="text-sm">
                    <span className="sr-only">Situação de {l.shop_name}</span>
                    <select
                      value={l.status}
                      onChange={(e) => setStatus(l, e.target.value as Lead["status"])}
                      className="rounded-lg bg-ink-900 border border-line px-3 py-2"
                    >
                      {STATUS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  <a href={`mailto:${l.email}`} className="inline-flex items-center gap-1.5 text-brass hover:text-brass-light">
                    <Mail className="w-4 h-4" /> {l.email}
                  </a>
                  {l.phone && (
                    <a href={`tel:${l.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 text-gray-300">
                      <Phone className="w-4 h-4" /> {l.phone}
                    </a>
                  )}
                </div>
                {l.message && <p className="mt-3 text-sm text-gray-300 whitespace-pre-wrap">{l.message}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
