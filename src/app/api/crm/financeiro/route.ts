import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrMaster, isMaster, requireAdmin, requireStaff } from "@/lib/auth-guard";
import { resolveScopedBranchId } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const movementSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  movement_type: z.enum(["ENTRADA", "DESPESA", "SANGRIA", "ESTORNO"]),
  category: z.string().min(2, "Informe a categoria."),
  description: z.string().min(2, "Informe uma descrição."),
  amount: z.number().positive("O valor deve ser maior que zero."),
  payment_method: z
    .enum(["PIX", "CARTAO", "CARTAO_CREDITO", "CARTAO_DEBITO", "DINHEIRO"])
    .default("DINHEIRO"),
  occurred_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
});

export async function GET(request: NextRequest) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from")?.trim() || "";
  const to = searchParams.get("to")?.trim() || "";
  const requestedBranchId = searchParams.get("branchId")?.trim() || "";

  const supabase = await createClient();
  const isManager = isAdminOrMaster(auth.profile.role);
  const callerIsMaster = isMaster(auth.profile.role);

  const effectiveBranchId = callerIsMaster
    ? requestedBranchId && requestedBranchId !== "ALL"
      ? requestedBranchId
      : null
    : auth.profile.branch_id || null;

  let appQuery = supabase
    .from("appointments")
    .select(
      "id, protocol_code, collaborator_id, branch_id, appointment_date, price_snapshot, discount_amount, commission_pct_snapshot, commission_amount, status, payment_method"
    )
    .eq("status", "CONCLUIDO");

  let salesQuery = supabase
    .from("product_sales")
    .select("id, total_price, quantity, payment_method, sold_by, branch_id, sold_at")
    .order("sold_at", { ascending: false });

  let movQuery = supabase
    .from("cash_movements")
    .select("*")
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false });

  if (!isManager) {
    appQuery = appQuery.eq("collaborator_id", auth.profile.id);
    salesQuery = salesQuery.eq("sold_by", auth.profile.id);
    movQuery = movQuery.eq("created_by", auth.profile.id);
  } else if (effectiveBranchId) {
    appQuery = appQuery.eq("branch_id", effectiveBranchId);
    salesQuery = salesQuery.eq("branch_id", effectiveBranchId);
    movQuery = movQuery.eq("branch_id", effectiveBranchId);
  }

  if (from) {
    appQuery = appQuery.gte("appointment_date", from);
    movQuery = movQuery.gte("occurred_at", from);
  }
  if (to) {
    appQuery = appQuery.lte("appointment_date", to);
    movQuery = movQuery.lte("occurred_at", to);
  }

  const [{ data: appointments }, { data: sales }, { data: movements }, { data: collaborators }, { data: branches }] =
    await Promise.all([
      appQuery,
      salesQuery,
      movQuery,
      supabase
        .from("users_profiles")
        .select("id, full_name, role, commission_pct, branch_id, active")
        .order("full_name", { ascending: true }),
      callerIsMaster
        ? supabase
            .from("branches")
            .select("*")
            .order("is_matrix", { ascending: false })
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] })
    ]);

  return NextResponse.json({
    appointments: appointments || [],
    sales: sales || [],
    movements: movements || [],
    collaborators: collaborators || [],
    branches: branches || []
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = movementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const scoped = resolveScopedBranchId(auth.profile, parsed.data.branch_id);
  if (!scoped.allowed) {
    return NextResponse.json(
      { error: "Não é permitido lançar movimentação financeira em outra filial." },
      { status: 403 }
    );
  }
  const targetBranchId = scoped.branchId;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cash_movements")
    .insert({
      branch_id: targetBranchId,
      movement_type: parsed.data.movement_type,
      category: parsed.data.category.trim(),
      description: parsed.data.description.trim(),
      amount: parsed.data.amount,
      payment_method: parsed.data.payment_method,
      occurred_at: parsed.data.occurred_at,
      created_by: auth.profile.id
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "cash_movements",
    entityId: data.id,
    summary: `Registrou ${data.movement_type} (${data.category}) de R$ ${Number(data.amount).toFixed(2)}: ${data.description}`,
    details: { movement_type: data.movement_type, amount: data.amount, branch_id: targetBranchId },
    request
  });

  return NextResponse.json({ movement: data }, { status: 201 });
}
