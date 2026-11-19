import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMaster, requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const settingsSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  name: z.string().min(2),
  slogan: z.string().min(2),
  address: z.string().min(2),
  phone: z.string().min(4),
  whatsapp: z.string().optional().default(""),
  whatsapp_enabled: z.boolean().optional(),
  instagram: z.string().optional().default(""),
  opening_hours: z.string().min(2),
  cnpj: z.string().nullable().optional(),
  highlight_enabled: z.boolean().optional().default(true),
  highlight_title: z.string().optional().default("EXPERIÊNCIA COMPLETA DE BARBEARIA"),
  highlight_description: z.string().optional().default(""),
  highlight_cta_text: z.string().optional().default("Agendar Horário"),
  theme_preset: z.enum(["classic_gold", "urban_dark", "minimal_light", "executive_sharp", "custom"]),
  primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  secondary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  logo_url: z.string().nullable().optional(),
  hero_banner_url: z.string().nullable().optional()
});

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const branchId = searchParams.get("branchId")?.trim() || null;

  const supabase = await createClient();
  if (branchId) {
    const { data: branchSettings } = await supabase
      .from("barbershop_settings")
      .select("*")
      .eq("branch_id", branchId)
      .maybeSingle();
    if (branchSettings) {
      return NextResponse.json({ settings: branchSettings });
    }
  }

  const { data, error } = await supabase
    .from("barbershop_settings")
    .select("*")
    .is("branch_id", null)
    .limit(1)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const callerIsMaster = isMaster(auth.profile.role);
  const targetBranchId = callerIsMaster
    ? parsed.data.branch_id ?? null
    : auth.profile.branch_id ?? parsed.data.branch_id ?? null;

  const payload = {
    ...parsed.data,
    branch_id: targetBranchId,
    updated_at: new Date().toISOString()
  };

  const supabase = await createClient();
  const existingQuery = targetBranchId
    ? supabase.from("barbershop_settings").select("id").eq("branch_id", targetBranchId).maybeSingle()
    : supabase.from("barbershop_settings").select("id").is("branch_id", null).limit(1).maybeSingle();

  const { data: current } = await existingQuery;

  if (!current) {
    const { data, error } = await supabase
      .from("barbershop_settings")
      .insert(payload)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await logAuditEvent({
      supabase,
      actor: auth.profile,
      action: "UPDATE",
      entity: "barbershop_settings",
      entityId: data.id,
      summary: `Salvou configurações de site "${parsed.data.name}"${targetBranchId ? " (filial)" : " (global)"}`,
      details: { branch_id: targetBranchId, theme_preset: parsed.data.theme_preset },
      request
    });
    return NextResponse.json({ settings: data });
  }

  const { data, error } = await supabase
    .from("barbershop_settings")
    .update(payload)
    .eq("id", current.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "barbershop_settings",
    entityId: data.id,
    summary: `Atualizou layout/dados de site "${parsed.data.name}"${targetBranchId ? " (filial)" : " (global)"}`,
    details: { branch_id: targetBranchId, theme_preset: parsed.data.theme_preset },
    request
  });

  return NextResponse.json({ settings: data });
}
