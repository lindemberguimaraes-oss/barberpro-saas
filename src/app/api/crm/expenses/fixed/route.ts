import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { migrationHint, resolveOperatingBranch } from "@/lib/expenses-server";

const fixedSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  name: z.string().min(2, "Informe o nome da conta.").max(80),
  category: z.string().min(2).max(60).default("Contas fixas"),
  amount: z.number().min(0).max(1000000),
  due_day: z.number().int().min(1).max(31)
});

/** Cadastra uma despesa fixa (gerente ou dono). */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const parsed = fixedSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }
  const scope = resolveOperatingBranch(auth.profile, parsed.data.branch_id);
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fixed_expenses")
    .insert({
      branch_id: scope.branchId,
      name: parsed.data.name.trim(),
      category: parsed.data.category.trim(),
      amount: parsed.data.amount,
      due_day: parsed.data.due_day,
      created_by: auth.profile.id
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: migrationHint(error.message) }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "fixed_expenses",
    entityId: data.id,
    summary: `Cadastrou despesa fixa "${data.name}" (R$ ${Number(data.amount).toFixed(2)}, dia ${data.due_day})`,
    request
  });
  return NextResponse.json({ fixed: data }, { status: 201 });
}
