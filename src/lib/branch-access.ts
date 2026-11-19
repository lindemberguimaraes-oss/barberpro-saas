import type { UserProfile, UserRole } from "@/types/database";

export function isMasterRole(role: UserRole | string | undefined | null): boolean {
  return role === "MASTER";
}

/** Quem cuida do caixa do dia: dono, gerente ou recepcionista. */
export function isFrontDeskRole(role: UserRole | string | undefined | null): boolean {
  return role === "MASTER" || role === "ADMIN" || role === "RECEPCIONISTA";
}

export function isAdminOrMasterRole(role: UserRole | string | undefined | null): boolean {
  return role === "MASTER" || role === "ADMIN";
}

/**
 * Checks whether an authenticated staff profile is authorized to operate on targetBranchId.
 * MASTER accesses all branches; non-MASTER accesses global records (null) or strictly their own branch.
 */
export function canProfileAccessBranch(
  profile: Pick<UserProfile, "role" | "branch_id">,
  targetBranchId: string | null | undefined
): boolean {
  if (isMasterRole(profile.role)) return true;
  if (!targetBranchId) return true;
  return Boolean(profile.branch_id && profile.branch_id === targetBranchId);
}

/**
 * Resolves the effective target branch_id for write operations, rejecting explicit cross-branch attempts by non-MASTER users.
 */
export function resolveScopedBranchId(
  profile: Pick<UserProfile, "role" | "branch_id">,
  requestedBranchId: string | null | undefined
): { allowed: true; branchId: string | null } | { allowed: false } {
  if (isMasterRole(profile.role)) {
    return { allowed: true, branchId: requestedBranchId ?? null };
  }
  if (requestedBranchId && requestedBranchId !== profile.branch_id) {
    return { allowed: false };
  }
  return { allowed: true, branchId: profile.branch_id ?? null };
}
