import type { UserProfile } from "@/types/database";
import { isMasterRole } from "@/lib/branch-access";

export const PAYMENT_METHODS = ["PIX", "CARTAO", "CARTAO_CREDITO", "CARTAO_DEBITO", "DINHEIRO"] as const;

/**
 * Filial em que a despesa/checklist é operada.
 * Dono (MASTER) escolhe a filial; gerente e recepcionista sempre usam a própria.
 */
export function resolveOperatingBranch(
  profile: Pick<UserProfile, "role" | "branch_id">,
  requestedBranchId: string | null | undefined
): { ok: true; branchId: string } | { ok: false; error: string; status: 400 | 403 } {
  if (isMasterRole(profile.role)) {
    if (!requestedBranchId) return { ok: false, error: "Escolha a filial.", status: 400 };
    return { ok: true, branchId: requestedBranchId };
  }
  if (!profile.branch_id) {
    return { ok: false, error: "Seu usuário não está vinculado a uma filial.", status: 403 };
  }
  if (requestedBranchId && requestedBranchId !== profile.branch_id) {
    return { ok: false, error: "Sem permissão para outra filial.", status: 403 };
  }
  return { ok: true, branchId: profile.branch_id };
}

/** Mensagem amigável quando a migração SQL ainda não foi aplicada no Supabase. */
export function migrationHint(message: string | undefined): string {
  if (message && /relation .* does not exist|could not find the table|schema cache/i.test(message)) {
    return "Recurso de despesas ainda não ativado no banco: rode supabase/expenses_checklist_1_perfil.sql e depois expenses_checklist_2_tabelas.sql no Supabase.";
  }
  return message || "Erro ao acessar o banco.";
}
