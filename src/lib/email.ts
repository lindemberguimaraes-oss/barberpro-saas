import nodemailer from "nodemailer";
import { Resend } from "resend";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { BarbershopSettings, PaymentMethod } from "@/types/database";

export interface SendConfirmationEmailInput {
  appointmentId: string;
  protocolCode: string;
  customerName: string;
  customerEmail: string;
  barberName: string;
  serviceName: string;
  appointmentDate: string;
  startTime: string;
  price: number;
  settings: BarbershopSettings;
}

export interface SendReceiptEmailInput extends SendConfirmationEmailInput {
  paymentMethod: PaymentMethod;
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  PIX: "PIX",
  CARTAO: "Cartão",
  CARTAO_CREDITO: "Cartão de Crédito",
  CARTAO_DEBITO: "Cartão de Débito",
  DINHEIRO: "Dinheiro"
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function getDbClient() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ? getSupabaseAdmin() : await createClient();
}

async function resolveSmtpSettings(db: Awaited<ReturnType<typeof getDbClient>>) {
  try {
    const { data } = await db
      .from("barbershop_email_config")
      .select("sender_name, smtp_host, smtp_port, smtp_user, smtp_pass")
      .limit(1)
      .maybeSingle();

    if (data?.smtp_user && data?.smtp_pass) {
      return {
        senderName: data.sender_name || "Agendamentos",
        host: data.smtp_host || "smtp.gmail.com",
        port: Number(data.smtp_port || 465),
        user: data.smtp_user,
        pass: data.smtp_pass
      };
    }
  } catch {
    // Fallback to environment variables
  }

  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    return {
      senderName: "Agendamentos",
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT || 465),
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    };
  }

  return null;
}

async function dispatchEmail(params: {
  appointmentId: string | null;
  to: string;
  subject: string;
  html: string;
  onSuccessField?: "email_confirmation_sent" | "receipt_email_sent";
}) {
  const db = await getDbClient();
  const smtp = await resolveSmtpSettings(db);
  const resendKey = process.env.RESEND_API_KEY;

  let sent = false;
  let providerMessageId: string | null = null;
  let errorMessage: string | null = null;

  if (smtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: { user: smtp.user, pass: smtp.pass }
      });

      const fromAddress = `"${smtp.senderName.replace(/"/g, "")}" <${smtp.user}>`;
      const info = await transporter.sendMail({
        from: fromAddress,
        to: params.to,
        subject: params.subject,
        html: params.html
      });

      sent = true;
      providerMessageId = info.messageId || null;
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : "Erro ao enviar via SMTP.";
    }
  } else if (resendKey && !resendKey.startsWith("re_xxx")) {
    try {
      const resend = new Resend(resendKey);
      const fromAddress = process.env.EMAIL_FROM || "Agendamentos <onboarding@resend.dev>";
      const { data, error } = await resend.emails.send({
        from: fromAddress,
        to: params.to,
        subject: params.subject,
        html: params.html
      });

      if (error) {
        errorMessage = error.message;
      } else {
        sent = true;
        providerMessageId = data?.id ?? null;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : "Erro desconhecido no Resend.";
    }
  } else {
    errorMessage = "Nenhum provedor de e-mail configurado no CMS ou no .env.";
  }

  await db.rpc("log_booking_email_status", {
    p_appointment_id: params.appointmentId,
    p_recipient_email: params.to,
    p_subject: params.subject,
    p_provider_message_id: providerMessageId,
    p_status: sent ? "SENT" : "FAILED",
    p_error_message: errorMessage,
    p_success_field: sent ? params.onSuccessField ?? null : null
  });

  return { sent, messageId: providerMessageId, reason: errorMessage ?? undefined };
}

export async function sendTestEmail(toEmail: string, shopName: string) {
  return dispatchEmail({
    appointmentId: null,
    to: toEmail,
    subject: `Teste de E-mail — ${shopName}`,
    html: `
      <div style="font-family: Arial, sans-serif; padding: 20px; background: #f4f5f7;">
        <div style="max-width: 500px; margin: 0 auto; background: #ffffff; padding: 24px; border-radius: 6px; border: 1px solid #e5e7eb;">
          <h2 style="margin-top: 0; color: #111827;">Conexão de E-mail Funcionando!</h2>
          <p style="color: #4b5563; font-size: 14px;">
            Este é um e-mail de teste enviado pelo painel da barbearia <strong>${escapeHtml(shopName)}</strong>.
            Suas confirmações de agendamento e recibos já estão prontos para envio automático.
          </p>
        </div>
      </div>
    `
  });
}

export async function sendBookingConfirmationEmail(input: SendConfirmationEmailInput) {
  const subject = `Confirmação de Agendamento #${input.protocolCode} — ${input.settings.name}`;
  const formattedDate = input.appointmentDate.split("-").reverse().join("/");
  const accent = input.settings.primary_color || "#dfa338";
  const secondary = input.settings.secondary_color || "#0d141e";

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; background:#f4f5f7; padding:24px;">
      <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:6px; overflow:hidden; border:1px solid #e5e7eb;">
        <div style="background:${escapeHtml(secondary)}; color:#ffffff; padding:24px; text-align:center; border-bottom:4px solid ${escapeHtml(accent)};">
          <h1 style="margin:0; font-size:22px; color:${escapeHtml(accent)};">${escapeHtml(input.settings.name)}</h1>
          <p style="margin:6px 0 0; font-size:13px; color:#d1d5db;">Confirmação de Agendamento</p>
        </div>
        <div style="padding:24px; color:#1f2937; font-size:14px; line-height:1.6;">
          <p>Olá, <strong>${escapeHtml(input.customerName)}</strong>!</p>
          <p>Seu horário foi reservado com sucesso. Confira os detalhes:</p>
          <div style="background:#f9fafb; border:1px solid #e5e7eb; border-radius:4px; padding:16px; margin:16px 0;">
            <p style="margin:4px 0;"><strong>Protocolo:</strong> #${escapeHtml(input.protocolCode)}</p>
            <p style="margin:4px 0;"><strong>Serviço:</strong> ${escapeHtml(input.serviceName)}</p>
            <p style="margin:4px 0;"><strong>Profissional:</strong> ${escapeHtml(input.barberName)}</p>
            <p style="margin:4px 0;"><strong>Data e Horário:</strong> ${escapeHtml(formattedDate)} às ${escapeHtml(input.startTime.slice(0, 5))}</p>
            <p style="margin:4px 0;"><strong>Valor Previsto:</strong> R$ ${input.price.toFixed(2).replace(".", ",")}</p>
            <p style="margin:4px 0;"><strong>Endereço:</strong> ${escapeHtml(input.settings.address)}</p>
          </div>
          <p style="font-size:12px; color:#6b7280;">
            Caso precise alterar ou cancelar, entre em contato pelo telefone ${escapeHtml(input.settings.phone)}.
          </p>
        </div>
      </div>
    </div>
  `;

  return dispatchEmail({
    appointmentId: input.appointmentId,
    to: input.customerEmail,
    subject,
    html,
    onSuccessField: "email_confirmation_sent"
  });
}

export async function sendCompletionReceiptEmail(input: SendReceiptEmailInput) {
  const subject = `Recibo de Atendimento #${input.protocolCode} — ${input.settings.name}`;
  const formattedDate = input.appointmentDate.split("-").reverse().join("/");
  const accent = input.settings.primary_color || "#dfa338";
  const secondary = input.settings.secondary_color || "#0d141e";
  const paymentLabel = PAYMENT_LABELS[input.paymentMethod] || input.paymentMethod;
  const cnpjLine = input.settings.cnpj
    ? `<p style="margin:3px 0;"><strong>CNPJ:</strong> ${escapeHtml(input.settings.cnpj)}</p>`
    : "";

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; background:#f4f5f7; padding:24px;">
      <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:6px; overflow:hidden; border:1px solid #e5e7eb;">
        <div style="background:${escapeHtml(secondary)}; color:#ffffff; padding:24px; text-align:center; border-bottom:4px solid ${escapeHtml(accent)};">
          <h1 style="margin:0; font-size:22px; color:${escapeHtml(accent)};">${escapeHtml(input.settings.name)}</h1>
          <p style="margin:6px 0 0; font-size:13px; color:#d1d5db;">Recibo & Agradecimento pela Preferência</p>
        </div>
        <div style="padding:24px; color:#1f2937; font-size:14px; line-height:1.6;">
          <p>Olá, <strong>${escapeHtml(input.customerName)}</strong>!</p>
          <p>Obrigado pela preferência! Confirmamos a conclusão do seu atendimento. Segue o recibo completo:</p>

          <div style="background:#f9fafb; border:1px dashed #9ca3af; border-radius:4px; padding:16px; margin:16px 0;">
            <p style="margin:0 0 8px; font-size:12px; text-transform:uppercase; color:#6b7280; font-weight:bold;">
              Comprovante de Serviço Prestado
            </p>
            <p style="margin:4px 0;"><strong>Estabelecimento:</strong> ${escapeHtml(input.settings.name)}</p>
            ${cnpjLine}
            <p style="margin:4px 0;"><strong>Endereço:</strong> ${escapeHtml(input.settings.address)}</p>
            <hr style="border:none; border-top:1px solid #e5e7eb; margin:10px 0;" />
            <p style="margin:4px 0;"><strong>Protocolo:</strong> #${escapeHtml(input.protocolCode)}</p>
            <p style="margin:4px 0;"><strong>Serviço:</strong> ${escapeHtml(input.serviceName)}</p>
            <p style="margin:4px 0;"><strong>Profissional:</strong> ${escapeHtml(input.barberName)}</p>
            <p style="margin:4px 0;"><strong>Data e Horário:</strong> ${escapeHtml(formattedDate)} às ${escapeHtml(input.startTime.slice(0, 5))}</p>
            <p style="margin:4px 0;"><strong>Forma de Pagamento:</strong> ${escapeHtml(paymentLabel)}</p>
            <p style="margin:8px 0 0; font-size:16px;"><strong>Total Pago:</strong> <span style="color:#059669;">R$ ${input.price.toFixed(2).replace(".", ",")}</span></p>
          </div>

          <p style="font-size:12px; color:#6b7280; text-align:center;">
            Será um prazer atendê-lo novamente em breve!
          </p>
        </div>
      </div>
    </div>
  `;

  return dispatchEmail({
    appointmentId: input.appointmentId,
    to: input.customerEmail,
    subject,
    html,
    onSuccessField: "receipt_email_sent"
  });
}
