import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearchTerm } from "@/lib/search";
import { canonicalBrazilPhone, normalizeEmail, phoneDigits as toPhoneDigits } from "@/lib/phone";
import { logAuditEvent } from "@/lib/audit";

const customerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().min(8),
  notes_preferences: z.string().optional()
});

export async function GET(request: NextRequest) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const q = sanitizeSearchTerm(searchParams.get("q"));

  const supabase = await createClient();
  let query = supabase.from("customers").select("*").order("created_at", { ascending: false });

  if (q) {
    query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ customers: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = customerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, { status: 400 });
  }

  const cleanName = parsed.data.name.trim();
  const cleanEmail = normalizeEmail(parsed.data.email) || null;
  const cleanPhone = canonicalBrazilPhone(parsed.data.phone);
  const phoneDigits = toPhoneDigits(cleanPhone);

  const supabase = await createClient();

  if (cleanEmail) {
    const { data: dupEmail } = await supabase
      .from("customers")
      .select("id, name")
      .ilike("email", cleanEmail)
      .maybeSingle();
    if (dupEmail) {
      return NextResponse.json(
        { error: `Já existe um cliente com este e-mail: "${dupEmail.name}".` },
        { status: 409 }
      );
    }
  }

  if (phoneDigits.length >= 8) {
    const { data: allPhones } = await supabase.from("customers").select("id, name, phone");
    const dupPhone = (allPhones || []).find(
      (c) => c.phone && toPhoneDigits(c.phone) === phoneDigits
    );
    if (dupPhone) {
      return NextResponse.json(
        { error: `Já existe um cliente com este telefone: "${dupPhone.name}".` },
        { status: 409 }
      );
    }
  }

  const { data, error } = await supabase
    .from("customers")
    .insert({
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      notes_preferences: parsed.data.notes_preferences || null
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    supabase,
    actor: auth.profile,
    action: "CREATE",
    entity: "customers",
    entityId: data.id,
    summary: `Cadastrou cliente "${data.name}" (${data.phone})`,
    request,
  });

  return NextResponse.json({ customer: data }, { status: 201 });
}
