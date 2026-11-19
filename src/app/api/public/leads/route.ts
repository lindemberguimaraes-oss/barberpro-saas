import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { sendLeadNotificationEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(120),
  shopName: z.string().trim().min(2, "Informe o nome da barbearia.").max(120),
  city: z.string().trim().max(120).optional().default(""),
  email: z.string().trim().email("E-mail inválido.").max(160),
  phone: z.string().trim().max(30).optional().default(""),
  units: z.number().int().min(1).max(500).optional().default(1),
  message: z.string().trim().max(1000).optional().default(""),
  website: z.string().optional().default("") // campo-isca: robôs preenchem
});

// Limite simples por IP (memória do servidor): 5 envios a cada 10 minutos.
const hits = new Map<string, number[]>();
function tooMany(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
}

/** Formulário "Quero para minha barbearia" da vitrine: salva o pedido e avisa por e-mail. */
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }
  const d = parsed.data;
  if (d.website) return NextResponse.json({ ok: true }); // robô: finge sucesso e não salva

  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (tooMany(ip)) {
    return NextResponse.json({ error: "Muitos envios seguidos. Tente de novo em alguns minutos." }, { status: 429 });
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_saas_lead", {
    p_name: d.name,
    p_shop_name: d.shopName,
    p_city: d.city,
    p_email: d.email,
    p_phone: d.phone,
    p_units: d.units,
    p_message: d.message
  });
  if (error) {
    const friendly = /Muitos envios|E-mail inválido/.test(error.message) ? error.message : "Não foi possível enviar agora.";
    return NextResponse.json({ error: friendly }, { status: 400 });
  }

  const notifyTo = process.env.LEADS_NOTIFY_EMAIL;
  if (notifyTo) {
    // O pedido já está salvo: falha no e-mail não deve aparecer para o interessado.
    await sendLeadNotificationEmail({
      to: notifyTo,
      name: d.name,
      shopName: d.shopName,
      city: d.city,
      email: d.email,
      phone: d.phone,
      units: d.units,
      message: d.message
    }).catch(() => null);
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
