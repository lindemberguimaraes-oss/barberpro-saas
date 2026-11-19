import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMaster, requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const patchServiceSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  name: z.string().min(2).optional(),
  description: z.string().nullable().optional(),
  price: z.number().nonnegative().optional(),
  duration_minutes: z.number().int().positive().optional(),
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
  const parsed = patchServiceSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const supabase = await createClient();
  const callerIsMaster = isMaster(auth.profile.role);

  const { data: existing } = await supabase
    .from("services")
    .select("id, branch_id")
    .eq("id", id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: "Serviço não encontrado." }, { status: 404 });
  }

  if (!callerIsMaster && auth.profile.branch_id && existing.branch_id !== auth.profile.branch_id) {
    return NextResponse.json(
      { error: "Gerentes só podem editar serviços exclusivos da sua filial." },
      { status: 403 }
    );
  }

  const updatePayload = {
    ...parsed.data,
    ...(!callerIsMaster && auth.profile.branch_id ? { branch_id: auth.profile.branch_id } : {})
  };

  const { data, error } = await supabase
    .from("services")
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "services",
    entityId: id,
    summary: `Atualizou serviço "${data.name}"`,
    details: updatePayload,
    request
  });

  return NextResponse.json({ service: data });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const supabase = await createClient();
  const callerIsMaster = isMaster(auth.profile.role);

  if (!callerIsMaster && auth.profile.branch_id) {
    const { data: existing } = await supabase
      .from("services")
      .select("branch_id")
      .eq("id", id)
      .single();
    if (existing && existing.branch_id !== auth.profile.branch_id) {
      return NextResponse.json(
        { error: "Gerentes só podem excluir serviços da sua própria filial." },
        { status: 403 }
      );
    }
  }

  const { error } = await supabase.from("services").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "services",
    entityId: id,
    summary: `Removeu o serviço #${id.slice(0, 8)}`,
    request
  });

  return NextResponse.json({ deleted: true });
}
