import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const patchProductSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  price: z.number().nonnegative().optional(),
  stock_qty: z.number().int().nonnegative().optional(),
  min_stock_alert: z.number().int().nonnegative().optional(),
  image_url: z.string().nullable().optional(),
  active: z.boolean().optional()
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const body = await request.json();
  const parsed = patchProductSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.from("products").update(parsed.data).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "products",
    entityId: id,
    summary: `Atualizou produto "${data.name}"`,
    details: parsed.data,
    request,
  });

  return NextResponse.json({ product: data });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const supabase = await createClient();
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "products",
    entityId: id,
    summary: `Excluiu o produto #${id.slice(0, 8)}`,
    request,
  });

  return NextResponse.json({ deleted: true });
}
