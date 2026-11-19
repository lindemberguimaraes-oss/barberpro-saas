"use client";

import React, { useEffect, useState } from "react";
import { Building2, Store } from "lucide-react";
import ClientsOverview from "@/components/crm/ClientsOverview";
import FiliaisClient from "@/components/crm/FiliaisClient";
import { PageError, PageLoading } from "@/components/crm/CrmSession";
import { usePageData } from "@/lib/use-page-data";
import type { Branch, UserProfile } from "@/types/database";

type Tab = "visao" | "filiais";

interface FiliaisData {
  branches: Branch[];
  staff: Pick<UserProfile, "id" | "full_name" | "role" | "branch_id" | "active">[];
}

const TABS: { id: Tab; label: string; icon: typeof Store }[] = [
  { id: "visao", label: "Barbearias", icon: Store },
  { id: "filiais", label: "Filiais", icon: Building2 }
];

/**
 * Barbearias (só o dono), com sub-abas:
 * - Barbearias: cada cliente com as filiais, links públicos e números;
 * - Filiais: cadastro e edição das unidades (antiga tela Filiais).
 * A aba aberta fica na URL (?aba=filiais).
 */
export default function BarbeariasPage() {
  const [tab, setTab] = useState<Tab>("visao");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("aba") === "filiais") setTab("filiais");
  }, []);

  function selectTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "filiais") url.searchParams.set("aba", "filiais");
    else url.searchParams.delete("aba");
    window.history.replaceState(null, "", url.toString());
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line">
        <h1 className="font-display text-3xl font-semibold tracking-tight pb-3">Barbearias</h1>
        <div role="tablist" aria-label="Seções de barbearias" className="flex gap-1 -mb-px">
          {TABS.map((t) => {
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
                  active ? "border-brass text-bone font-medium" : "border-transparent text-gray-400 hover:text-bone"
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? "text-brass" : ""}`} />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" id={`painel-${tab}`} aria-labelledby={`aba-${tab}`}>
        {tab === "visao" ? <ClientsOverview onEditBranches={() => selectTab("filiais")} /> : <FiliaisPanel />}
      </div>
    </div>
  );
}

function FiliaisPanel() {
  const state = usePageData<FiliaisData>("/api/pages/filiais");
  if (state.status === "loading") return <PageLoading />;
  if (state.status === "error") return <PageError message={state.message} />;
  return <FiliaisClient initialBranches={state.data.branches} staffSummary={state.data.staff} />;
}
