"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Search, Trash2, UserPlus, X } from "lucide-react";
import type { Customer } from "@/types/database";

function daysSinceVisit(lastVisitAt: string | null): number | null {
  if (!lastVisitAt) return null;
  const ms = Date.now() - new Date(lastVisitAt).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

export default function ClientesPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<"ALL" | "INACTIVE_30D" | "NO_SHOWS">("ALL");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);

  function notify(msg: string, error = false) {
    setToast({ msg, error });
    setTimeout(() => setToast(null), 4000);
  }

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/crm/customers?q=${encodeURIComponent(query)}`);
      const json = await res.json();
      setCustomers(json.customers || []);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(loadCustomers, 250);
    return () => clearTimeout(timer);
  }, [loadCustomers]);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (segment === "INACTIVE_30D") {
        const d = daysSinceVisit(c.last_visit_at);
        return d === null ? c.total_cuts > 0 : d >= 30;
      }
      if (segment === "NO_SHOWS") {
        return c.total_no_shows > 0;
      }
      return true;
    });
  }, [customers, segment]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setModalError(null);
    setSaving(true);
    try {
      const url = editing.id ? `/api/crm/customers/${editing.id}` : "/api/crm/customers";
      const method = editing.id ? "PATCH" : "POST";
      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editing.name,
          email: editing.email || "",
          phone: editing.phone,
          notes_preferences: editing.notes_preferences || ""
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error || "Não foi possível salvar o cliente.");
        return;
      }
      setEditing(null);
      notify(editing.id ? "Cadastro atualizado!" : "Cliente cadastrado com sucesso!");
      void loadCustomers();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Excluir cliente? (Requer perfil Admin/Master)")) return;
    const res = await apiFetch(`/api/crm/customers/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Sem permissão para excluir cliente.", true);
      return;
    }
    notify("Cliente excluído.");
    void loadCustomers();
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl text-xs font-bold ${
            toast.error ? "bg-red-600 text-white" : "bg-emerald-600 text-white"
          }`}
        >
          {toast.msg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-brass">Base de Clientes (CRM)</h1>
          <p className="text-sm text-gray-400">
            Histórico de cortes, última visita, alertas de retorno, faltas e preferências de atendimento.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setModalError(null);
            setEditing({ name: "", email: "", phone: "", notes_preferences: "" });
          }}
          className="px-4 py-2.5 rounded-xl bg-brass text-ink-950 font-bold text-xs uppercase flex items-center gap-2"
        >
          <UserPlus className="w-4 h-4" /> Novo Cliente
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome, e-mail ou telefone..."
            className="w-full rounded-xl bg-ink-800 border border-line pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-brass"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: "ALL", label: "Todos" },
              { key: "INACTIVE_30D", label: "Sem retorno (+30d)" },
              { key: "NO_SHOWS", label: "Com faltas" }
            ] as const
          ).map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => setSegment(chip.key)}
              className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition ${
                segment === chip.key
                  ? "bg-brass text-ink-950 border-brass"
                  : "bg-ink-800 text-gray-300 border-line hover:border-brass/50"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-ink-800 overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="bg-ink-850 border-b border-line text-xs uppercase text-gray-400">
            <tr>
              <th className="p-3.5">Cliente</th>
              <th className="p-3.5">Contato</th>
              <th className="p-3.5">Cortes / Faltas</th>
              <th className="p-3.5">Última Visita</th>
              <th className="p-3.5">Total Gasto</th>
              <th className="p-3.5">Preferências</th>
              <th className="p-3.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-gray-400">
                  Carregando...
                </td>
              </tr>
            ) : filteredCustomers.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-gray-400">
                  Nenhum cliente encontrado para este filtro.
                </td>
              </tr>
            ) : (
              filteredCustomers.map((c) => {
                const dVisit = daysSinceVisit(c.last_visit_at);
                const needsReturn = dVisit !== null && dVisit >= 30;
                return (
                  <tr key={c.id} className="hover:bg-ink-850/60">
                    <td className="p-3.5 font-bold">
                      {c.name}
                      {needsReturn && (
                        <span className="ml-2 text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          {dVisit}d sem vir
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-xs text-gray-400">
                      <div>{c.email || "—"}</div>
                      <div>{c.phone}</div>
                    </td>
                    <td className="p-3.5 text-xs">
                      <span className="text-emerald-400 font-bold">{c.total_cuts} cortes</span> /{" "}
                      <span className="text-red-400 font-bold">{c.total_no_shows} faltas</span>
                    </td>
                    <td className="p-3.5 text-xs text-gray-300">
                      {c.last_visit_at
                        ? new Date(c.last_visit_at).toLocaleDateString("pt-BR", {
                            timeZone: "America/Sao_Paulo"
                          })
                        : "Primeira visita"}
                    </td>
                    <td className="p-3.5 font-bold text-brass">
                      R$ {Number(c.total_spent).toFixed(2)}
                    </td>
                    <td className="p-3.5 text-xs text-gray-400 max-w-xs truncate">
                      {c.notes_preferences || "—"}
                    </td>
                    <td className="p-3.5 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setEditing(c);
                        }}
                        className="p-1.5 rounded-lg bg-ink-850 border border-line hover:border-brass"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        className="p-1.5 rounded-lg bg-red-500/15 text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-md w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-display text-lg font-bold text-brass">
                {editing.id ? "Editar Cliente" : "Novo Cliente"}
              </h3>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            {modalError && (
              <div className="mb-3 p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-400 text-xs font-semibold">
                {modalError}
              </div>
            )}
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 mb-1">Nome *</label>
                <input
                  required
                  value={editing.name || ""}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={editing.email || ""}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">WhatsApp *</label>
                  <input
                    required
                    value={editing.phone || ""}
                    onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Preferências / Observações</label>
                <input
                  value={editing.notes_preferences || ""}
                  onChange={(e) => setEditing({ ...editing, notes_preferences: e.target.value })}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl bg-ink-900 border border-line"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-brass text-ink-950 font-bold"
                >
                  {saving ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
