import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const cancelSchema = z.object({
  protocolCode: z.string().min(4, "Informe o código de protocolo."),
  customerEmail: z.string().email("Informe o e-mail usado no agendamento.")
});

export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }
    const parsed = cancelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("cancel_public_appointment", {
      p_protocol_code: parsed.data.protocolCode.trim(),
      p_customer_email: parsed.data.customerEmail.trim()
    });

    if (error) {
      const msg = error.message.includes("PROTOCOLO_NAO_ENCONTRADO")
        ? "Agendamento não encontrado para este protocolo e e-mail."
        : error.message.includes("STATUS_NAO_PERMITE_CANCELAMENTO")
        ? "Este agendamento já foi concluído ou cancelado anteriormente."
        : error.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const row = Array.isArray(data) ? data[0] : data;
    return NextResponse.json({ cancelled: true, appointment: row });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao cancelar agendamento.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
