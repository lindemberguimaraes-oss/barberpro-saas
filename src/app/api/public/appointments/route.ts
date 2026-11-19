import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAppointmentWithSideEffects } from "@/lib/appointments-service";

const publicBookingSchema = z.object({
  customerName: z.string().min(2, "Informe seu nome completo."),
  customerEmail: z.string().email("E-mail inválido."),
  customerPhone: z.string().min(8, "Informe um WhatsApp válido."),
  collaboratorId: z.string().uuid("Barbeiro inválido."),
  serviceId: z.string().uuid("Serviço inválido."),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido."),
  hasReminderOptIn: z.boolean().default(true)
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

    const result = await createAppointmentWithSideEffects({
      ...parsed.data,
      origin: "ONLINE",
      sendEmail: true,
      createdBy: null
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.data, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao processar agendamento.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
