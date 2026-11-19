"use client";

import React, { useEffect, useState } from "react";
import PublicPortal from "@/components/public/PublicPortal";
import { apiFetch } from "@/lib/api-client";
import type { PublicPortalData } from "@/lib/public-portal-data";

/**
 * Carrega o portal público pela API. Com `fromPath`, lê o slug da URL real (/u/<slug>),
 * pois no front estático todas as unidades são servidas pelo mesmo HTML (rewrite do Firebase).
 */
export default function PublicPortalLoader({ fromPath = false }: { fromPath?: boolean }) {
  const [data, setData] = useState<PublicPortalData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let slug: string | undefined;
    if (fromPath) {
      const match = window.location.pathname.match(/^\/u\/([^/?#]+)/);
      slug = match ? decodeURIComponent(match[1]) : undefined;
      if (!slug) {
        setError("Unidade não encontrada.");
        return;
      }
    }

    const query = slug ? `?slug=${encodeURIComponent(slug)}` : "";
    apiFetch(`/api/public/portal${query}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(res.status === 404 ? "Unidade não encontrada." : json.error || "Falha ao carregar.");
          return;
        }
        setData(json as PublicPortalData);
      })
      .catch(() => setError("Não foi possível conectar ao servidor de agendamentos."));
  }, [fromPath]);

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-ink-950 text-gray-200 px-4 text-center">
        <h1 className="text-2xl font-bold">{error}</h1>
        <a href="/" className="text-sm text-brass underline">
          Voltar para o início
        </a>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ink-950 text-sm text-gray-400">
        Carregando agenda...
      </div>
    );
  }

  return (
    <PublicPortal
      settings={data.settings}
      services={data.services}
      products={data.products}
      barbers={data.barbers}
      branches={data.branches}
      lockedBranch={data.lockedBranch}
    />
  );
}
