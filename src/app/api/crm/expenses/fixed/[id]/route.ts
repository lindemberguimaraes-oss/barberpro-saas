import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-guard";
import { canProfileAccessBranch } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { migrationHint } from "@/lib/expenses-server";

const patchSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  category: z.string().min(2).max(60).optional(),
  amount: z.number().min(0).max(1000000).optional(),
  due_day: z.number().int().min(1).max(31).optional(),
  active: z.boolean().optional()
});

async function loadOwned(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("fixed_expenses").select("id, name, branch_id").eq("id", id).maybeSingle();
  return { supabase, existing: data };
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const { supabase, existing } = await loadOwned(id);
  if (!existing) return NextResponse.json({ error: "Despesa fixa não encontrada." }, { status: 404 });
  if (!canProfileAccessBranch(auth.profile, existing.branch_id)) {
    return NextResponse.json({ error: "Sem permissão para outra filial." }, { status: 403 });
  }

  const { data, error } = await supabase.from("fixed_expenses").update(parsed.data).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: migrationHint(error.message) }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "fixed_expenses",
    entityId: id,
    summary: `Atualizou despesa fixa "${data.name}"`,
    details: parsed.data,
    request
  });
  return NextResponse.json({ fixed: data });
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const { supabase, existing } = await loadOwned(id);
  if (!existing) return NextResponse.json({ error: "Despesa fixa não encontrada." }, { status: 404 });
  if (!canProfileAccessBranch(auth.profile, existing.branch_id)) {
    return NextResponse.json({ error: "Sem permissão para outra filial." }, { status: 403 });
  }

  // Remove só o cadastro; os pagamentos já lançados continuam no caixa (cash_movements).
  const { error } = await supabase.from("fixed_expenses").delete().eq("id", id);
  if (error) return NextResponse.json({ error: migrationHint(error.message) }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "fixed_expenses",
    entityId: id,
    summary: `Removeu a despesa fixa "${existing.name}"`,
    request
  });
  return NextResponse.json({ deleted: true });
}
