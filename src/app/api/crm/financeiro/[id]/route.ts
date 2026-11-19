import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { canProfileAccessBranch } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("cash_movements")
    .select("id, branch_id, movement_type, description, amount")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Lançamento não encontrado." }, { status: 404 });
  }
  if (!canProfileAccessBranch(auth.profile, existing.branch_id)) {
    return NextResponse.json(
      { error: "Sem permissão para excluir lançamento de outra filial." },
      { status: 403 }
    );
  }

  const { error } = await supabase.from("cash_movements").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "cash_movements",
    entityId: id,
    summary: `Removeu lançamento financeiro ${existing.movement_type} "${existing.description}" (R$ ${Number(existing.amount).toFixed(2)})`,
    request
  });

  return NextResponse.json({ deleted: true });
}
