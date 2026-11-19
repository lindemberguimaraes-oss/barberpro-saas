"use client";

import AgendaClient from "@/components/crm/AgendaClient";
import { useCrmSession } from "@/components/crm/CrmSession";

export default function AgendaPage() {
  const { profile } = useCrmSession();
  return <AgendaClient userRole={profile.role} userBranchId={profile.branch_id ?? null} />;
}
