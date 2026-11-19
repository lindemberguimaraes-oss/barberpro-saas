import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearchTerm } from "@/lib/search";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const entity = searchParams.get("entity")?.trim() || "";
  const actorId = searchParams.get("actorId")?.trim() || "";
  const q = sanitizeSearchTerm(searchParams.get("q"));

  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(150);

  if (entity && entity !== "ALL") {
    query = query.eq("entity", entity);
  }
  if (actorId && actorId !== "ALL") {
    query = query.eq("actor_id", actorId);
  }
  if (q) {
    query = query.or(`summary.ilike.%${q}%,actor_name.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ logs: data || [] });
}
