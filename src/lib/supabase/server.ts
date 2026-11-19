import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";

const SUPABASE_URL = () => process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const SUPABASE_ANON_KEY = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key";

function extractBearerToken(authorization: string | null): string | null {
  if (!authorization) return null;
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function createCookieClient(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  return createServerClient(SUPABASE_URL(), SUPABASE_ANON_KEY(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components cannot mutate cookies during render; handled by middleware.
        }
      }
    }
  });
}

/**
 * Cliente Supabase com a identidade do usuário da requisição (RLS aplicado).
 *
 * - Front estático (Firebase Hosting) → envia `Authorization: Bearer <access_token>`.
 * - Front servido pela própria VPS → sessão nos cookies (comportamento original).
 */
export async function createClient() {
  const headerStore = await headers();
  const token = extractBearerToken(headerStore.get("authorization"));

  if (!token) {
    return createCookieClient(await cookies());
  }

  const client = createSupabaseClient(SUPABASE_URL(), SUPABASE_ANON_KEY(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  // Sem sessão persistida, auth.getUser() sem argumento não conhece o token: valida este JWT.
  const originalGetUser = client.auth.getUser.bind(client.auth);
  client.auth.getUser = (jwt?: string) => originalGetUser(jwt ?? token);

  return client as unknown as ReturnType<typeof createCookieClient>;
}
