"use client";

import FiliaisClient from "@/components/crm/FiliaisClient";
import { PageError, PageLoading } from "@/components/crm/CrmSession";
import { usePageData } from "@/lib/use-page-data";
import type { Branch, UserProfile } from "@/types/database";

interface FiliaisData {
  branches: Branch[];
  staff: Pick<UserProfile, "id" | "full_name" | "role" | "branch_id" | "active">[];
}

export default function FiliaisPage() {
  const state = usePageData<FiliaisData>("/api/pages/filiais");
  if (state.status === "loading") return <PageLoading />;
  if (state.status === "error") return <PageError message={state.message} />;

  return <FiliaisClient initialBranches={state.data.branches} staffSummary={state.data.staff} />;
}
