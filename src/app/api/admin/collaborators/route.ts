import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMaster, requireAdmin, requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { weeklyScheduleSchema } from "@/lib/schedule-schema";

const createCollaboratorSchema = z.object({
  full_name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6, "Senha deve ter no mínimo 6 caracteres."),
  role: z.enum(["ADMIN", "COLABORADOR", "RECEPCIONISTA"]).default("COLABORADOR"),
  can_view_all_schedules: z.boolean().default(false),
  commission_pct: z.number().min(0).max(100).default(50),
  specialty: z.string().optional(),
  chair_number: z.number().int().positive().default(1),
  avatar_url: z.string().nullable().optional(),
  branch_id: z.string().uuid().nullable().optional(),
  work_schedule: weeklyScheduleSchema.nullable().optional()
});

export async function GET() {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  let query = supabase
    .from("users_profiles")
    .select("*")
    .order("created_at", { ascending: true });

  if (!isMaster(auth.profile.role) && auth.profile.branch_id) {
    query = query.or(`branch_id.eq.${auth.profile.branch_id},branch_id.is.null`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ collaborators: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = createCollaboratorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const callerIsMaster = isMaster(auth.profile.role);
  if (parsed.data.role === "ADMIN" && !callerIsMaster) {
    return NextResponse.json(
      { error: "Apenas o acesso MASTER pode cadastrar Gerentes (ADMIN)." },
      { status: 403 }
    );
  }

  const targetBranchId = callerIsMaster
    ? parsed.data.branch_id || null
    : auth.profile.branch_id || parsed.data.branch_id || null;

  const supabase = await createClient();

  try {
    let profile;

    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = getSupabaseAdmin();
      const { data: createdUser, error: authErr } = await admin.auth.admin.createUser({
        email: parsed.data.email,
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: { full_name: parsed.data.full_name }
      });

      if (authErr || !createdUser.user) {
        return NextResponse.json(
          { error: authErr?.message || "Erro ao criar conta de login." },
          { status: 400 }
        );
      }

      const { data: inserted, error: profErr } = await admin
        .from("users_profiles")
        .insert({
          id: createdUser.user.id,
          full_name: parsed.data.full_name,
          email: parsed.data.email,
          role: parsed.data.role,
          active: true,
          can_view_all_schedules:
            parsed.data.can_view_all_schedules || parsed.data.role === "ADMIN" || parsed.data.role === "RECEPCIONISTA",
          commission_pct: parsed.data.commission_pct,
          specialty: parsed.data.specialty || "Corte & Barba",
          chair_number: parsed.data.chair_number,
          avatar_url: parsed.data.avatar_url || null,
          branch_id: targetBranchId,
          work_schedule: parsed.data.work_schedule ?? null
        })
        .select("*")
        .single();

      if (profErr) {
        await admin.auth.admin.deleteUser(createdUser.user.id);
        return NextResponse.json({ error: profErr.message }, { status: 400 });
      }
      profile = inserted;
    } else {
      const { data: rpcProfile, error: rpcErr } = await supabase.rpc("admin_create_staff_user", {
        p_full_name: parsed.data.full_name,
        p_email: parsed.data.email,
        p_password: parsed.data.password,
        p_role: parsed.data.role,
        p_can_view_all_schedules:
          parsed.data.can_view_all_schedules || parsed.data.role === "ADMIN" || parsed.data.role === "RECEPCIONISTA",
        p_commission_pct: parsed.data.commission_pct,
        p_specialty: parsed.data.specialty || "Corte & Barba",
        p_chair_number: parsed.data.chair_number,
        p_avatar_url: parsed.data.avatar_url || null,
        p_branch_id: targetBranchId
      });

      if (rpcErr || !rpcProfile) {
        return NextResponse.json(
          { error: rpcErr?.message || "Erro ao cadastrar usuário." },
          { status: 400 }
        );
      }

      if (parsed.data.work_schedule) {
        const { data: updatedProf } = await supabase
          .from("users_profiles")
          .update({ work_schedule: parsed.data.work_schedule })
          .eq("id", rpcProfile.id)
          .select("*")
          .single();
        profile = updatedProf || rpcProfile;
      } else {
        profile = rpcProfile;
      }
    }

    await logAuditEvent({
      supabase,
      actor: auth.profile,
      action: "CREATE",
      entity: "collaborators",
      entityId: profile.id,
      summary: `Cadastrou ${profile.role === "ADMIN" ? "Gerente (Admin)" : "colaborador"} "${profile.full_name}" (${profile.email})`,
      details: { role: profile.role, branch_id: profile.branch_id },
      request
    });

    return NextResponse.json({ collaborator: profile }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao criar colaborador.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
