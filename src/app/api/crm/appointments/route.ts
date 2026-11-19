import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrMaster, isMaster, requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { createAppointmentWithSideEffects } from "@/lib/appointments-service";
import { logAuditEvent } from "@/lib/audit";

const manualBookingSchema = z.object({
  customerId: z.string().uuid().optional(),
  customerName: z.string().min(2, "Nome do cliente obrigatório."),
  customerEmail: z.string().email("E-mail inválido.").optional().or(z.literal("")),
  customerPhone: z.string().min(8, "WhatsApp obrigatório."),
  collaboratorId: z.string().uuid("Profissional inválido."),
  serviceId: z.string().uuid("Serviço inválido."),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  notes: z.string().optional(),
  sendEmail: z.boolean().default(true)
});

export async function GET(request: NextRequest) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date");
  const barberId = searchParams.get("barberId");
  const risk = searchParams.get("risk");
  const status = searchParams.get("status");

  const supabase = await createClient();
  let query = supabase
    .from("appointments")
    .select(
      `*,
       customer:customers(id, name, email, phone, total_cuts, total_no_shows),
       collaborator:users_profiles!appointments_collaborator_id_fkey(id, full_name, avatar_url, chair_number, commission_pct),
       service:services(id, name, duration_minutes),
       campaign:campaigns(code)`
    )
    .order("appointment_date", { ascending: false })
    .order("start_time", { ascending: true });

  if (!isAdminOrMaster(auth.profile.role) && !auth.profile.can_view_all_schedules) {
    query = query.eq("collaborator_id", auth.profile.id);
  } else {
    if (auth.profile.role === "ADMIN" && auth.profile.branch_id) {
      query = query.eq("branch_id", auth.profile.branch_id);
    }
    if (barberId && barberId !== "ALL") {
      query = query.eq("collaborator_id", barberId);
    }
  }

  if (date) query = query.eq("appointment_date", date);
  if (risk && risk !== "ALL") query = query.eq("ai_risk_level", risk);
  if (status && status !== "ALL") query = query.eq("status", status);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ appointments: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = manualBookingSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    if (!isMaster(auth.profile.role)) {
      const { data: targetBarber } = await supabase
        .from("users_profiles")
        .select("id, branch_id")
        .eq("id", parsed.data.collaboratorId)
        .maybeSingle();

      if (
        auth.profile.branch_id &&
        targetBarber?.branch_id &&
        targetBarber.branch_id !== auth.profile.branch_id
      ) {
        return NextResponse.json(
          { error: "Não é permitido agendar para profissional de outra filial." },
          { status: 403 }
        );
      }

      if (
        !isAdminOrMaster(auth.profile.role) &&
        !auth.profile.can_view_all_schedules &&
        parsed.data.collaboratorId !== auth.profile.id
      ) {
        return NextResponse.json(
          { error: "Sem permissão para criar agendamento na agenda de outro profissional." },
          { status: 403 }
        );
      }
    }

    const result = await createAppointmentWithSideEffects({
      ...parsed.data,
      customerEmail: parsed.data.customerEmail || undefined,
      origin: "MANUAL_CRM",
      hasReminderOptIn: true,
      createdBy: auth.profile.id
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    await logAuditEvent({
      supabase,
      actor: auth.profile,
      action: "CREATE",
      entity: "appointments",
      entityId: result.data.appointment?.id ?? null,
      summary: `Criou agendamento manual para ${parsed.data.customerName} em ${parsed.data.appointmentDate} às ${parsed.data.startTime}`,
      details: {
        protocol_code: result.data.appointment?.protocol_code,
        appointment_date: parsed.data.appointmentDate,
        start_time: parsed.data.startTime,
      },
      request,
    });

    return NextResponse.json(result.data, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao criar agendamento.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
