import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrMaster, isMaster, requireStaff } from "@/lib/auth-guard";
import { resolveScopedBranchId } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const saleSchema = z.object({
  productId: z.string().uuid("Produto inválido."),
  customerId: z.string().uuid().nullable().optional(),
  branchId: z.string().uuid().nullable().optional(),
  quantity: z.number().int().positive("Quantidade deve ser maior que zero."),
  paymentMethod: z
    .enum(["PIX", "CARTAO", "CARTAO_CREDITO", "CARTAO_DEBITO", "DINHEIRO"])
    .default("PIX")
});

export async function GET() {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  let query = supabase
    .from("product_sales")
    .select(
      `*,
       product:products(id, name, category),
       customer:customers(id, name),
       seller:users_profiles!product_sales_sold_by_fkey(id, full_name)`
    )
    .order("sold_at", { ascending: false })
    .limit(100);

  if (!isAdminOrMaster(auth.profile.role)) {
    query = query.eq("sold_by", auth.profile.id);
  } else if (!isMaster(auth.profile.role) && auth.profile.branch_id) {
    query = query.eq("branch_id", auth.profile.branch_id);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ sales: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }
  const parsed = saleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const scoped = resolveScopedBranchId(auth.profile, parsed.data.branchId);
  if (!scoped.allowed) {
    return NextResponse.json(
      { error: "Não é permitido lançar venda em outra filial." },
      { status: 403 }
    );
  }

  const targetBranchId = scoped.branchId;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("register_product_sale_v2", {
    p_product_id: parsed.data.productId,
    p_customer_id: parsed.data.customerId || null,
    p_quantity: parsed.data.quantity,
    p_payment_method: parsed.data.paymentMethod,
    p_branch_id: targetBranchId
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "SALE",
    entity: "product_sales",
    entityId: data?.id ?? null,
    summary: `Registrou venda no PDV (${parsed.data.quantity}x produto via ${parsed.data.paymentMethod})`,
    details: {
      product_id: parsed.data.productId,
      quantity: parsed.data.quantity,
      payment_method: parsed.data.paymentMethod,
      total_price: data?.total_price,
      branch_id: data?.branch_id ?? targetBranchId
    },
    request
  });

  return NextResponse.json({ sale: data }, { status: 201 });
}
