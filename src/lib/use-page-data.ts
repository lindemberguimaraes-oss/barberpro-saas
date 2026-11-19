"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";

export type PageDataState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

/**
 * Carrega os dados de uma página do CRM a partir da API (VPS).
 * 401 → volta para o login; 403 → volta para a agenda (mesma regra do antigo middleware).
 */
export function usePageData<T>(path: string): PageDataState<T> {
  const router = useRouter();
  const [state, setState] = useState<PageDataState<T>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(path, { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          router.replace("/crm/agenda?error=forbidden");
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setState({ status: "error", message: json.error || "Falha ao carregar dados." });
          return;
        }
        setState({ status: "ready", data: json as T });
      } catch {
        if (!cancelled) setState({ status: "error", message: "Não foi possível conectar à API." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path, router]);

  return state;
}
