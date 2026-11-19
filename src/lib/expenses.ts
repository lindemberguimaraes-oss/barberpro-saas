// Regras de despesas fixas, lançamento rápido e checklist diário (sem dependências de React/Supabase).

/** Atalhos do lançamento rápido de despesas variáveis (suprimentos do dia a dia). */
export const QUICK_EXPENSE_PRESETS: { label: string; category: string }[] = [
  { label: "Lâminas e navalhas", category: "Suprimentos" },
  { label: "Toalhas / descartáveis", category: "Suprimentos" },
  { label: "Produtos de limpeza", category: "Limpeza" },
  { label: "Café, água e copos", category: "Copa" },
  { label: "Produtos para uso", category: "Suprimentos" },
  { label: "Manutenção", category: "Manutenção" },
  { label: "Transporte / entrega", category: "Logística" },
  { label: "Outros", category: "Outros" }
];

export const FIXED_EXPENSE_SUGGESTIONS = [
  "Aluguel",
  "Energia",
  "Água",
  "Internet",
  "Contador",
  "Sistema / software",
  "Condomínio",
  "Pró-labore"
];

/** "2026-11-19" → "2026-11-01" (mês de referência das contas fixas). */
export function refMonthOf(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

/** Último dia do mês "YYYY-MM-01". */
export function lastDayOfMonth(refMonth: string): number {
  const [y, m] = refMonth.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Data de vencimento no mês (dia 31 vira o último dia em meses curtos). */
export function dueDateFor(refMonth: string, dueDay: number): string {
  const day = Math.min(dueDay, lastDayOfMonth(refMonth));
  return `${refMonth.slice(0, 8)}${String(day).padStart(2, "0")}`;
}

export type FixedExpenseStatus = "PAGA" | "VENCIDA" | "VENCE_HOJE" | "A_VENCER";

export function fixedExpenseStatus(opts: {
  paid: boolean;
  today: string;
  dueDate: string;
}): FixedExpenseStatus {
  if (opts.paid) return "PAGA";
  if (opts.dueDate < opts.today) return "VENCIDA";
  if (opts.dueDate === opts.today) return "VENCE_HOJE";
  return "A_VENCER";
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Qual dia o checklist de despesas está esperando resposta (ou null).
 *
 * - Hoje: só depois do horário configurado da filial.
 * - Ontem: se ficou sem resposta e a filial já usa o checklist (evita cobrar o passado
 *   no primeiro dia da funcionalidade).
 * - Dias em que a filial não abre são ignorados.
 * Retorna o dia mais antigo pendente.
 */
export function pendingChecklistDate(opts: {
  today: string;
  nowTime: string; // "HH:MM"
  checkTime: string; // "HH:MM" ou "HH:MM:SS"
  answeredDates: Set<string>;
  /** Data da primeira resposta da filial (null = nunca respondeu). Não cobra dias anteriores ao início do uso. */
  firstAnsweredDate: string | null;
  isOpenOn: (isoDate: string) => boolean;
}): string | null {
  const candidates: string[] = [];
  const yesterday = addDays(opts.today, -1);
  if (opts.firstAnsweredDate && opts.firstAnsweredDate <= yesterday && opts.isOpenOn(yesterday)) {
    candidates.push(yesterday);
  }
  if (opts.nowTime >= opts.checkTime.slice(0, 5) && opts.isOpenOn(opts.today)) candidates.push(opts.today);
  return candidates.find((d) => !opts.answeredDates.has(d)) ?? null;
}
