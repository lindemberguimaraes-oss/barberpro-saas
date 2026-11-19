"use client";

import CmsClient from "@/components/crm/CmsClient";
import { PageError, PageLoading } from "@/components/crm/CrmSession";
import { usePageData } from "@/lib/use-page-data";
import type {
  BarbershopSettings,
  Branch,
  EmailConfigPublicView,
  ProductItem,
  ServiceItem,
  UserRole
} from "@/types/database";

interface CmsData {
  settingsList: BarbershopSettings[];
  branches: Branch[];
  services: ServiceItem[];
  products: ProductItem[];
  emailConfig: EmailConfigPublicView;
  currentUserRole: UserRole;
  currentUserBranchId: string | null;
}

export default function CmsPage() {
  const state = usePageData<CmsData>("/api/pages/cms");
  if (state.status === "loading") return <PageLoading />;
  if (state.status === "error") return <PageError message={state.message} />;

  const d = state.data;
  return (
    <CmsClient
      initialSettingsList={d.settingsList}
      initialBranches={d.branches}
      initialServices={d.services}
      initialProducts={d.products}
      initialEmailConfig={d.emailConfig}
      currentUserRole={d.currentUserRole}
      currentUserBranchId={d.currentUserBranchId}
    />
  );
}
