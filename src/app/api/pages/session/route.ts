import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Perfil do usuário logado + nome da barbearia (usado pelo layout do CRM no front estático). */
export async function GET() {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const { data: settings } = await supabase
    .from("barbershop_settings")
    .select("name")
    .limit(1)
    .maybeSingle();

  return NextResponse.json({
    profile: auth.profile,
    shopName: settings?.name || "BarberPro CRM"
  });
}
