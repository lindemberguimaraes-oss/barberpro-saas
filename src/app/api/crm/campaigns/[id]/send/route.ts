import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-guard";
import { canProfileAccessBranch, isMasterRole } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { sendCampaignEmail } from "@/lib/email";
import { resolveEffectiveBranchSettings } from "@/lib/branch-settings";
import { campaignLink, matchesAudience, type CampaignAudience } from "@/lib/campaigns";

export const dynamic = "force-dynamic";
// Envio sequencial: cada e-mail leva ~0,5 s no SMTP.
export const maxDuration = 300;

const MAX_PER_SEND = 200;

const bodySchema = z.object({ siteOrigin: z.string().url() });

/** Só aceita gerar links para o próprio site (Firebase configurado ou o painel local). */
function trustedOrigin(origin: string, requestOrigin: string | null): string | null {
  const clean = origin.replace(/\/+$/, "");
  const allowed = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (allowed.includes(clean)) return clean;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(clean)) return clean;
  if (requestOrigin && clean === requestOrigin.replace(/\/+$/, "")) return clean;
  return null;
}

/** Envia a campanha por e-mail ao público escolhido (uma vez por campanha). */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Endereço do site inválido." }, { status: 400 });
  const origin = trustedOrigin(parsed.data.siteOrigin, request.headers.get("origin"));
  if (!origin) return NextResponse.json({ error: "Endereço do site não autorizado." }, { status: 400 });

  const supabase = await createClient();
  const { data: campaign } = await supabase.from("campaigns").select("*").eq("id", id).maybeSingle();
  if (!campaign) return NextResponse.json({ error: "Campanha não encontrada." }, { status: 404 });
  const allowed = campaign.branch_id
    ? canProfileAccessBranch(auth.profile, campaign.branch_id)
    : isMasterRole(auth.profile.role);
  if (!allowed) return NextResponse.json({ error: "Sem permissão para esta campanha." }, { status: 403 });

  if (campaign.audience === "NENHUM") {
    return NextResponse.json({ error: "Esta campanha é só para Instagram (sem público de e-mail)." }, { status: 400 });
  }
  if (campaign.email_sent_at) {
    return NextResponse.json({ error: "Os e-mails desta campanha já foram enviados." }, { status: 409 });
  }
  if (!campaign.active) {
    return NextResponse.json({ error: "Reative a campanha antes de enviar." }, { status: 400 });
  }

  const [{ data: customers, error: custErr }, { data: settings }, { data: branch }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, email, last_visit_at, total_cuts, total_no_shows, marketing_opt_out, unsubscribe_token"),
    resolveEffectiveBranchSettings(supabase, campaign.branch_id).then((data) => ({ data })),
    campaign.branch_id
      ? supabase.from("branches").select("slug").eq("id", campaign.branch_id).maybeSingle()
      : Promise.resolve({ data: null })
  ]);
  if (custErr) return NextResponse.json({ error: custErr.message }, { status: 400 });

  const nowIso = new Date().toISOString();
  const audience = (customers || []).filter((c) => matchesAudience(c, campaign.audience as CampaignAudience, nowIso));
  if (audience.length === 0) {
    return NextResponse.json({ error: "Nenhum cliente com e-mail neste público." }, { status: 400 });
  }

  // Marca antes de enviar: dois cliques seguidos não disparam a campanha duas vezes.
  const { data: locked } = await supabase
    .from("campaigns")
    .update({ email_sent_at: new Date().toISOString() })
    .eq("id", id)
    .is("email_sent_at", null)
    .select("id")
    .maybeSingle();
  if (!locked) return NextResponse.json({ error: "Os e-mails desta campanha já foram enviados." }, { status: 409 });

  const bookingUrl = campaignLink({ origin, branchSlug: branch?.slug, code: campaign.code, source: "email" });
  const shop = {
    name: settings?.name || "Barbearia",
    address: settings?.address || "",
    phone: settings?.phone || "",
    primary_color: settings?.primary_color,
    secondary_color: settings?.secondary_color
  };

  let sent = 0;
  let failed = 0;
  let lastError: string | undefined;
  for (const c of audience.slice(0, MAX_PER_SEND)) {
    const result = await sendCampaignEmail({
      to: c.email as string,
      customerName: c.name,
      headline: campaign.headline,
      message: campaign.message,
      code: campaign.code,
      discountPct: Number(campaign.discount_pct),
      endsOn: campaign.ends_on,
      bookingUrl,
      unsubscribeUrl: `${origin}/sair?t=${c.unsubscribe_token}`,
      settings: shop
    });
    if (result.sent) sent += 1;
    else {
      failed += 1;
      lastError = result.reason;
    }
  }

  if (sent === 0) {
    // Nada saiu (provedor de e-mail fora do ar): libera para tentar de novo.
    await supabase.from("campaigns").update({ email_sent_at: null }).eq("id", id);
    return NextResponse.json({ error: lastError || "Falha ao enviar os e-mails." }, { status: 502 });
  }

  await supabase.from("campaigns").update({ email_sent_count: sent }).eq("id", id);
  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "UPDATE",
    entity: "campaigns",
    entityId: id,
    summary: `Enviou a campanha "${campaign.name}" por e-mail para ${sent} cliente(s)`,
    request
  });

  return NextResponse.json({
    sent,
    failed,
    skipped: Math.max(0, audience.length - MAX_PER_SEND),
    lastError: failed ? lastError : undefined
  });
}
