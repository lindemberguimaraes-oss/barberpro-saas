import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireFrontDesk } from "@/lib/auth-guard";
import { canProfileAccessBranch } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { getSaoPauloNow } from "@/lib/time-slots";
import { migrationHint, PAYMENT_METHODS } from "@/lib/expenses-server";

const paySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Mês inválido."),
  amount: z.number().positive("Informe o valor pago.").max(1000000),
  payment_method: z.enum(PAYMENT_METHODS).default("PIX"),
  paid_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});

/**
 * Marca a conta fixa do mês como paga: lança a saída no caixa (cash_movements)
 * e registra o pagamento para o mês não aparecer de novo como pendente.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireFrontDesk();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const parsed = paySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: fixed, error: fxErr } = await supabase
    .from("fixed_expenses")
    .select("id, name, category, branch_id")
    .eq("id", id)
    .maybeSingle();
  if (fxErr) return NextResponse.json({ error: migrationHint(fxErr.message) }, { status: 400 });
  if (!fixed) return NextResponse.json({ error: "Despesa fixa não encontrada." }, { status: 404 });
  if (!canProfileAccessBranch(auth.profile, fixed.branch_id)) {
    return NextResponse.json({ error: "Sem permissão para outra filial." }, { status: 403 });
  }

  const refMonth = `${parsed.data.month}-01`;
  const today = getSaoPauloNow().date;
  const paidOn = parsed.data.paid_on || today;
  if (paidOn > today) {
    return NextResponse.json({ error: "A data do pagamento não pode ser no futuro." }, { status: 400 });
  }

  const { data: already } = await supabase
    .from("fixed_expense_payments")
    .select("id")
    .eq("fixed_expense_id", id)
    .eq("ref_month", refMonth)
    .maybeSingle();
  if (already) {
    return NextResponse.json({ error: "Esta conta já está paga neste mês." }, { status: 409 });
  }

  const monthLabel = `${parsed.data.month.slice(5, 7)}/${parsed.data.month.slice(0, 4)}`;
  const { data: movement, error: mvErr } = await supabase
    .from("cash_movements")
    .insert({
      branch_id: fixed.branch_id,
      movement_type: "DESPESA",
      category: fixed.category || "Contas fixas",
      description: `${fixed.name} — ref. ${monthLabel}`,
      amount: Math.round(parsed.data.amount * 100) / 100,
      payment_method: parsed.data.payment_method,
      occurred_at: paidOn,
      created_by: auth.profile.id
    })
    .select("id")
    .single();
  if (mvErr || !movement) {
    return NextResponse.json({ error: migrationHint(mvErr?.message) }, { status: 400 });
  }

  const { data: payment, error: payErr } = await supabase
    .from("fixed_expense_payments")
    .insert({
      fixed_expense_id: id,
      branch_id: fixed.branch_id,
      ref_month: refMonth,
      paid_amount: Math.round(parsed.data.amount * 100) / 100,
      paid_on: paidOn,
      cash_movement_id: movement.id,
      paid_by: auth.profile.id
    })
    .select("*")
    .single();

  if (payErr) {
    // Desfaz a saída do caixa para não ficar lançamento sem pagamento correspondente.
    await supabase.from("cash_movements").delete().eq("id", movement.id);
    const duplicate = payErr.code === "23505";
    return NextResponse.json(
      { error: duplicate ? "Esta conta já está paga neste mês." : migrationHint(payErr.message) },
      { status: duplicate ? 409 : 400 }
    );
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "fixed_expenses",
    entityId: id,
    summary: `Pagou "${fixed.name}" ref. ${monthLabel} — R$ ${parsed.data.amount.toFixed(2)}`,
    request
  });

  return NextResponse.json({ payment }, { status: 201 });
}
