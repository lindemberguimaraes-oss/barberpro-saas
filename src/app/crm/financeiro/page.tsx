"use client";

import FinanceiroClient from "@/components/crm/FinanceiroClient";
import { useCrmSession } from "@/components/crm/CrmSession";

export default function FinanceiroPage() {
  const { profile } = useCrmSession();
  return (
    <FinanceiroClient
      userRole={profile.role}
      userName={profile.full_name}
      userBranchId={profile.branch_id ?? null}
    />
  );
}
