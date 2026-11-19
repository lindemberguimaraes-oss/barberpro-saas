import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const ADMIN_ONLY_CRM_PATHS = ["/crm/cms", "/crm/equipe"];
const MASTER_ONLY_CRM_PATHS = ["/crm/filiais"];

/**
 * Origens autorizadas a chamar a API pelo navegador (front estático no Firebase Hosting).
 * Ex.: ALLOWED_ORIGINS=https://barberpro-xyz.web.app,https://barberpro-xyz.firebaseapp.com
 */
function getAllowedOrigins(): string[] {
  return (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function applyCors(request: NextRequest, response: NextResponse): NextResponse {
  const origin = request.headers.get("origin");
  if (origin && getAllowedOrigins().includes(origin)) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
    response.headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    response.headers.set("Access-Control-Max-Age", "86400");
  }
  return response;
}

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    if (request.method === "OPTIONS") {
      return applyCors(request, new NextResponse(null, { status: 204 }));
    }
    return applyCors(request, NextResponse.next());
  }

  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    if (request.nextUrl.pathname.startsWith("/crm")) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      }
    }
  });

  const {
    data: { user }
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith("/crm")) {
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }

    const { data: profile } = await supabase
      .from("users_profiles")
      .select("role, active")
      .eq("id", user.id)
      .single();

    if (!profile || !profile.active) {
      return NextResponse.redirect(new URL("/login?error=inactive", request.url));
    }

    const isMasterOnly = MASTER_ONLY_CRM_PATHS.some((p) => pathname.startsWith(p));
    if (isMasterOnly && profile.role !== "MASTER") {
      return NextResponse.redirect(new URL("/crm/dashboard?error=forbidden", request.url));
    }

    const isAdminOnly = ADMIN_ONLY_CRM_PATHS.some((p) => pathname.startsWith(p));
    if (isAdminOnly && profile.role !== "ADMIN" && profile.role !== "MASTER") {
      return NextResponse.redirect(new URL("/crm/agenda?error=forbidden", request.url));
    }
  }

  if (pathname === "/login" && user) {
    return NextResponse.redirect(new URL("/crm/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/crm/:path*", "/login", "/api/:path*"]
};
