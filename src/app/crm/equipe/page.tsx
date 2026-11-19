"use client";

import EquipeClient from "@/components/crm/EquipeClient";
import { PageError, PageLoading } from "@/components/crm/CrmSession";
import { usePageData } from "@/lib/use-page-data";
import type { AuditLog, Branch, UserProfile, UserRole } from "@/types/database";

interface EquipeData {
  collaborators: UserProfile[];
  branches: Branch[];
  auditLogs: AuditLog[];
  currentUserId: string;
  currentUserRole: UserRole;
  currentUserBranchId: string | null;
}

export default function EquipePage() {
  const state = usePageData<EquipeData>("/api/pages/equipe");
  if (state.status === "loading") return <PageLoading />;
  if (state.status === "error") return <PageError message={state.message} />;

  const d = state.data;
  return (
    <EquipeClient
      initialCollaborators={d.collaborators}
      initialBranches={d.branches}
      initialAuditLogs={d.auditLogs}
      currentUserId={d.currentUserId}
      currentUserRole={d.currentUserRole}
      currentUserBranchId={d.currentUserBranchId}
    />
  );
}
