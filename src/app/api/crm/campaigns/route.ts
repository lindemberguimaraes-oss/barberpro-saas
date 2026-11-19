import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMaster, requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { getSaoPauloNow } from "@/lib/time-slots";
import {
  CAMPAIGN_AUDIENCES,
  isValidCampaignCode,
  matchesAudience,
  normalizeCampaignCode,
  summarizeCampaign,
  type CampaignAudience
} from "@/lib/campaigns";

export const dynamic = "force-dynamic";

function campaignsHint(message: string | undefined): string {
  if (message && /relation .* does not exist|could not find the table|schema cache|column .* does not exist/i.test(message)) {
    return "Campanhas ainda não ativadas no banco: rode supabase/campaigns.sql no SQL Editor do Supabase.";
  }
  return message || "Erro ao acessar o banco.";
}

/** Lista as campanhas com o resultado de cada uma e o tamanho de cada público de e-mail. */
export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const supabase = await createClient();

  const [{ data: campaigns, error }, { data: branches }, { data: settings }, { data: customers }] = await Promise.all([
    supabase.from("campaigns").select("*").order("created_at", { ascending: false }),
    supabase.from("branches").select("id, name, slug, is_matrix").eq("active", true).order("is_matrix", { ascending: false }),
    supabase.from("barbershop_settings").select("*").is("branch_id", null).limit(1).maybeSingle(),
    supabase.from("customers").select("email, last_visit_at, total_cuts, total_no_shows, marketing_opt_out")
  ]);

  if (error) {
    return NextResponse.json({ setupRequired: true, error: campaignsHint(error.message), campaigns: [] });
  }

  const ids = (campaigns || []).map((c) => c.id);
  const [{ data: visits }, { data: bookings }] = ids.length
    ? await Promise.all([
        supabase.from("campaign_visits").select("campaign_id, source").in("campaign_id", ids),
        supabase
          .from("appointments")
          .select("campaign_id, status, price_snapshot, discount_amount, traffic_source")
          .in("campaign_id", ids)
      ])
    : [{ data: [] }, { data: [] }];

  const nowIso = new Date().toISOString();
  const audienceSizes = Object.fromEntries(
    CAMPAIGN_AUDIENCES.map((a) => [a, (customers || []).filter((c) => matchesAudience(c, a, nowIso)).length])
  ) as Record<CampaignAudience, number>;

  const visibleBranches = isMaster(auth.profile.role)
    ? branches || []
    : (branches || []).filter((b) => b.id === auth.profile.branch_id);

  return NextResponse.json({
    setupRequired: false,
    today: getSaoPauloNow().date,
    canPickAllBranches: isMaster(auth.profile.role),
    shopName: settings?.name || "Barbearia",
    accentColor: settings?.primary_color || null,
    secondaryColor: settings?.secondary_color || null,
    logoUrl: settings?.logo_url || null,
    branches: visibleBranches,
    audienceSizes,
    campaigns: (campaigns || []).map((c) => ({
      ...c,
      results: summarizeCampaign(
        (visits || []).filter((v) => v.campaign_id === c.id),
        (bookings || []).filter((b) => b.campaign_id === c.id)
      )
    }))
  });
}

const campaignSchema = z
  .object({
    name: z.string().trim().min(3, "Dê um nome para a campanha.").max(80),
    code: z.string().transform(normalizeCampaignCode).refine(isValidCampaignCode, "Cupom: 3 a 20 letras ou números."),
    headline: z.string().trim().min(3, "Escreva a chamada da arte.").max(90),
    message: z.string().trim().max(600).default(""),
    discount_pct: z.number().min(0).max(50, "Desconto máximo de 50%."),
    starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    audience: z.enum(CAMPAIGN_AUDIENCES),
    branch_id: z.string().uuid().nullable()
  })
  .refine((d) => d.ends_on >= d.starts_on, { message: "A data final deve ser depois da inicial.", path: ["ends_on"] });

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const parsed = campaignSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }

  // Gerente só cria para a própria filial; campanha geral é do dono.
  const branchId = isMaster(auth.profile.role) ? parsed.data.branch_id : auth.profile.branch_id;
  if (!isMaster(auth.profile.role) && !branchId) {
    return NextResponse.json({ error: "Seu usuário não está vinculado a uma filial." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaigns")
    .insert({ ...parsed.data, branch_id: branchId, created_by: auth.profile.id })
    .select("*")
    .single();

  if (error) {
    const duplicate = error.code === "23505";
    return NextResponse.json(
      { error: duplicate ? "Esse cupom já existe. Escolha outro código." : campaignsHint(error.message) },
      { status: duplicate ? 409 : 400 }
    );
  }

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "campaigns",
    entityId: data.id,
    summary: `Criou a campanha "${data.name}" (cupom ${data.code})`,
    request
  });

  return NextResponse.json({ campaign: data }, { status: 201 });
}
