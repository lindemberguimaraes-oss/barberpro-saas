import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMaster, requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { weeklyScheduleSchema } from "@/lib/schedule-schema";

const patchCollaboratorSchema = z.object({
  full_name: z.string().min(2).optional(),
  role: z.enum(["ADMIN", "COLABORADOR", "RECEPCIONISTA"]).optional(),
  active: z.boolean().optional(),
  can_view_all_schedules: z.boolean().optional(),
  commission_pct: z.number().min(0).max(100).optional(),
  specialty: z.string().nullable().optional(),
  chair_number: z.number().int().positive().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
  branch_id: z.string().uuid().nullable().optional(),
  work_schedule: weeklyScheduleSchema.nullable().optional()
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const body = await request.json();
  const parsed = patchCollaboratorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const supabase = await createClient();
  const callerIsMaster = isMaster(auth.profile.role);

  const { data: target } = await supabase
    .from("users_profiles")
    .select("id, role, full_name")
    .eq("id", id)
    .single();

  if (!target) {
    return NextResponse.json({ error: "Colaborador não encontrado." }, { status: 404 });
  }

  if (target.role === "MASTER" && !callerIsMaster) {
    return NextResponse.json({ error: "Sem permissão para alterar a conta MASTER." }, { status: 403 });
  }
  if (!callerIsMaster && (target.role === "ADMIN" || parsed.data.role === "ADMIN")) {
    return NextResponse.json(
      { error: "Apenas o usuário MASTER pode gerenciar acessos de Gerente (ADMIN)." },
      { status: 403 }
    );
  }
  if (!callerIsMaster && parsed.data.branch_id !== undefined) {
    return NextResponse.json(
      { error: "Apenas o usuário MASTER pode transferir membros entre filiais." },
      { status: 403 }
    );
  }

  const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? getSupabaseAdmin() : supabase;
  const { data, error } = await db
    .from("users_profiles")
    .update(parsed.data.role === "RECEPCIONISTA" ? { ...parsed.data, can_view_all_schedules: true } : parsed.data)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "collaborators",
    entityId: id,
    summary: `Atualizou permissões/dados de "${data.full_name}"`,
    details: parsed.data,
    request
  });

  return NextResponse.json({ collaborator: data });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (id === auth.profile.id) {
    return NextResponse.json(
      { error: "Você não pode remover sua própria conta ativa." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const callerIsMaster = isMaster(auth.profile.role);

  const { data: target } = await supabase
    .from("users_profiles")
    .select("id, role, full_name")
    .eq("id", id)
    .single();

  if (!target) {
    return NextResponse.json({ error: "Colaborador não encontrado." }, { status: 404 });
  }
  if (target.role === "MASTER") {
    return NextResponse.json({ error: "Não é possível remover a conta MASTER." }, { status: 403 });
  }
  if (target.role === "ADMIN" && !callerIsMaster) {
    return NextResponse.json(
      { error: "Apenas o usuário MASTER pode remover um Gerente (ADMIN)." },
      { status: 403 }
    );
  }

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = getSupabaseAdmin();
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    const { error } = await supabase.rpc("admin_revoke_staff_user", { p_user_id: id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "collaborators",
    entityId: id,
    summary: `Removeu acesso de "${target.full_name}" (${target.role})`,
    request
  });

  return NextResponse.json({ deleted: true });
}
