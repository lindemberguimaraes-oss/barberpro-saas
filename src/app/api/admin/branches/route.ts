import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMaster, requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";
import { weeklyScheduleSchema } from "@/lib/schedule-schema";
import { slugifyBranchName } from "@/lib/slug";
import { DEFAULT_WEEKLY_SCHEDULE, formatWeeklyScheduleSummary } from "@/lib/time-slots";

const branchSchema = z.object({
  name: z.string().min(2, "Nome da filial obrigatório."),
  slug: z.string().optional(),
  address: z.string().min(2, "Endereço obrigatório."),
  phone: z.string().optional().default(""),
  opening_hours: z.string().optional(),
  business_hours: weeklyScheduleSchema.optional(),
  cnpj: z.string().nullable().optional(),
  expense_checklist_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Horário inválido.").optional(),
  active: z.boolean().default(true)
});

export async function GET() {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branches")
    .select("*")
    .order("is_matrix", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ branches: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireMaster();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = branchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados da filial inválidos." },
      { status: 400 }
    );
  }

  const businessHours = parsed.data.business_hours || DEFAULT_WEEKLY_SCHEDULE;
  const openingHoursSummary =
    parsed.data.opening_hours?.trim() || formatWeeklyScheduleSummary(businessHours);

  const supabase = await createClient();
  const baseSlug = slugifyBranchName(parsed.data.slug?.trim() || parsed.data.name);

  let finalSlug = baseSlug;
  const { data: existingSlugs } = await supabase
    .from("branches")
    .select("slug")
    .ilike("slug", `${baseSlug}%`);

  if (existingSlugs && existingSlugs.some((row) => row.slug === baseSlug)) {
    let suffix = 2;
    while (existingSlugs.some((row) => row.slug === `${baseSlug}-${suffix}`)) {
      suffix += 1;
    }
    finalSlug = `${baseSlug}-${suffix}`;
  }

  const { data, error } = await supabase
    .from("branches")
    .insert({
      name: parsed.data.name.trim(),
      slug: finalSlug,
      address: parsed.data.address.trim(),
      phone: parsed.data.phone.trim(),
      opening_hours: openingHoursSummary,
      business_hours: businessHours,
      cnpj: parsed.data.cnpj?.trim() || "",
      ...(parsed.data.expense_checklist_time ? { expense_checklist_time: parsed.data.expense_checklist_time } : {}),
      active: parsed.data.active,
      is_matrix: false
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "branches",
    entityId: data.id,
    summary: `Cadastrou nova filial "${data.name}" (/u/${data.slug})`,
    request
  });

  return NextResponse.json({ branch: data }, { status: 201 });
}
