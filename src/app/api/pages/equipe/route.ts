import { NextResponse } from "next/server";
import { isMaster, requireAdmin } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const supabase = await createClient();
  let colQuery = supabase
    .from("users_profiles")
    .select("*")
    .order("created_at", { ascending: true });

  if (!isMaster(auth.profile.role) && auth.profile.branch_id) {
    colQuery = colQuery.or(`branch_id.eq.${auth.profile.branch_id},branch_id.is.null`);
  }

  const [{ data: collaborators }, { data: branches }, { data: auditLogs }] = await Promise.all([
    colQuery,
    supabase
      .from("branches")
      .select("*")
      .order("is_matrix", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(150)
  ]);

  return NextResponse.json({
    collaborators: collaborators || [],
    branches: branches || [],
    auditLogs: auditLogs || [],
    currentUserId: auth.profile.id,
    currentUserRole: auth.profile.role,
    currentUserBranchId: auth.profile.branch_id ?? null
  });
}
