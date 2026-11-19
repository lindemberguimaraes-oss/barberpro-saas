"use client";

import { createClient } from "@/lib/supabase/client";

/**
 * Onde está a API (Next.js na VPS), em ordem de prioridade:
 *
 * 1. NEXT_PUBLIC_API_BASE_URL — URL fixa definida no build (ex.: domínio próprio).
 * 2. NEXT_PUBLIC_API_CONFIG_URL — JSON público `{ "api_base_url": "..." }` lido em tempo de
 *    execução. A VPS (scripts/publish-tunnel-url.sh) atualiza esse arquivo no Supabase Storage
 *    sempre que a URL do túnel Cloudflare muda, então o front no Firebase não precisa de rebuild.
 * 3. Vazio — mesma origem (site servido pela própria VPS / dev local).
 */
const STATIC_API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
const API_CONFIG_URL = process.env.NEXT_PUBLIC_API_CONFIG_URL || "";

let apiBasePromise: Promise<string> | null = null;

async function loadApiBase(): Promise<string> {
  if (STATIC_API_BASE || !API_CONFIG_URL) return STATIC_API_BASE;
  try {
    const res = await fetch(`${API_CONFIG_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const json = (await res.json()) as { api_base_url?: string };
    return (json.api_base_url || "").replace(/\/+$/, "");
  } catch {
    apiBasePromise = null; // tenta de novo na próxima chamada
    return "";
  }
}

export function getApiBase(): Promise<string> {
  if (!apiBasePromise) apiBasePromise = loadApiBase();
  return apiBasePromise;
}

async function getAccessToken(): Promise<string | null> {
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * Substituto de fetch() para chamadas à API: aponta para a VPS e envia o token
 * do Supabase em `Authorization: Bearer`, já que o front (Firebase) e a API (VPS)
 * ficam em domínios diferentes e os cookies de sessão não atravessam.
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!input.startsWith("/api")) return fetch(input, init);

  const headers = new Headers(init.headers || {});
  if (!headers.has("Authorization")) {
    const token = await getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  const base = await getApiBase();
  try {
    return await fetch(`${base}${input}`, { ...init, headers });
  } catch (err) {
    // Se o túnel mudou de endereço desde que a página abriu, relê a configuração e tenta 1x.
    if (!API_CONFIG_URL || STATIC_API_BASE) throw err;
    apiBasePromise = null;
    const freshBase = await getApiBase();
    if (freshBase === base) throw err;
    return fetch(`${freshBase}${input}`, { ...init, headers });
  }
}
