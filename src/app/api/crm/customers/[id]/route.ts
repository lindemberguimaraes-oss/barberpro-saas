import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { canonicalBrazilPhone, normalizeEmail } from "@/lib/phone";

const updateCustomerSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().nullable().optional().or(z.literal("")),
  phone: z.string().min(8).optional(),
  notes_preferences: z.string().nullable().optional()
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const body = await request.json();
  const parsed = updateCustomerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const payload = {
    ...parsed.data,
    email: parsed.data.email === "" ? null : parsed.data.email ? normalizeEmail(parsed.data.email) : parsed.data.email,
    ...(parsed.data.phone !== undefined ? { phone: canonicalBrazilPhone(parsed.data.phone) } : {})
  };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "customers",
    entityId: id,
    summary: `Atualizou cadastro do cliente "${data.name}"`,
    request,
  });

  return NextResponse.json({ customer: data });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const supabase = await createClient();
  const { error } = await supabase.from("customers").delete().eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "customers",
    entityId: id,
    summary: `Excluiu o cliente #${id.slice(0, 8)}`,
    request,
  });

  return NextResponse.json({ deleted: true });
}
