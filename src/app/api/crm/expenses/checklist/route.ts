import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMaster, requireFrontDesk } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { addDaysToDate, generateWorkingSlotsForDate, getSaoPauloNow } from "@/lib/time-slots";
import { pendingChecklistDate } from "@/lib/expenses";
import { migrationHint, PAYMENT_METHODS } from "@/lib/expenses-server";
import type { WeeklySchedule } from "@/types/database";

export const dynamic = "force-dynamic";

type Supa = Awaited<ReturnType<typeof createClient>>;

async function computePending(supabase: Supa, branchId: string) {
  const now = getSaoPauloNow();
  const [{ data: branch, error: brErr }, { data: checks, error: ckErr }] = await Promise.all([
    supabase.from("branches").select("id, name, business_hours, expense_checklist_time").eq("id", branchId).maybeSingle(),
    supabase
      .from("daily_expense_checks")
      .select("check_date")
      .eq("branch_id", branchId)
      .gte("check_date", addDaysToDate(now.date, -7))
  ]);
  if (brErr || ckErr) return { error: migrationHint((brErr || ckErr)?.message) };
  if (!branch) return { error: "Filial não encontrada." };

  const { data: first } = await supabase
    .from("daily_expense_checks")
    .select("check_date")
    .eq("branch_id", branchId)
    .order("check_date", { ascending: true })
    .limit(1)
    .maybeSingle();

  const hours = (branch.business_hours as WeeklySchedule | null) || null;
  const hasHours = hours && Object.keys(hours).length > 0;
  const date = pendingChecklistDate({
    today: now.date,
    nowTime: now.time,
    checkTime: String(branch.expense_checklist_time || "19:00"),
    answeredDates: new Set((checks || []).map((c) => String(c.check_date))),
    firstAnsweredDate: first?.check_date ? String(first.check_date) : null,
    isOpenOn: (d) => !hasHours || generateWorkingSlotsForDate(d, null, hours).slots.length > 0
  });

  return { date, today: now.date, branchName: branch.name as string };
}

/** O checklist do dia está pendente para a filial do usuário? */
export async function GET() {
  const auth = await requireFrontDesk();
  if (!auth.ok) return auth.response;

  // O dono acompanha pela tela Despesas; o aviso bloqueante é para quem opera a filial.
  if (isMaster(auth.profile.role) || !auth.profile.branch_id) {
    return NextResponse.json({ pending: null });
  }

  const supabase = await createClient();
  const result = await computePending(supabase, auth.profile.branch_id);
  if ("error" in result) return NextResponse.json({ pending: null, error: result.error });

  return NextResponse.json({
    pending: result.date
      ? { date: result.date, isToday: result.date === result.today, branchName: result.branchName }
      : null
  });
}

const answerSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    had_expense: z.boolean(),
    note: z.string().max(300).optional(),
    items: z
      .array(
        z.object({
          category: z.string().min(2).max(60),
          description: z.string().min(2, "Descreva cada despesa.").max(160),
          amount: z.number().positive("Valor deve ser maior que zero.").max(100000),
          payment_method: z.enum(PAYMENT_METHODS).default("DINHEIRO")
        })
      )
      .max(20)
      .default([])
  })
  .refine((v) => !v.had_expense || v.items.length > 0, {
    message: "Lance ao menos uma despesa ou responda que não houve despesa."
  });

/** Responde o checklist: "não teve despesa" ou lança as despesas do dia. */
export async function POST(request: NextRequest) {
  const auth = await requireFrontDesk();
  if (!auth.ok) return auth.response;
  if (!auth.profile.branch_id) {
    return NextResponse.json({ error: "Seu usuário não está vinculado a uma filial." }, { status: 403 });
  }

  const parsed = answerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }

  const branchId = auth.profile.branch_id;
  const today = getSaoPauloNow().date;
  if (parsed.data.date > today || parsed.data.date < addDaysToDate(today, -7)) {
    return NextResponse.json({ error: "Data fora do período do checklist." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: existing, error: exErr } = await supabase
    .from("daily_expense_checks")
    .select("id")
    .eq("branch_id", branchId)
    .eq("check_date", parsed.data.date)
    .maybeSingle();
  if (exErr) return NextResponse.json({ error: migrationHint(exErr.message) }, { status: 400 });
  if (existing) {
    // Outra pessoa da filial já respondeu: só libera a tela.
    return NextResponse.json({ answered: true, alreadyAnswered: true });
  }

  let total = 0;
  if (parsed.data.had_expense) {
    const rows = parsed.data.items.map((it) => ({
      branch_id: branchId,
      movement_type: "DESPESA",
      category: it.category.trim(),
      description: it.description.trim(),
      amount: Math.round(it.amount * 100) / 100,
      payment_method: it.payment_method,
      occurred_at: parsed.data.date,
      created_by: auth.profile.id
    }));
    const { data: inserted, error: mvErr } = await supabase.from("cash_movements").insert(rows).select("amount");
    if (mvErr) return NextResponse.json({ error: migrationHint(mvErr.message) }, { status: 400 });
    total = (inserted || []).reduce((acc, r) => acc + Number(r.amount), 0);
  }

  const { error: ckErr } = await supabase.from("daily_expense_checks").insert({
    branch_id: branchId,
    check_date: parsed.data.date,
    had_expense: parsed.data.had_expense,
    expenses_total: Math.round(total * 100) / 100,
    note: parsed.data.note?.trim() || null,
    answered_by: auth.profile.id
  });
  if (ckErr && ckErr.code !== "23505") {
    return NextResponse.json({ error: migrationHint(ckErr.message) }, { status: 400 });
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "daily_expense_checks",
    entityId: parsed.data.date,
    summary: parsed.data.had_expense
      ? `Checklist ${parsed.data.date}: lançou ${parsed.data.items.length} despesa(s), total R$ ${total.toFixed(2)}`
      : `Checklist ${parsed.data.date}: sem despesas no dia`,
    request
  });

  return NextResponse.json({ answered: true, total }, { status: 201 });
}
