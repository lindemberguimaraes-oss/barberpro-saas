"use client";

import React, { useEffect, useState } from "react";
import PublicPortal from "@/components/public/PublicPortal";
import UnitChooser from "@/components/public/UnitChooser";
import { apiFetch } from "@/lib/api-client";
import type { PublicPortalData } from "@/lib/public-portal-data";

/**
 * Site público de uma barbearia cliente, carregado pela API (o front estático usa um
 * único HTML por rota e lê o endereço real da URL — rewrites do Firebase):
 * - mode "brand":  /c/<cliente>  → escolha da unidade (ou vai direto, se só houver uma)
 * - mode "branch": /u/<unidade>  → site de agendamento da unidade
 */
export default function PublicPortalLoader({ mode }: { mode: "brand" | "branch" }) {
  const [data, setData] = useState<PublicPortalData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const prefix = mode === "brand" ? "c" : "u";
    const match = window.location.pathname.match(new RegExp(`^/${prefix}/([^/?#]+)`));
    const slug = match ? decodeURIComponent(match[1]).toLowerCase() : "";
    const notFound = mode === "brand" ? "Barbearia não encontrada." : "Unidade não encontrada.";
    if (!slug || slug === "_") {
      setError(notFound);
      return;
    }

    const query = mode === "branch" ? `?slug=${encodeURIComponent(slug)}` : "";
    apiFetch(`/api/public/portal${query}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(res.status === 404 ? notFound : json.error || "Falha ao carregar.");
          return;
        }
        const portal = json as PublicPortalData;
        if (mode === "brand" && portal.brandSlug?.toLowerCase() !== slug) {
          setError(notFound);
          return;
        }
        setData(portal);
      })
      .catch(() => setError("Não foi possível conectar ao servidor de agendamentos."));
  }, [mode]);

  const units = data?.units ?? [];
  const onlyUnit = mode === "brand" && units.length === 1 ? units[0] : null;

  useEffect(() => {
    if (onlyUnit) window.location.replace(`/u/${encodeURIComponent(onlyUnit.slug)}${window.location.search}`);
  }, [onlyUnit]);

  useEffect(() => {
    if (!data) return;
    document.title =
      mode === "brand" ? `${data.settings.name} • Escolha sua unidade` : `${data.settings.name} • Agende seu horário`;
  }, [data, mode]);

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

  if (!data || onlyUnit) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ink-950 text-sm text-gray-400">
        Carregando...
      </div>
    );
  }

  if (mode === "brand") {
    if (units.length === 0) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-ink-950 text-gray-300 px-4 text-center">
          Nenhuma unidade com agendamento online no momento.
        </div>
      );
    }
    return <UnitChooser settings={data.settings} units={units} />;
  }

  return (
    <PublicPortal
      settings={data.settings}
      services={data.services}
      products={data.products}
      barbers={data.barbers}
      branches={data.branches}
      lockedBranch={data.lockedBranch}
      brandSlug={data.brandSlug}
    />
  );
}
