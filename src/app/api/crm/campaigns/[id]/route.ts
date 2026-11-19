import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-guard";
import { canProfileAccessBranch, isMasterRole } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { CAMPAIGN_AUDIENCES } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

const patchSchema = z
  .object({
    name: z.string().trim().min(3).max(80),
    headline: z.string().trim().min(3).max(90),
    message: z.string().trim().max(600),
    discount_pct: z.number().min(0).max(50),
    starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    audience: z.enum(CAMPAIGN_AUDIENCES),
    active: z.boolean()
  })
  .partial();

type Ctx = { params: Promise<{ id: string }> };

async function loadOwned(id: string, profile: { role: string; branch_id?: string | null }) {
  const supabase = await createClient();
  const { data } = await supabase.from("campaigns").select("*").eq("id", id).maybeSingle();
  if (!data) return { supabase, error: NextResponse.json({ error: "Campanha não encontrada." }, { status: 404 }) };
  // Campanha geral (sem filial) só o dono altera.
  const allowed = data.branch_id
    ? canProfileAccessBranch({ role: profile.role as never, branch_id: profile.branch_id ?? null }, data.branch_id)
    : isMasterRole(profile.role);
  if (!allowed) return { supabase, error: NextResponse.json({ error: "Sem permissão para esta campanha." }, { status: 403 }) };
  return { supabase, campaign: data };
}

export async function PATCH(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }
  const owned = await loadOwned(id, auth.profile);
  if (owned.error) return owned.error;

  const startsOn = parsed.data.starts_on ?? owned.campaign.starts_on;
  const endsOn = parsed.data.ends_on ?? owned.campaign.ends_on;
  if (endsOn < startsOn) {
    return NextResponse.json({ error: "A data final deve ser depois da inicial." }, { status: 400 });
  }

  const { data, error } = await owned.supabase.from("campaigns").update(parsed.data).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase: owned.supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "campaigns",
    entityId: id,
    summary:
      parsed.data.active === undefined
        ? `Editou a campanha "${data.name}"`
        : `${parsed.data.active ? "Reativou" : "Pausou"} a campanha "${data.name}"`,
    request
  });
  return NextResponse.json({ campaign: data });
}

export async function DELETE(request: NextRequest, context: Ctx) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const owned = await loadOwned(id, auth.profile);
  if (owned.error) return owned.error;

  // Agendamentos da campanha continuam existindo (campaign_id vira NULL, o desconto fica).
  const { error } = await owned.supabase.from("campaigns").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase: owned.supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "campaigns",
    entityId: id,
    summary: `Removeu a campanha "${owned.campaign.name}" (cupom ${owned.campaign.code})`,
    request
  });
  return NextResponse.json({ ok: true });
}
