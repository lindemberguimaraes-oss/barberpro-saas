import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMaster } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { weeklyScheduleSchema } from "@/lib/schedule-schema";
import { slugifyBranchName } from "@/lib/slug";
import { formatWeeklyScheduleSummary } from "@/lib/time-slots";

const patchBranchSchema = z.object({
  name: z.string().min(2).optional(),
  slug: z.string().min(2).optional(),
  address: z.string().min(2).optional(),
  phone: z.string().optional(),
  opening_hours: z.string().min(2).optional(),
  business_hours: weeklyScheduleSchema.optional(),
  cnpj: z.string().nullable().optional(),
  expense_checklist_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Horário inválido.").optional(),
  active: z.boolean().optional()
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMaster();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const body = await request.json();
  const parsed = patchBranchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const updatePayload = {
    ...parsed.data,
    ...(parsed.data.slug ? { slug: slugifyBranchName(parsed.data.slug) } : {}),
    ...(parsed.data.business_hours && !parsed.data.opening_hours
      ? { opening_hours: formatWeeklyScheduleSummary(parsed.data.business_hours) }
      : {})
  };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branches")
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "branches",
    entityId: id,
    summary: `Atualizou filial "${data.name}"`,
    details: updatePayload,
    request
  });

  return NextResponse.json({ branch: data });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMaster();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: branch } = await supabase
    .from("branches")
    .select("id, name, is_matrix")
    .eq("id", id)
    .single();

  if (!branch) {
    return NextResponse.json({ error: "Filial não encontrada." }, { status: 404 });
  }
  if (branch.is_matrix) {
    return NextResponse.json(
      { error: "A unidade Matriz principal não pode ser excluída." },
      { status: 400 }
    );
  }

  const { error } = await supabase.from("branches").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "branches",
    entityId: id,
    summary: `Excluiu a filial "${branch.name}"`,
    request
  });

  return NextResponse.json({ deleted: true });
}
