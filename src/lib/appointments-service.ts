import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { predictNoShowRisk } from "@/lib/ai-noshow";
import { resolveEffectiveBranchSettings } from "@/lib/branch-settings";
import { sendBookingConfirmationEmail } from "@/lib/email";
import { canonicalBrazilPhone, normalizeEmail } from "@/lib/phone";
import {
  generateProtocolCode,
  isProtocolCollision,
  isSlotConflict,
  MAX_PROTOCOL_ATTEMPTS
} from "@/lib/protocol";
import {
  computeEndTime,
  generateWorkingSlotsForDate,
  isDateBeyondBookingWindow,
  isSlotInPast,
  MAX_BOOKING_DAYS_AHEAD
} from "@/lib/time-slots";
import type { AppointmentOrigin, WeeklySchedule } from "@/types/database";

export interface CreateBookingPayload {
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  collaboratorId: string;
  serviceId: string;
  appointmentDate: string;
  startTime: string;
  origin: AppointmentOrigin;
  hasReminderOptIn: boolean;
  sendEmail: boolean;
  notes?: string;
  createdBy?: string | null;
}

export async function createAppointmentWithSideEffects(rawPayload: CreateBookingPayload) {
  // Telefone e e-mail num formato único: o mesmo cliente é reconhecido mesmo que digite diferente.
  const payload: CreateBookingPayload = {
    ...rawPayload,
    customerName: rawPayload.customerName.trim().replace(/\s+/g, " "),
    customerPhone: canonicalBrazilPhone(rawPayload.customerPhone),
    customerEmail: normalizeEmail(rawPayload.customerEmail) || undefined
  };

  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? getSupabaseAdmin()
    : await createClient();

  // 1. Validar serviço, colaborador ativos e janela D+0..D+5 de horário futuro
  const normalizedStart = payload.startTime.slice(0, 5);
  if (payload.origin === "ONLINE" && isSlotInPast(payload.appointmentDate, normalizedStart)) {
    return {
      error: "Este horário já passou. Escolha um horário futuro disponível.",
      status: 400 as const
    };
  }
  if (payload.origin === "ONLINE" && isDateBeyondBookingWindow(payload.appointmentDate)) {
    return {
      error: `Agendamentos online estão liberados para hoje até os próximos ${MAX_BOOKING_DAYS_AHEAD} dias.`,
      status: 400 as const
    };
  }

  const [{ data: service }, { data: barber }] = await Promise.all([
    admin.from("services").select("*").eq("id", payload.serviceId).eq("active", true).single(),
    admin
      .from("barber_profiles_public")
      .select("id, full_name, branch_id, work_schedule")
      .eq("id", payload.collaboratorId)
      .eq("active", true)
      .single()
  ]);

  if (!service) {
    return { error: "Serviço não encontrado ou inativo.", status: 404 as const };
  }
  if (!barber) {
    return { error: "Profissional não encontrado ou inativo.", status: 404 as const };
  }

  let branchHours: WeeklySchedule | null = null;
  if (barber.branch_id) {
    const { data: branchData } = await admin
      .from("branches")
      .select("business_hours")
      .eq("id", barber.branch_id)
      .maybeSingle();
    branchHours = (branchData?.business_hours as WeeklySchedule) || null;
  }

  const effectiveSettings = await resolveEffectiveBranchSettings(admin, barber.branch_id);

  if (payload.origin === "ONLINE") {
    const working = generateWorkingSlotsForDate(
      payload.appointmentDate,
      (barber.work_schedule as WeeklySchedule) || null,
      branchHours
    );
    if (!working.slots.includes(normalizedStart)) {
      return {
        error:
          working.closedReason ||
          "Este profissional ou unidade não atende neste dia/horário.",
        status: 400 as const
      };
    }
  }

  const endTime = computeEndTime(normalizedStart, service.duration_minutes);

  // Use SECURITY DEFINER RPC for online public bookings so anon visitors don't hit RLS blocks
  if (payload.origin === "ONLINE" && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const ai = predictNoShowRisk({
      totalCuts: 0,
      totalNoShows: 0,
      appointmentDate: payload.appointmentDate,
      startTime: normalizedStart,
      origin: payload.origin,
      hasReminderOptIn: payload.hasReminderOptIn
    });
    const status = ai.level === "BAIXO" ? "CONFIRMADO" : "PENDENTE";

    let appointment = null;
    let rpcErr: { code?: string; message?: string } | null = null;
    for (let attempt = 0; attempt < MAX_PROTOCOL_ATTEMPTS; attempt++) {
      const result = await admin.rpc("create_public_booking_v2", {
        p_customer_name: payload.customerName.trim(),
        p_customer_email: payload.customerEmail?.trim() || "",
        p_customer_phone: payload.customerPhone.trim(),
        p_collaborator_id: barber.id,
        p_service_id: service.id,
        p_appointment_date: payload.appointmentDate,
        p_start_time: normalizedStart,
        p_end_time: endTime,
        p_price: Number(service.price),
        p_protocol_code: generateProtocolCode(),
        p_status: status,
        p_ai_score: ai.score,
        p_ai_risk: ai.level,
        p_notes: payload.notes || null,
        p_origin: payload.origin,
        p_created_by: payload.createdBy || null
      });
      appointment = result.data;
      rpcErr = result.error;
      if (!isProtocolCollision(rpcErr)) break;
    }

    if (rpcErr || !appointment) {
      const isConflict = isSlotConflict(rpcErr);
      return {
        error: isConflict
          ? "Horário indisponível para este profissional. Escolha outro horário."
          : rpcErr?.message || "Erro ao registrar agendamento.",
        status: isConflict ? (409 as const) : (400 as const)
      };
    }

    let emailResult: { sent: boolean; reason?: string } = { sent: false, reason: "Não solicitado" };
    const recipientEmail = payload.customerEmail?.trim();
    if (payload.sendEmail && recipientEmail && effectiveSettings) {
      emailResult = await sendBookingConfirmationEmail({
        appointmentId: appointment.id,
        protocolCode: appointment.protocol_code,
        customerName: payload.customerName.trim(),
        customerEmail: recipientEmail,
        barberName: barber.full_name,
        serviceName: service.name,
        appointmentDate: payload.appointmentDate,
        startTime: normalizedStart,
        price: Number(service.price),
        settings: effectiveSettings
      });
    }

    return {
      status: 201 as const,
      data: {
        appointment,
        protocolCode: appointment.protocol_code,
        serviceName: service.name,
        barberName: barber.full_name,
        price: Number(service.price),
        emailResult
      }
    };
  }

  // 2. Upsert do cliente
  let customerRecord = null;
  if (payload.customerId) {
    const { data } = await admin.from("customers").select("*").eq("id", payload.customerId).single();
    customerRecord = data;
  }

  if (!customerRecord && payload.customerEmail) {
    const { data } = await admin
      .from("customers")
      .select("*")
      .ilike("email", payload.customerEmail.trim())
      .maybeSingle();
    customerRecord = data;
  }

  if (!customerRecord) {
    const { data } = await admin
      .from("customers")
      .select("*")
      .eq("phone", payload.customerPhone.trim())
      .maybeSingle();
    customerRecord = data;
  }

  if (!customerRecord) {
    const { data: created, error: custErr } = await admin
      .from("customers")
      .insert({
        name: payload.customerName.trim(),
        email: payload.customerEmail?.trim() || null,
        phone: payload.customerPhone.trim()
      })
      .select("*")
      .single();

    if (custErr || !created) {
      return { error: custErr?.message || "Falha ao cadastrar cliente.", status: 400 as const };
    }
    customerRecord = created;
  } else if (payload.customerEmail && !customerRecord.email) {
    await admin
      .from("customers")
      .update({ email: payload.customerEmail.trim() })
      .eq("id", customerRecord.id);
    customerRecord.email = payload.customerEmail.trim();
  }

  // 3. Calcular risco de No-Show com IA
  const ai = predictNoShowRisk({
    totalCuts: customerRecord.total_cuts || 0,
    totalNoShows: customerRecord.total_no_shows || 0,
    appointmentDate: payload.appointmentDate,
    startTime: normalizedStart,
    origin: payload.origin,
    hasReminderOptIn: payload.hasReminderOptIn
  });

  // 4. Inserir agendamento (trigger no Postgres garante trava atômica anti-conflito).
  //    Em caso de colisão rara do protocolo (UNIQUE), gera outro código e tenta novamente.
  let appointment = null;
  let appErr: { code?: string; message?: string } | null = null;
  for (let attempt = 0; attempt < MAX_PROTOCOL_ATTEMPTS; attempt++) {
    const result = await admin
      .from("appointments")
      .insert({
        protocol_code: generateProtocolCode(),
        customer_id: customerRecord.id,
        collaborator_id: barber.id,
        service_id: service.id,
        branch_id: barber.branch_id ?? null,
        appointment_date: payload.appointmentDate,
        start_time: normalizedStart,
        end_time: endTime,
        price_snapshot: Number(service.price),
        origin: payload.origin,
        status: payload.origin === "MANUAL_CRM" || ai.level === "BAIXO" ? "CONFIRMADO" : "PENDENTE",
        ai_noshow_score: ai.score,
        ai_risk_level: ai.level,
        notes: payload.notes || null,
        created_by: payload.createdBy || null
      })
      .select("*")
      .single();
    appointment = result.data;
    appErr = result.error;
    if (!isProtocolCollision(appErr)) break;
  }

  if (appErr || !appointment) {
    const isConflict = isSlotConflict(appErr);
    return {
      error: isConflict
        ? "Horário indisponível para este profissional. Escolha outro horário."
        : appErr?.message || "Erro ao registrar agendamento.",
      status: isConflict ? (409 as const) : (400 as const)
    };
  }

  // 5. E-mail de confirmação (se aplicável)
  let emailResult: { sent: boolean; reason?: string } = { sent: false, reason: "Não solicitado" };
  const recipientEmail = payload.customerEmail?.trim() || customerRecord.email;
  if (payload.sendEmail && recipientEmail && effectiveSettings) {
    emailResult = await sendBookingConfirmationEmail({
      appointmentId: appointment.id,
      protocolCode: appointment.protocol_code,
      customerName: customerRecord.name,
      customerEmail: recipientEmail,
      barberName: barber.full_name,
      serviceName: service.name,
      appointmentDate: payload.appointmentDate,
      startTime: normalizedStart,
      price: Number(service.price),
      settings: effectiveSettings
    });
  }

  return {
    status: 201 as const,
    data: {
      appointment,
      protocolCode: appointment.protocol_code,
      serviceName: service.name,
      barberName: barber.full_name,
      price: Number(service.price),
      emailResult
    }
  };
}
