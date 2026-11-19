import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrMaster, isMaster, requireFrontDesk } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { addDaysToDate, getSaoPauloNow } from "@/lib/time-slots";
import { dueDateFor, fixedExpenseStatus, lastDayOfMonth, refMonthOf } from "@/lib/expenses";
import { summarizeFinancePeriod } from "@/lib/finance";
import { migrationHint, PAYMENT_METHODS, resolveOperatingBranch } from "@/lib/expenses-server";

export const dynamic = "force-dynamic";

/**
 * Visão do mês na tela Despesas — mesma lógica da tela Caixa (regime de caixa):
 * cada entrada/saída conta no mês em que o dinheiro entrou ou saiu.
 *   Resultado do mês = serviços líquidos + produtos + outras entradas
 *                      − comissões − contas fixas pagas − despesas variáveis − sangrias − estornos
 *   Saldo previsto  = resultado do mês − contas fixas do mês ainda em aberto
 * Um pagamento de conta fixa vira uma saída no caixa e aparece SÓ como "conta fixa"
 * (nunca também como variável).
 */
export async function GET(request: NextRequest) {
  const auth = await requireFrontDesk();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const params = request.nextUrl.searchParams;

  // select("*") funciona antes e depois da migração (coluna expense_checklist_time).
  const { data: branches } = await supabase
    .from("branches")
    .select("*")
    .eq("active", true)
    .order("is_matrix", { ascending: false })
    .order("created_at", { ascending: true });

  const requested = params.get("branchId") || (isMaster(auth.profile.role) ? branches?.[0]?.id : null);
  const scope = resolveOperatingBranch(auth.profile, requested);
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });
  const branchId = scope.branchId;

  const today = getSaoPauloNow().date;
  const month = /^\d{4}-\d{2}$/.test(params.get("month") || "") ? `${params.get("month")}-01` : refMonthOf(today);
  const monthEnd = `${month.slice(0, 8)}${String(lastDayOfMonth(month)).padStart(2, "0")}`;
  const nextMonthStart = addDaysToDate(monthEnd, 1);
  // Vendas do PDV têm data/hora: limites do mês no fuso de São Paulo.
  const salesFrom = `${month}T00:00:00-03:00`;
  const salesTo = `${nextMonthStart}T00:00:00-03:00`;

  type SummaryInput = Parameters<typeof summarizeFinancePeriod>[0];

  const [appsRes, salesRes, movRes, collabRes, fixedRes, paymentsRes, paidInMonthRes, checksRes] = await Promise.all([
    supabase
      .from("appointments")
      .select("collaborator_id, status, price_snapshot, discount_amount, commission_pct_snapshot, commission_amount, payment_method")
      .eq("branch_id", branchId)
      .eq("status", "CONCLUIDO")
      .gte("appointment_date", month)
      .lte("appointment_date", monthEnd),
    supabase
      .from("product_sales")
      .select("total_price, payment_method")
      .eq("branch_id", branchId)
      .gte("sold_at", salesFrom)
      .lt("sold_at", salesTo),
    supabase
      .from("cash_movements")
      .select("id, movement_type, category, description, amount, payment_method, occurred_at, created_at")
      .eq("branch_id", branchId)
      .gte("occurred_at", month)
      .lte("occurred_at", monthEnd)
      .order("occurred_at", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("users_profiles").select("id, full_name, commission_pct"),
    supabase.from("fixed_expenses").select("*").eq("branch_id", branchId).order("due_day", { ascending: true }),
    // Pagamentos das contas DESTE mês de referência (status Paga / Em aberto)
    supabase.from("fixed_expense_payments").select("*").eq("branch_id", branchId).eq("ref_month", month),
    // Pagamentos FEITOS neste mês (qualquer referência): identificam as saídas de contas fixas no caixa
    supabase
      .from("fixed_expense_payments")
      .select("cash_movement_id")
      .eq("branch_id", branchId)
      .gte("paid_on", month)
      .lte("paid_on", monthEnd),
    supabase
      .from("daily_expense_checks")
      .select("check_date, had_expense, expenses_total, note, answered_at, answered_by")
      .eq("branch_id", branchId)
      .order("check_date", { ascending: false })
      .limit(14)
  ]);

  const coreError = appsRes.error || salesRes.error || movRes.error;
  if (coreError) return NextResponse.json({ error: migrationHint(coreError.message) }, { status: 500 });

  // Tabelas novas ausentes = migração ainda não aplicada: a tela funciona em modo "ativar".
  const setupRequired = Boolean(fixedRes.error || paymentsRes.error || paidInMonthRes.error || checksRes.error);

  const movements = movRes.data || [];
  const fixedMovementIds = new Set(
    (setupRequired ? [] : paidInMonthRes.data || [])
      .map((p) => p.cash_movement_id as string | null)
      .filter((id): id is string => Boolean(id))
  );

  const summary = summarizeFinancePeriod({
    appointments: (appsRes.data || []) as SummaryInput["appointments"],
    sales: (salesRes.data || []) as SummaryInput["sales"],
    movements: movements as SummaryInput["movements"],
    collaborators: (collabRes.data || []) as SummaryInput["collaborators"]
  });

  const expenseMovs = movements.filter((m) => m.movement_type === "DESPESA");
  const fixedPaidInMonth = expenseMovs.filter((m) => fixedMovementIds.has(m.id));
  const variable = expenseMovs.filter((m) => !fixedMovementIds.has(m.id));
  const round = (v: number) => Math.round(v * 100) / 100;
  const sum = (rows: { amount: number }[]) => round(rows.reduce((a, r) => a + Number(r.amount), 0));

  const payments = setupRequired ? [] : paymentsRes.data || [];
  const fixed = (setupRequired ? [] : fixedRes.data || []).map((fx) => {
    const payment = payments.find((p) => p.fixed_expense_id === fx.id) || null;
    const dueDate = dueDateFor(month, fx.due_day);
    return {
      ...fx,
      due_date: dueDate,
      payment,
      status: fx.active ? fixedExpenseStatus({ paid: Boolean(payment), today, dueDate }) : "INATIVA"
    };
  });
  const toPay = round(fixed.filter((f) => f.active && !f.payment).reduce((a, f) => a + Number(f.amount), 0));

  const branch = (branches || []).find((b) => b.id === branchId) as { expense_checklist_time?: string } | undefined;

  return NextResponse.json({
    branchId,
    branches: isMaster(auth.profile.role) ? (branches || []).map((b) => ({ id: b.id, name: b.name })) : [],
    today,
    month,
    monthEnd,
    setupRequired,
    checklistTime: String(branch?.expense_checklist_time || "19:00").slice(0, 5),
    canManageFixed: isAdminOrMaster(auth.profile.role),
    // Resultado do mês (com comissões) só para gerente/dono; recepção vê só despesas.
    ledger: !isAdminOrMaster(auth.profile.role) ? null : {
      servicesNet: summary.serviceNetRevenue,
      products: summary.productRevenue,
      otherInflows: summary.manualInflows,
      inflowsTotal: round(summary.serviceNetRevenue + summary.productRevenue + summary.manualInflows),
      commissions: summary.commissionsTotal,
      fixedPaid: sum(fixedPaidInMonth),
      variableExpenses: sum(variable),
      withdrawals: summary.withdrawalsTotal,
      refunds: summary.refundsTotal,
      outflowsTotal: round(
        summary.commissionsTotal + summary.expensesTotal + summary.withdrawalsTotal + summary.refundsTotal
      ),
      monthResult: summary.netCashBalance,
      fixedToPay: toPay,
      projectedResult: round(summary.netCashBalance - toPay)
    },
    fixed,
    variable,
    checks: setupRequired ? [] : checksRes.data || []
  });
}

const quickSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  occurred_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z
    .array(
      z.object({
        category: z.string().min(2).max(60),
        description: z.string().min(2, "Descreva a despesa.").max(160),
        amount: z.number().positive("Valor deve ser maior que zero.").max(100000),
        payment_method: z.enum(PAYMENT_METHODS).default("DINHEIRO")
      })
    )
    .min(1)
    .max(20)
});

/** Lançamento rápido de despesas variáveis (vários itens de uma vez). */
export async function POST(request: NextRequest) {
  const auth = await requireFrontDesk();
  if (!auth.ok) return auth.response;

  const parsed = quickSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }
  const scope = resolveOperatingBranch(auth.profile, parsed.data.branch_id);
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const today = getSaoPauloNow().date;
  if (parsed.data.occurred_at > today) {
    return NextResponse.json({ error: "Não é possível lançar despesa em data futura." }, { status: 400 });
  }

  const supabase = await createClient();
  const rows = parsed.data.items.map((it) => ({
    branch_id: scope.branchId,
    movement_type: "DESPESA",
    category: it.category.trim(),
    description: it.description.trim(),
    amount: Math.round(it.amount * 100) / 100,
    payment_method: it.payment_method,
    occurred_at: parsed.data.occurred_at,
    created_by: auth.profile.id
  }));

  const { data, error } = await supabase.from("cash_movements").insert(rows).select("id, amount");
  if (error) return NextResponse.json({ error: migrationHint(error.message) }, { status: 400 });

  const total = (data || []).reduce((acc, r) => acc + Number(r.amount), 0);
  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "cash_movements",
    entityId: data?.[0]?.id || "",
    summary: `Lançou ${rows.length} despesa(s) variável(is) — total R$ ${total.toFixed(2)}`,
    details: { occurred_at: parsed.data.occurred_at, items: rows.map((r) => `${r.description}: ${r.amount}`) },
    request
  });

  return NextResponse.json({ created: data?.length || 0, total }, { status: 201 });
}
