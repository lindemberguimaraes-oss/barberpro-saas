import { NextResponse } from "next/server";
import { requireMaster } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireMaster();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  const [{ data: branches }, { data: staff }] = await Promise.all([
    supabase
      .from("branches")
      .select("*")
      .order("is_matrix", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase.from("users_profiles").select("id, full_name, role, branch_id, active")
  ]);

  return NextResponse.json({ branches: branches || [], staff: staff || [] });
}
