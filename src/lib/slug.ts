/**
 * Converts a branch display name into a clean lowercase URL slug (e.g. "Unidade Aldeota" -> "unidade-aldeota").
 */
export function slugifyBranchName(input: string): string {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "filial";
}
