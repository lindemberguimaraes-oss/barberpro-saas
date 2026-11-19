import { NextResponse } from "next/server";
import { canProfileAccessBranch, isAdminOrMasterRole, isFrontDeskRole, isMasterRole } from "@/lib/branch-access";
import { createClient } from "@/lib/supabase/server";
import type { UserProfile, UserRole } from "@/types/database";

export type AuthCheckResult =
  | { ok: true; profile: UserProfile }
  | { ok: false; response: NextResponse };

export function isMaster(role: UserRole | string | undefined | null): boolean {
  return isMasterRole(role);
}

export function isAdminOrMaster(role: UserRole | string | undefined | null): boolean {
  return isAdminOrMasterRole(role);
}

export async function getAuthenticatedProfile(): Promise<UserProfile | null> {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("users_profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.active) return null;
  return profile as UserProfile;
}

export async function requireStaff(): Promise<AuthCheckResult> {
  const profile = await getAuthenticatedProfile();
  if (!profile) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Não autenticado ou usuário inativo." }, { status: 401 })
    };
  }
  return { ok: true, profile };
}

/** Dono, gerente ou recepcionista (operação do caixa do dia). */
export async function requireFrontDesk(): Promise<AuthCheckResult> {
  const staffCheck = await requireStaff();
  if (!staffCheck.ok) return staffCheck;
  if (!isFrontDeskRole(staffCheck.profile.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Acesso restrito a Gerente, Recepcionista ou Master." },
        { status: 403 }
      )
    };
  }
  return staffCheck;
}

export async function requireAdmin(): Promise<AuthCheckResult> {
  const staffCheck = await requireStaff();
  if (!staffCheck.ok) return staffCheck;

  if (!isAdminOrMaster(staffCheck.profile.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Acesso restrito a Gerentes (Admin) ou Master." },
        { status: 403 }
      )
    };
  }
  return staffCheck;
}

export async function requireMaster(): Promise<AuthCheckResult> {
  const staffCheck = await requireStaff();
  if (!staffCheck.ok) return staffCheck;

  if (!isMaster(staffCheck.profile.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Acesso restrito ao proprietário MASTER." },
        { status: 403 }
      )
    };
  }
  return staffCheck;
}

/**
 * Retorna o branch_id do usuário autenticado (null se MASTER ou sem filial).
 * Útil para queries e validações server-side.
 */
export async function getUserBranchId(): Promise<string | null> {
  const profile = await getAuthenticatedProfile();
  if (!profile) return null;
  if (isMaster(profile.role)) return null;
  return profile.branch_id ?? null;
}

/**
 * Verifica se o usuário autenticado pode acessar dados de uma filial específica.
 * MASTER = true; ADMIN/COLABORADOR = própria filial ou registro global (null).
 */
export async function canAccessBranch(targetBranchId: string | null): Promise<boolean> {
  const profile = await getAuthenticatedProfile();
  if (!profile) return false;
  return canProfileAccessBranch(profile, targetBranchId);
}
