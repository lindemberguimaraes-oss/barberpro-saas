"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import CrmSidebar from "@/components/crm/CrmSidebar";
import {
  CrmSessionProvider,
  PageError,
  PageLoading,
  type CrmSession
} from "@/components/crm/CrmSession";
import { apiFetch } from "@/lib/api-client";
import { crmForbiddenRedirect } from "@/lib/crm-access";
import DailyExpenseGate from "@/components/crm/DailyExpenseGate";

const ADMIN_ONLY_CRM_PATHS = ["/crm/cms", "/crm/equipe"];
const MASTER_ONLY_CRM_PATHS = ["/crm/filiais"];

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/crm";
  const [session, setSession] = useState<CrmSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/pages/session", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
          return;
        }
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Falha ao carregar a sessão.");
          return;
        }
        setSession(json as CrmSession);
      } catch {
        if (!cancelled) setError("Não foi possível conectar à API do CRM.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // A sessão é carregada uma vez; a navegação entre páginas reaproveita o layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // Mesmas regras de acesso que o middleware aplicava no servidor.
  // (A API continua validando o papel em todas as rotas.)
  const role = session?.profile.role;
  const forbiddenRedirect = role ? crmForbiddenRedirect(role, pathname) : null;

  useEffect(() => {
    if (forbiddenRedirect) router.replace(forbiddenRedirect);
  }, [forbiddenRedirect, router]);

  useEffect(() => {
    document.title = session ? `${session.shopName} · Painel BarberPro` : "Painel BarberPro";
  }, [session, pathname]);

  if (error) {
    return (
      <div className="min-h-screen bg-ink-950 p-8">
        <PageError message={error} />
      </div>
    );
  }

  if (!session || forbiddenRedirect) {
    return (
      <div className="min-h-screen bg-ink-950">
        <PageLoading label="Carregando CRM..." />
      </div>
    );
  }

  return (
    <CrmSessionProvider value={session}>
      <div className="min-h-screen flex flex-col lg:flex-row bg-ink-950 text-bone">
        <CrmSidebar profile={session.profile} shopName={session.shopName} />
        <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-7xl w-full">{children}</main>
      </div>
      {/* Checklist diário de despesas: bloqueia a tela no horário da filial até ser respondido. */}
      <DailyExpenseGate enabled={role === "ADMIN" || role === "RECEPCIONISTA"} />
    </CrmSessionProvider>
  );
}
