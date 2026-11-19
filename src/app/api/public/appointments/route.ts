import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAppointmentWithSideEffects } from "@/lib/appointments-service";
import { createClient } from "@/lib/supabase/server";
import { normalizeCampaignCode, TRAFFIC_SOURCES } from "@/lib/campaigns";

const publicBookingSchema = z.object({
  customerName: z.string().min(2, "Informe seu nome completo."),
  customerEmail: z.string().email("E-mail inválido."),
  customerPhone: z.string().min(8, "Informe um WhatsApp válido."),
  collaboratorId: z.string().uuid("Barbeiro inválido."),
  serviceId: z.string().uuid("Serviço inválido."),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido."),
  hasReminderOptIn: z.boolean().default(true),
  campaignCode: z.string().max(40).optional(),
  trafficSource: z.enum(TRAFFIC_SOURCES).optional()
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = publicBookingSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    const { campaignCode, trafficSource, ...booking } = parsed.data;
    const result = await createAppointmentWithSideEffects({
      ...booking,
      origin: "ONLINE",
      sendEmail: true,
      createdBy: null
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // Cupom de campanha (link do Instagram/e-mail): liga o agendamento à campanha e aplica o desconto.
    let discount = 0;
    let appliedCode: string | null = null;
    const code = campaignCode ? normalizeCampaignCode(campaignCode) : "";
    if (code) {
      const supabase = await createClient();
      const { data: applied } = await supabase.rpc("apply_campaign_to_booking", {
        p_appointment_id: result.data.appointment.id,
        p_protocol_code: result.data.protocolCode,
        p_code: code,
        p_source: trafficSource || "link"
      });
      if (applied !== null && applied !== undefined) {
        discount = Number(applied) || 0;
        appliedCode = code;
      }
    }

    return NextResponse.json(
      { ...result.data, campaignCode: appliedCode, discount, finalPrice: Math.max(0, result.data.price - discount) },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao processar agendamento.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
