import { NextResponse } from "next/server";
import { isAdminOrMaster, isMaster, requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;
  const profile = auth.profile;

  const supabase = await createClient();

  let appQuery = supabase
    .from("appointments")
    .select("id, appointment_date, price_snapshot, discount_amount, status, ai_risk_level, collaborator_id, branch_id")
    .order("appointment_date", { ascending: false });

  const isManager = isAdminOrMaster(profile.role);

  if (!isManager && !profile.can_view_all_schedules) {
    appQuery = appQuery.eq("collaborator_id", profile.id);
  } else if (profile.role === "ADMIN" && profile.branch_id) {
    appQuery = appQuery.eq("branch_id", profile.branch_id);
  }

  let salesQuery = supabase
    .from("product_sales")
    .select("id, total_price, quantity, sold_by, branch_id, sold_at")
    .order("sold_at", { ascending: false });
  if (!isManager) {
    salesQuery = salesQuery.eq("sold_by", profile.id);
  } else if (profile.role === "ADMIN" && profile.branch_id) {
    salesQuery = salesQuery.eq("branch_id", profile.branch_id);
  }

  const [
    { data: appointments },
    { data: sales },
    { count: customersCount },
    { data: logs },
    { data: branches }
  ] = await Promise.all([
    appQuery,
    salesQuery,
    supabase.from("customers").select("*", { count: "exact", head: true }),
    supabase
      .from("notification_logs")
      .select("*")
      .order("sent_at", { ascending: false })
      .limit(100),
    isMaster(profile.role)
      ? supabase
          .from("branches")
          .select("*")
          .order("is_matrix", { ascending: false })
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [] })
  ]);

  return NextResponse.json({
    role: profile.role,
    userName: profile.full_name,
    appointments: appointments || [],
    sales: sales || [],
    customersCount: customersCount || 0,
    logs: logs || [],
    branches: branches || []
  });
}
