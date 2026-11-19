import type { UserRole } from "@/types/database";

/**
 * Quem pode abrir cada tela do CRM (menu, layout e middleware usam a mesma regra).
 * As APIs continuam validando o papel em todas as rotas.
 */
export const CRM_ACCESS: { prefix: string; roles: UserRole[] }[] = [
  { prefix: "/crm/dashboard", roles: ["MASTER", "ADMIN", "COLABORADOR"] },
  { prefix: "/crm/agenda", roles: ["MASTER", "ADMIN", "COLABORADOR", "RECEPCIONISTA"] },
  { prefix: "/crm/clientes", roles: ["MASTER", "ADMIN", "COLABORADOR", "RECEPCIONISTA"] },
  { prefix: "/crm/pdv", roles: ["MASTER", "ADMIN", "COLABORADOR", "RECEPCIONISTA"] },
  { prefix: "/crm/despesas", roles: ["MASTER", "ADMIN", "RECEPCIONISTA"] },
  // Caixa: recepção entra só na aba Despesas (a página escolhe as abas por papel).
  { prefix: "/crm/financeiro", roles: ["MASTER", "ADMIN", "COLABORADOR", "RECEPCIONISTA"] },
  { prefix: "/crm/barbearias", roles: ["MASTER"] },
  { prefix: "/crm/filiais", roles: ["MASTER"] },
  { prefix: "/crm/interessados", roles: ["MASTER"] },
  { prefix: "/crm/campanhas", roles: ["MASTER", "ADMIN"] },
  { prefix: "/crm/cms", roles: ["MASTER", "ADMIN"] },
  { prefix: "/crm/equipe", roles: ["MASTER", "ADMIN"] }
];

export function canOpenCrmPath(role: UserRole | string | undefined | null, pathname: string): boolean {
  const rule = CRM_ACCESS.find((r) => pathname.startsWith(r.prefix));
  if (!rule) return true;
  return Boolean(role && rule.roles.includes(role as UserRole));
}

/** Tela inicial de cada perfil. */
export function crmHomeFor(role: UserRole | string | undefined | null): string {
  return role === "RECEPCIONISTA" ? "/crm/agenda" : "/crm/dashboard";
}

/** Para onde mandar quem abriu uma tela sem permissão (ou null se pode abrir). */
export function crmForbiddenRedirect(role: UserRole | string | undefined | null, pathname: string): string | null {
  if (canOpenCrmPath(role, pathname)) return null;
  const home = crmHomeFor(role);
  return pathname.startsWith(home) ? "/crm/agenda?error=forbidden" : `${home}?error=forbidden`;
}
