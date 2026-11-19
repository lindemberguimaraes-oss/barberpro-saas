import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { sendTestEmail } from "@/lib/email";
import { logAuditEvent } from "@/lib/audit";

const patchEmailConfigSchema = z.object({
  sender_name: z.string().min(2, "Nome do remetente obrigatório."),
  smtp_user: z.string().email("Informe um e-mail Gmail válido."),
  smtp_pass: z.string().optional(),
  smtp_host: z.string().default("smtp.gmail.com"),
  smtp_port: z.number().int().positive().default(465)
});

const testEmailSchema = z.object({
  toEmail: z.string().email("Informe um e-mail de destino válido.")
});

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("barbershop_email_config")
    .select("sender_name, smtp_host, smtp_port, smtp_user, smtp_pass")
    .limit(1)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    emailConfig: {
      sender_name: data?.sender_name || "Agendamentos",
      smtp_host: data?.smtp_host || "smtp.gmail.com",
      smtp_port: data?.smtp_port || 465,
      smtp_user: data?.smtp_user || "",
      has_password: Boolean(data?.smtp_pass)
    }
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = patchEmailConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("barbershop_email_config")
    .select("id, smtp_pass")
    .limit(1)
    .maybeSingle();

  const cleanedPass = parsed.data.smtp_pass
    ? parsed.data.smtp_pass.replace(/\s+/g, "")
    : current?.smtp_pass || "";

  if (!cleanedPass) {
    return NextResponse.json(
      { error: "Informe a Senha de App de 16 letras do Google." },
      { status: 400 }
    );
  }

  const payload = {
    sender_name: parsed.data.sender_name.trim(),
    smtp_host: parsed.data.smtp_host.trim(),
    smtp_port: parsed.data.smtp_port,
    smtp_user: parsed.data.smtp_user.trim(),
    smtp_pass: cleanedPass,
    updated_at: new Date().toISOString()
  };

  if (!current) {
    const { error } = await supabase.from("barbershop_email_config").insert(payload);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    const { error } = await supabase
      .from("barbershop_email_config")
      .update(payload)
      .eq("id", current.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "barbershop_email_config",
    summary: `Atualizou e-mail remetente (${payload.smtp_user})`,
    details: { smtp_user: payload.smtp_user, sender_name: payload.sender_name },
    request,
  });

  return NextResponse.json({
    emailConfig: {
      sender_name: payload.sender_name,
      smtp_host: payload.smtp_host,
      smtp_port: payload.smtp_port,
      smtp_user: payload.smtp_user,
      has_password: true
    }
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = testEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "E-mail inválido." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: settings } = await supabase
    .from("barbershop_settings")
    .select("name")
    .limit(1)
    .maybeSingle();

  const result = await sendTestEmail(parsed.data.toEmail, settings?.name || "Barbearia");
  if (!result.sent) {
    return NextResponse.json(
      { error: result.reason || "Falha ao enviar e-mail de teste." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, messageId: result.messageId });
}
