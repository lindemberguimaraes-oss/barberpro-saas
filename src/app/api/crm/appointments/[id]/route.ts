import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrMaster, isMaster, requireAdmin, requireStaff } from "@/lib/auth-guard";
import { canProfileAccessBranch } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { resolveEffectiveBranchSettings } from "@/lib/branch-settings";
import { sendCompletionReceiptEmail } from "@/lib/email";
import { logAuditEvent } from "@/lib/audit";
import { calculateCommissionAmount, calculateNetAppointmentTotal } from "@/lib/finance";
import { computeEndTime } from "@/lib/time-slots";
import type { PaymentMethod } from "@/types/database";

const updateAppointmentSchema = z.object({
  status: z
    .enum(["PENDENTE", "CONFIRMADO", "EM_ATENDIMENTO", "CONCLUIDO", "NO_SHOW", "CANCELADO"])
    .optional(),
  payment_method: z
    .enum(["PIX", "CARTAO", "CARTAO_CREDITO", "CARTAO_DEBITO", "DINHEIRO"])
    .nullable()
    .optional(),
  discount_amount: z.number().min(0).optional(),
  appointment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  start_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  collaborator_id: z.string().uuid().optional(),
  notes: z.string().nullable().optional()
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const body = await request.json();
  const parsed = updateAppointmentSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Payload inválido." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("appointments")
    .select(
      `*,
       customer:customers(id, name, email),
       collaborator:users_profiles!appointments_collaborator_id_fkey(id, full_name, commission_pct, branch_id),
       service:services(id, name, duration_minutes)`
    )
    .eq("id", id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: "Agendamento não encontrado." }, { status: 404 });
  }

  if (!canProfileAccessBranch(auth.profile, existing.branch_id)) {
    return NextResponse.json(
      { error: "Sem permissão para alterar agendamento de outra filial." },
      { status: 403 }
    );
  }

  if (
    !isAdminOrMaster(auth.profile.role) &&
    !auth.profile.can_view_all_schedules &&
    existing.collaborator_id !== auth.profile.id
  ) {
    return NextResponse.json({ error: "Sem permissão para alterar este agendamento." }, { status: 403 });
  }

  const finalPayment = (parsed.data.payment_method || existing.payment_method) as PaymentMethod | null;
  if (parsed.data.status === "CONCLUIDO" && !finalPayment) {
    return NextResponse.json(
      { error: "Informe a forma de pagamento para concluir o atendimento." },
      { status: 400 }
    );
  }

  const discountVal =
    parsed.data.discount_amount !== undefined
      ? parsed.data.discount_amount
      : Number(existing.discount_amount || 0);

  if (discountVal > Number(existing.price_snapshot)) {
    return NextResponse.json(
      { error: "O desconto não pode ser maior que o valor do serviço." },
      { status: 400 }
    );
  }

  const updateFields: Record<string, unknown> = {
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(parsed.data.payment_method !== undefined ? { payment_method: parsed.data.payment_method } : {}),
    ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
    ...(parsed.data.discount_amount !== undefined ? { discount_amount: discountVal } : {})
  };

  // Remarcação / troca de profissional
  if (parsed.data.appointment_date !== undefined) {
    updateFields.appointment_date = parsed.data.appointment_date;
  }
  if (parsed.data.start_time !== undefined) {
    const duration = Number(existing.service?.duration_minutes || 45);
    updateFields.start_time = parsed.data.start_time;
    updateFields.end_time = computeEndTime(parsed.data.start_time, duration);
  }
  let effectiveBarberName = existing.collaborator?.full_name || "Profissional";
  let effectiveCommissionPct = Number(existing.collaborator?.commission_pct ?? 50);

  if (parsed.data.collaborator_id && parsed.data.collaborator_id !== existing.collaborator_id) {
    const { data: targetBarber } = await supabase
      .from("users_profiles")
      .select("id, full_name, commission_pct, branch_id, active")
      .eq("id", parsed.data.collaborator_id)
      .eq("active", true)
      .single();
    if (!targetBarber) {
      return NextResponse.json({ error: "Profissional selecionado não está ativo." }, { status: 400 });
    }
    if (!isMaster(auth.profile.role) && auth.profile.branch_id && targetBarber.branch_id !== auth.profile.branch_id) {
      return NextResponse.json(
        { error: "Não é permitido remarcar para profissional de outra filial." },
        { status: 403 }
      );
    }
    updateFields.collaborator_id = targetBarber.id;
    updateFields.branch_id = targetBarber.branch_id ?? existing.branch_id;
    effectiveBarberName = targetBarber.full_name || effectiveBarberName;
    effectiveCommissionPct = Number(targetBarber.commission_pct ?? effectiveCommissionPct);
  }

  // Snapshot histórico de comissão e data de conclusão ao concluir atendimento
  const netPaid = calculateNetAppointmentTotal(Number(existing.price_snapshot), discountVal);
  if (parsed.data.status === "CONCLUIDO") {
    updateFields.completed_at = new Date().toISOString();
    updateFields.commission_pct_snapshot = effectiveCommissionPct;
    updateFields.commission_amount = calculateCommissionAmount(netPaid, effectiveCommissionPct);
  }

  const { data, error } = await supabase
    .from("appointments")
    .update(updateFields)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    const isConflict = error.code === "23505" || error.message.includes("HORARIO_INDISPONIVEL");
    return NextResponse.json(
      {
        error: isConflict
          ? "Horário indisponível para este profissional nesta data/hora."
          : error.message
      },
      { status: isConflict ? 409 : 400 }
    );
  }

  let receiptEmailResult: { sent: boolean; reason?: string } | null = null;
  if (
    parsed.data.status === "CONCLUIDO" &&
    finalPayment &&
    existing.customer?.email &&
    !existing.receipt_email_sent
  ) {
    const effectiveSettings = await resolveEffectiveBranchSettings(supabase, data.branch_id);
    if (effectiveSettings) {
      receiptEmailResult = await sendCompletionReceiptEmail({
        appointmentId: existing.id,
        protocolCode: existing.protocol_code,
        customerName: existing.customer.name,
        customerEmail: existing.customer.email,
        barberName: effectiveBarberName,
        serviceName: existing.service?.name || "Serviço",
        appointmentDate: data.appointment_date,
        startTime: data.start_time,
        price: netPaid,
        paymentMethod: finalPayment,
        settings: effectiveSettings
      });
    }
  }

  const isReschedule =
    Boolean(parsed.data.appointment_date || parsed.data.start_time || parsed.data.collaborator_id);

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "appointments",
    entityId: id,
    summary: isReschedule
      ? `Remarcou agendamento ${existing.protocol_code} (${existing.customer?.name || "Cliente"}) para ${data.appointment_date} às ${String(data.start_time).slice(0, 5)}`
      : `Atualizou agendamento ${existing.protocol_code} (${existing.customer?.name || "Cliente"}) → status ${parsed.data.status || existing.status}${finalPayment ? ` (${finalPayment}, líq. R$ ${netPaid.toFixed(2)})` : ""}`,
    details: {
      previous_status: existing.status,
      new_status: data.status,
      payment_method: finalPayment,
      discount_amount: discountVal,
      commission_amount: data.commission_amount
    },
    request
  });

  return NextResponse.json({ appointment: data, receiptEmailResult });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("appointments")
    .select("id, branch_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Agendamento não encontrado." }, { status: 404 });
  }
  if (!canProfileAccessBranch(auth.profile, existing.branch_id)) {
    return NextResponse.json(
      { error: "Sem permissão para excluir agendamento de outra filial." },
      { status: 403 }
    );
  }

  const { error } = await supabase.from("appointments").delete().eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "DELETE",
    entity: "appointments",
    entityId: id,
    summary: `Excluiu o agendamento #${id.slice(0, 8)}`,
    request
  });

  return NextResponse.json({ deleted: true });
}
