import { NextResponse } from "next/server";
import { requireMaster } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Aba "Barbearias" do CRM (só o dono): cada barbearia cliente com as suas filiais,
 * os endereços públicos e quantos serviços e profissionais cada filial tem.
 * Hoje o banco guarda um cliente (configuração geral); a resposta já é uma lista.
 */
export async function GET() {
  const auth = await requireMaster();
  if (!auth.ok) return auth.response;
  const supabase = await createClient();

  const [{ data: settings }, { data: branches }, { data: services }, { data: staff }] = await Promise.all([
    supabase.from("barbershop_settings").select("*").is("branch_id", null),
    supabase.from("branches").select("*").order("is_matrix", { ascending: false }).order("created_at", { ascending: true }),
    supabase.from("services").select("branch_id, active"),
    supabase.from("users_profiles").select("branch_id, role, active")
  ]);

  const countBy = <T extends { branch_id: string | null; active: boolean }>(rows: T[] | null, id: string, extra?: (r: T) => boolean) =>
    (rows || []).filter((r) => r.branch_id === id && r.active && (!extra || extra(r))).length;

  const clients = (settings || []).map((s) => ({
    slug: s.brand_slug ?? null,
    name: s.name,
    logoUrl: s.logo_url ?? null,
    accent: s.primary_color || "#eabc81",
    background: s.secondary_color || "#391f2a",
    branches: (branches || []).map((b) => ({
      id: b.id,
      name: b.name,
      slug: b.slug ?? null,
      address: b.address || "",
      phone: b.phone || "",
      active: Boolean(b.active),
      isMatrix: Boolean(b.is_matrix),
      isTest: Boolean(b.is_test),
      services: countBy(services, b.id),
      barbers: countBy(staff, b.id, (r) => r.role === "COLABORADOR" || r.role === "ADMIN"),
      team: countBy(staff, b.id)
    }))
  }));

  return NextResponse.json({ clients });
}
