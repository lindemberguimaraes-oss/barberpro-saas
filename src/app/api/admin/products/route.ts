import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const productSchema = z.object({
  name: z.string().min(2),
  category: z.string().min(1).default("Geral"),
  description: z.string().nullable().optional(),
  price: z.number().nonnegative(),
  stock_qty: z.number().int().nonnegative(),
  min_stock_alert: z.number().int().nonnegative().default(3),
  image_url: z.string().nullable().optional(),
  active: z.boolean().default(true)
});

export async function GET() {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const { data, error } = await supabase.from("products").select("*").order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ products: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = productSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("products").insert(parsed.data).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "products",
    entityId: data.id,
    summary: `Cadastrou produto "${data.name}" (estoque: ${data.stock_qty}, R$ ${Number(data.price).toFixed(2)})`,
    request,
  });

  return NextResponse.json({ product: data }, { status: 201 });
}
