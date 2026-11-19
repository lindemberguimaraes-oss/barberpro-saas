import { NextResponse } from "next/server";
import { isMaster, requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import type { BarbershopSettings, EmailConfigPublicView } from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const [
    { data: settingsList },
    { data: branches },
    { data: services },
    { data: products },
    { data: emailCfg }
  ] = await Promise.all([
    supabase.from("barbershop_settings").select("*"),
    supabase
      .from("branches")
      .select("*")
      .order("is_matrix", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase.from("services").select("*").order("created_at", { ascending: true }),
    supabase.from("products").select("*").order("created_at", { ascending: true }),
    supabase
      .from("barbershop_email_config")
      .select("sender_name, smtp_host, smtp_port, smtp_user, smtp_pass")
      .limit(1)
      .maybeSingle()
  ]);

  const fallbackSettings: BarbershopSettings = {
    id: "default",
    branch_id: null,
    name: "BarberPro Studio",
    slogan: "Estilo e precisão.",
    address: "Av. Principal, 1000",
    phone: "(85) 3333-0000",
    whatsapp: "5585999999999",
    instagram: "@barberpro",
    opening_hours: "Seg a Sáb: 09h às 21h",
    cnpj: "",
    highlight_enabled: true,
    highlight_title: "EXPERIÊNCIA COMPLETA DE BARBEARIA",
    highlight_description:
      "Agende online em segundos, escolha seu barbeiro favorito e receba confirmação e recibo por e-mail.",
    highlight_cta_text: "Agendar Horário",
    theme_preset: "executive_sharp",
    primary_color: "#dfa338",
    secondary_color: "#0d141e",
    logo_url: null,
    hero_banner_url: null,
    updated_at: new Date().toISOString()
  };

  // A senha SMTP nunca sai do servidor: só informa se existe.
  const emailConfig: EmailConfigPublicView = {
    sender_name: emailCfg?.sender_name || "Agendamentos BarberPro",
    smtp_host: emailCfg?.smtp_host || "smtp.gmail.com",
    smtp_port: emailCfg?.smtp_port || 465,
    smtp_user: emailCfg?.smtp_user || "",
    has_password: Boolean(emailCfg?.smtp_pass)
  };

  return NextResponse.json({
    settingsList: settingsList && settingsList.length > 0 ? settingsList : [fallbackSettings],
    branches: branches || [],
    services: services || [],
    products: products || [],
    emailConfig,
    currentUserRole: auth.profile.role,
    currentUserBranchId: isMaster(auth.profile.role) ? null : auth.profile.branch_id ?? null
  });
}
