"use client";

import DashboardView from "@/components/crm/DashboardView";
import { PageError, PageLoading } from "@/components/crm/CrmSession";
import { usePageData } from "@/lib/use-page-data";
import type { Branch, NotificationLog, UserRole } from "@/types/database";

interface DashboardData {
  role: UserRole;
  userName: string;
  appointments: Array<{
    id: string;
    appointment_date: string;
    price_snapshot: number;
    discount_amount?: number;
    status: string;
    ai_risk_level: string;
    collaborator_id: string;
    branch_id: string | null;
  }>;
  sales: Array<{
    id: string;
    total_price: number;
    quantity: number;
    sold_by: string;
    branch_id: string | null;
    sold_at: string;
  }>;
  customersCount: number;
  logs: NotificationLog[];
  branches: Branch[];
}

export default function DashboardPage() {
  const state = usePageData<DashboardData>("/api/pages/dashboard");
  if (state.status === "loading") return <PageLoading />;
  if (state.status === "error") return <PageError message={state.message} />;

  const d = state.data;
  return (
    <DashboardView
      role={d.role}
      userName={d.userName}
      appointments={d.appointments}
      sales={d.sales}
      customersCount={d.customersCount}
      logs={d.logs}
      branches={d.branches}
    />
  );
}
