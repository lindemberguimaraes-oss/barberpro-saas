import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMaster, requireAdmin, requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const serviceSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  name: z.string().min(2),
  description: z.string().nullable().optional(),
  price: z.number().nonnegative(),
  duration_minutes: z.number().int().positive(),
  image_url: z.string().nullable().optional(),
  active: z.boolean().default(true)
});

export async function GET(request: NextRequest) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const branchId = searchParams.get("branchId")?.trim();

  const supabase = await createClient();
  let query = supabase.from("services").select("*").order("created_at", { ascending: true });

  if (branchId) {
    query = query.or(`branch_id.eq.${branchId},branch_id.is.null`);
  } else if (!isMaster(auth.profile.role) && auth.profile.branch_id) {
    query = query.or(`branch_id.eq.${auth.profile.branch_id},branch_id.is.null`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ services: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const callerIsMaster = isMaster(auth.profile.role);
  const targetBranchId = callerIsMaster
    ? parsed.data.branch_id ?? null
    : auth.profile.branch_id ?? parsed.data.branch_id ?? null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("services")
    .insert({ ...parsed.data, branch_id: targetBranchId })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "services",
    entityId: data.id,
    summary: `Criou serviço "${data.name}" (R$ ${Number(data.price).toFixed(2)})`,
    details: { branch_id: targetBranchId },
    request
  });

  return NextResponse.json({ service: data }, { status: 201 });
}
