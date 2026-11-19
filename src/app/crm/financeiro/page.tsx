"use client";

import React, { useEffect, useState } from "react";
import { Receipt, Wallet } from "lucide-react";
import FinanceiroClient from "@/components/crm/FinanceiroClient";
import ExpensesClient from "@/components/crm/ExpensesClient";
import { useCrmSession } from "@/components/crm/CrmSession";

type Tab = "caixa" | "despesas";

/**
 * Caixa com sub-abas:
 * - Dono/Gerente: "Caixa e comissões" | "Despesas"
 * - Barbeiro: só a própria produção/comissões
 * - Recepcionista: só Despesas (não vê comissões)
 * A aba aberta fica na URL (?aba=despesas) para poder ser compartilhada.
 */
export default function FinanceiroPage() {
  const { profile } = useCrmSession();
  const role = profile.role;

  const tabs: { id: Tab; label: string; icon: typeof Wallet }[] =
    role === "MASTER" || role === "ADMIN"
      ? [
          { id: "caixa", label: "Caixa e comissões", icon: Wallet },
          { id: "despesas", label: "Despesas", icon: Receipt }
        ]
      : role === "RECEPCIONISTA"
        ? [{ id: "despesas", label: "Despesas", icon: Receipt }]
        : [{ id: "caixa", label: "Minhas comissões", icon: Wallet }];

  const [tab, setTab] = useState<Tab>(tabs[0].id);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("aba");
    if (wanted === "despesas" || wanted === "caixa") {
      if (tabs.some((t) => t.id === wanted)) setTab(wanted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("aba", next);
    window.history.replaceState(null, "", url.toString());
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line">
        <h1 className="font-display text-3xl font-semibold tracking-tight pb-3">Caixa</h1>
        {tabs.length > 1 && (
          <div role="tablist" aria-label="Seções do caixa" className="flex gap-1 -mb-px">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`painel-${t.id}`}
                  id={`aba-${t.id}`}
                  onClick={() => selectTab(t.id)}
                  className={`px-4 py-2.5 text-sm inline-flex items-center gap-2 border-b-2 transition ${
                    active
                      ? "border-brass text-bone font-medium"
                      : "border-transparent text-gray-400 hover:text-bone"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? "text-brass" : ""}`} />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div role="tabpanel" id={`painel-${tab}`} aria-labelledby={`aba-${tab}`}>
        {tab === "despesas" ? (
          <ExpensesClient />
        ) : (
          <FinanceiroClient
            userRole={profile.role}
            userName={profile.full_name}
            userBranchId={profile.branch_id ?? null}
          />
        )}
      </div>
    </div>
  );
}
