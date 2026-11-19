import { NextResponse } from "next/server";
import { requireMaster } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Pedidos do formulário da vitrine (só o dono vê). */
export async function GET() {
  const auth = await requireMaster();
  if (!auth.ok) return auth.response;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saas_leads")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    const setup = /does not exist|schema cache/i.test(error.message);
    return NextResponse.json(
      { leads: [], error: setup ? "Rode supabase/saas_leads_brand.sql no Supabase." : error.message },
      { status: setup ? 200 : 500 }
    );
  }
  return NextResponse.json({ leads: data || [] });
}
