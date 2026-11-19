import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrMaster, isMaster, requireFrontDesk } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { getSaoPauloNow } from "@/lib/time-slots";
import { dueDateFor, fixedExpenseStatus, refMonthOf } from "@/lib/expenses";
import { migrationHint, PAYMENT_METHODS, resolveOperatingBranch } from "@/lib/expenses-server";

export const dynamic = "force-dynamic";

/** Visão geral da tela Despesas: contas fixas do mês, variáveis lançadas e histórico do checklist. */
export async function GET(request: NextRequest) {
  const auth = await requireFrontDesk();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const params = request.nextUrl.searchParams;

  const { data: branches } = await supabase
    .from("branches")
    .select("id, name, expense_checklist_time")
    .eq("active", true)
    .order("is_matrix", { ascending: false })
    .order("created_at", { ascending: true });

  const requested = params.get("branchId") || (isMaster(auth.profile.role) ? branches?.[0]?.id : null);
  const scope = resolveOperatingBranch(auth.profile, requested);
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });
  const branchId = scope.branchId;

  const today = getSaoPauloNow().date;
  const month = /^\d{4}-\d{2}$/.test(params.get("month") || "") ? `${params.get("month")}-01` : refMonthOf(today);
  const monthEnd = `${month.slice(0, 8)}31`;

  const [fixedRes, paymentsRes, variableRes, checksRes] = await Promise.all([
    supabase.from("fixed_expenses").select("*").eq("branch_id", branchId).order("due_day", { ascending: true }),
    supabase.from("fixed_expense_payments").select("*").eq("branch_id", branchId).eq("ref_month", month),
    supabase
      .from("cash_movements")
      .select("id, category, description, amount, payment_method, occurred_at, created_at")
      .eq("branch_id", branchId)
      .eq("movement_type", "DESPESA")
      .gte("occurred_at", month)
      .lte("occurred_at", monthEnd)
      .order("occurred_at", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("daily_expense_checks")
      .select("check_date, had_expense, expenses_total, note, answered_at, answered_by")
      .eq("branch_id", branchId)
      .order("check_date", { ascending: false })
      .limit(14)
  ]);

  const firstError = fixedRes.error || paymentsRes.error || variableRes.error || checksRes.error;
  if (firstError) {
    return NextResponse.json({ error: migrationHint(firstError.message) }, { status: 500 });
  }

  const payments = paymentsRes.data || [];
  const fixed = (fixedRes.data || []).map((fx) => {
    const payment = payments.find((p) => p.fixed_expense_id === fx.id) || null;
    const dueDate = dueDateFor(month, fx.due_day);
    return {
      ...fx,
      due_date: dueDate,
      payment,
      status: fx.active ? fixedExpenseStatus({ paid: Boolean(payment), today, dueDate }) : "INATIVA"
    };
  });

  const branch = (branches || []).find((b) => b.id === branchId);

  return NextResponse.json({
    branchId,
    branches: isMaster(auth.profile.role) ? branches || [] : [],
    today,
    month,
    checklistTime: String(branch?.expense_checklist_time || "19:00").slice(0, 5),
    canManageFixed: isAdminOrMaster(auth.profile.role),
    fixed,
    variable: variableRes.data || [],
    checks: checksRes.data || []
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
