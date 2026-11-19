/**
 * Limpa o termo de busca antes de interpolá-lo em filtros PostgREST `.or()`.
 * Vírgulas e parênteses separam/agrupam condições no `.or()`, então um termo como
 * `a,id.neq.0` alteraria o filtro. Também remove curingas (% e *), aspas e barras.
 */
export function sanitizeSearchTerm(raw: string | null | undefined, maxLength = 80): string {
  if (!raw) return "";
  return raw
    .replace(/[,()%*"'\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}
