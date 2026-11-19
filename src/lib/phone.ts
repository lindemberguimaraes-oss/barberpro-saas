/**
 * Telefone brasileiro em formato único, usado ao salvar e ao procurar clientes.
 * Assim "85988887777", "+55 85 98888-7777" e "(85) 98888-7777" são o mesmo cliente.
 * Mantém a mesma regra da função SQL public.format_br_phone (supabase/customer_dedupe.sql).
 */
export function phoneDigits(raw: string | null | undefined): string {
  let digits = (raw || "").replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    digits = digits.slice(2);
  }
  return digits;
}

export function canonicalBrazilPhone(raw: string | null | undefined): string {
  const d = phoneDigits(raw);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return (raw || "").trim();
}

export function normalizeEmail(raw: string | null | undefined): string {
  return (raw || "").trim().toLowerCase();
}
