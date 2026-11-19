import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { normalizeCampaignCode, TRAFFIC_SOURCES } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

const schema = z.object({
  code: z.string().min(1).max(40),
  source: z.enum(TRAFFIC_SOURCES).catch("link")
});

/** Site de agendamento abriu com ?c=CUPOM: devolve a campanha ativa e conta a visita. */
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ campaign: null });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_campaign", {
    p_code: normalizeCampaignCode(parsed.data.code),
    p_source: parsed.data.source
  });
  if (error) return NextResponse.json({ campaign: null });

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return NextResponse.json({ campaign: null });

  return NextResponse.json(
    {
      campaign: {
        code: row.code,
        name: row.name,
        headline: row.headline,
        discountPct: Number(row.discount_pct) || 0,
        endsOn: row.ends_on,
        branchId: row.branch_id ?? null
      }
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
