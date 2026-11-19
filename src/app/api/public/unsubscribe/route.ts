import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({ token: z.string().uuid() });

/** Link "não quero mais receber promoções" dos e-mails de campanha. */
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Link inválido." }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unsubscribe_marketing", { p_token: parsed.data.token });
  if (error) return NextResponse.json({ error: "Não foi possível concluir agora. Tente mais tarde." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Link inválido ou expirado." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
