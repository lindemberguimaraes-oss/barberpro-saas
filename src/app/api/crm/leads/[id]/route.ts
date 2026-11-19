import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMaster } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({ status: z.enum(["NOVO", "CONTATADO", "FECHADO", "DESCARTADO"]) });

/** Atualiza a situação de um interessado (novo, contatado, virou cliente, descartado). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireMaster();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Situação inválida." }, { status: 400 });
  const supabase = await createClient();
  const { data, error } = await supabase.from("saas_leads").update(parsed.data).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ lead: data });
}
