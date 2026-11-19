"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  X
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { FIXED_EXPENSE_SUGGESTIONS } from "@/lib/expenses";
import ExpenseItemsEditor, {
  draftsAreValid,
  draftsToItems,
  PAYMENT_LABELS,
  parseAmount,
  type ExpenseDraft,
  type PaymentMethodOption
} from "@/components/crm/ExpenseItemsEditor";

interface FixedRow {
  id: string;
  name: string;
  category: string;
  amount: number;
  due_day: number;
  active: boolean;
  due_date: string;
  status: "PAGA" | "VENCIDA" | "VENCE_HOJE" | "A_VENCER" | "INATIVA";
  payment: { paid_amount: number; paid_on: string } | null;
}

interface Ledger {
  servicesNet: number;
  products: number;
  otherInflows: number;
  inflowsTotal: number;
  commissions: number;
  fixedPaid: number;
  variableExpenses: number;
  withdrawals: number;
  refunds: number;
  outflowsTotal: number;
  monthResult: number;
  fixedToPay: number;
  projectedResult: number;
}

interface Overview {
  branchId: string;
  branches: { id: string; name: string }[];
  today: string;
  month: string;
  monthEnd: string;
  setupRequired: boolean;
  ledger: Ledger | null;
  checklistTime: string;
  canManageFixed: boolean;
  fixed: FixedRow[];
  variable: { id: string; category: string; description: string; amount: number; payment_method: string; occurred_at: string }[];
  checks: { check_date: string; had_expense: boolean; expenses_total: number; note: string | null }[];
}

const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dmy = (iso: string) => iso.split("-").reverse().join("/");
const monthLabel = (refMonth: string) => {
  const [y, m] = refMonth.split("-").map(Number);
  const s = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, 1)));
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const shiftMonth = (refMonth: string, delta: number) => {
  const [y, m] = refMonth.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};

const STATUS_STYLE: Record<FixedRow["status"], { label: string; cls: string }> = {
  PAGA: { label: "Paga", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  VENCIDA: { label: "Vencida", cls: "bg-red-500/15 text-red-300 border-red-500/30" },
  VENCE_HOJE: { label: "Vence hoje", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  A_VENCER: { label: "A vencer", cls: "bg-ink-700 text-gray-300 border-line" },
  INATIVA: { label: "Pausada", cls: "bg-ink-700 text-gray-500 border-line" }
};

const card = "rounded-2xl border border-line bg-ink-800 p-5 sm:p-6";
const inputCls =
  "w-full rounded-lg bg-ink-900 border border-line px-3 py-2.5 text-sm text-bone placeholder:text-gray-500 focus:outline-none focus:border-brass";
const primary =
  "px-4 py-2.5 rounded-xl bg-brass text-ink-950 font-semibold text-sm hover:bg-brass-light disabled:opacity-50 inline-flex items-center justify-center gap-2 transition";

export default function ExpensesClient() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<string>("");
  const [month, setMonth] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (branchId) qs.set("branchId", branchId);
    if (month) qs.set("month", month);
    try {
      const res = await apiFetch(`/api/crm/expenses?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Falha ao carregar despesas.");
        return;
      }
      setError(null);
      setData(json as Overview);
      if (!branchId) setBranchId(json.branchId);
      if (!month) setMonth(String(json.month).slice(0, 7));
    } catch {
      setError("Não foi possível conectar à API.");
    } finally {
      setLoading(false);
    }
  }, [branchId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  function flash(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  }

  const totals = useMemo(() => {
    if (!data) return null;
    const active = data.fixed.filter((f) => f.active);
    return {
      fixedPlanned: active.reduce((a, f) => a + Number(f.amount), 0),
      fixedOpenCount: active.filter((f) => !f.payment).length,
      fixedOpenAmount: active.filter((f) => !f.payment).reduce((a, f) => a + Number(f.amount), 0),
      overdue: active.filter((f) => f.status === "VENCIDA").length,
      variable: data.variable.reduce((a, v) => a + Number(v.amount), 0)
    };
  }, [data]);

  if (error && !data) {
    return <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">{error}</div>;
  }
  if (!data || !totals) {
    return <div className="py-24 text-center text-sm text-gray-400">Carregando despesas...</div>;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold">Despesas</h2>
          <p className="text-sm text-gray-400 mt-1">
            Contas fixas do mês, compras do dia a dia e o checklist diário (aviso às {data.checklistTime}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.branches.length > 0 && (
            <select
              aria-label="Filial"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="rounded-lg bg-ink-900 border border-line px-3 py-2 text-sm"
            >
              {data.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <div className="inline-flex items-center rounded-lg border border-line bg-ink-900">
            <button type="button" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(data.month, -1))} className="p-2 hover:text-brass">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-sm min-w-[9.5rem] text-center">{monthLabel(data.month)}</span>
            <button type="button" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(data.month, 1))} className="p-2 hover:text-brass">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
        </div>
      </header>

      {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

      {data.setupRequired && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm">
          <p className="font-semibold text-amber-200">Ative as contas fixas e o checklist diário</p>
          <p className="text-amber-100/80 mt-1">
            O lançamento rápido de despesas já funciona. Para cadastrar contas fixas (aluguel, energia...) e ligar o
            aviso diário, rode no SQL Editor do Supabase, em duas consultas separadas e nesta ordem:{" "}
            <code className="text-amber-200">supabase/expenses_checklist_1_perfil.sql</code> e depois{" "}
            <code className="text-amber-200">supabase/expenses_checklist_2_tabelas.sql</code>.
          </p>
        </div>
      )}

      {data.ledger ? (
        <MonthLedger ledger={data.ledger} month={data.month} monthEnd={data.monthEnd} />
      ) : (
        <section className="grid grid-cols-2 lg:grid-cols-3 gap-3" aria-label="Despesas do mês">
          <Kpi label="Contas fixas do mês" value={brl(totals.fixedPlanned)} />
          <Kpi
            label="Contas em aberto"
            value={brl(totals.fixedOpenAmount)}
            hint={totals.overdue ? `${totals.overdue} vencida(s)` : undefined}
            tone={totals.overdue ? "bad" : undefined}
          />
          <Kpi label="Despesas do dia a dia" value={brl(totals.variable)} />
        </section>
      )}

      <div className="grid xl:grid-cols-[1.3fr_1fr] gap-6 items-start">
        <FixedExpensesCard data={data} onChanged={load} flash={flash} />
        <QuickExpenseCard data={data} onSaved={load} flash={flash} />
      </div>

      <div className="grid xl:grid-cols-[1.3fr_1fr] gap-6 items-start">
        <section className={card}>
          <h2 className="font-display text-xl font-semibold flex items-center gap-2">
            <Receipt className="w-5 h-5 text-brass" /> Despesas do dia a dia — {monthLabel(data.month)}
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            Compras e gastos variáveis. Pagamentos de contas fixas aparecem só na lista de contas fixas.
          </p>
          {data.variable.length === 0 ? (
            <p className="text-sm text-gray-400 mt-4">Nenhuma despesa variável lançada neste mês.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line">
              {data.variable.map((v) => (
                <li key={v.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{v.description}</p>
                    <p className="text-xs text-gray-400">
                      {dmy(v.occurred_at)} · {v.category} · {PAYMENT_LABELS[v.payment_method] || v.payment_method}
                    </p>
                  </div>
                  <span className="tabular-nums font-semibold shrink-0">{brl(v.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card}>
          <h2 className="font-display text-xl font-semibold flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-brass" /> Checklist diário
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            Aviso às {data.checklistTime} para gerente/recepção. Altere o horário em Filiais.
          </p>
          {data.checks.length === 0 ? (
            <p className="text-sm text-gray-400 mt-4">Ainda sem respostas.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {data.checks.map((c) => (
                <li key={c.check_date} className="flex items-center justify-between gap-3 text-sm rounded-lg bg-ink-900 px-3 py-2">
                  <span className="tabular-nums">{dmy(c.check_date)}</span>
                  <span className={c.had_expense ? "text-amber-300" : "text-emerald-300"}>
                    {c.had_expense ? `Despesas: ${brl(c.expenses_total)}` : "Sem despesas"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-5 right-5 z-50 rounded-xl border border-emerald-500/40 bg-ink-850 px-4 py-3 text-sm text-emerald-300 shadow-lift inline-flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {toast}
        </div>
      )}
    </div>
  );
}

/**
 * Resumo do mês no regime de caixa — mesmos números da tela Caixa com o mesmo período.
 * Entradas − Saídas = Resultado do mês; menos as contas fixas ainda em aberto = Saldo previsto.
 */
function MonthLedger({ ledger, month, monthEnd }: { ledger: Ledger; month: string; monthEnd: string }) {
  const Row = ({ label, value, sign, strong }: { label: string; value: number; sign?: "+" | "−"; strong?: boolean }) => (
    <div className={`flex items-center justify-between gap-3 py-1.5 ${strong ? "font-semibold" : "text-gray-300"}`}>
      <span className="text-sm">{label}</span>
      <span className="tabular-nums text-sm">
        {sign && value > 0 ? `${sign} ` : ""}
        {brl(value)}
      </span>
    </div>
  );
  const resultTone = ledger.monthResult >= 0 ? "text-emerald-300" : "text-red-300";
  const projectedTone = ledger.projectedResult >= 0 ? "text-emerald-300" : "text-red-300";

  return (
    <section className={card} aria-label="Resumo do mês">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">Resumo de {monthLabel(month)}</h2>
        <p className="text-xs text-gray-400">
          {dmy(month)} a {dmy(monthEnd)} · mesmos valores da tela Caixa nesse período
        </p>
      </div>

      <div className="mt-4 grid md:grid-cols-2 gap-x-10 gap-y-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-emerald-300/80 mb-1">Entradas</p>
          <Row label="Serviços (líquido de descontos)" value={ledger.servicesNet} />
          <Row label="Produtos vendidos (PDV)" value={ledger.products} />
          <Row label="Outras entradas" value={ledger.otherInflows} />
          <div className="border-t border-line mt-1">
            <Row label="Total de entradas" value={ledger.inflowsTotal} strong />
          </div>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-red-300/80 mb-1">Saídas</p>
          <Row label="Comissões dos barbeiros" value={ledger.commissions} />
          <Row label="Contas fixas pagas" value={ledger.fixedPaid} />
          <Row label="Despesas do dia a dia" value={ledger.variableExpenses} />
          {(ledger.withdrawals > 0 || ledger.refunds > 0) && (
            <Row label="Sangrias e estornos" value={ledger.withdrawals + ledger.refunds} />
          )}
          <div className="border-t border-line mt-1">
            <Row label="Total de saídas" value={ledger.outflowsTotal} strong />
          </div>
        </div>
      </div>

      <div className="mt-5 grid sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-ink-900 p-4">
          <p className="text-xs text-gray-400">Resultado do mês</p>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${resultTone}`}>{brl(ledger.monthResult)}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Entradas − saídas</p>
        </div>
        <div className="rounded-xl bg-ink-900 p-4">
          <p className="text-xs text-gray-400">Contas fixas ainda a pagar</p>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${ledger.fixedToPay > 0 ? "text-amber-300" : "text-bone"}`}>
            {brl(ledger.fixedToPay)}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">Previstas e não pagas neste mês</p>
        </div>
        <div className="rounded-xl bg-ink-900 p-4">
          <p className="text-xs text-gray-400">Saldo previsto</p>
          <p className={`text-xl font-semibold tabular-nums mt-1 ${projectedTone}`}>{brl(ledger.projectedResult)}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Resultado − contas a pagar</p>
        </div>
      </div>
    </section>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "bad" }) {
  return (
    <div className="rounded-2xl border border-line bg-ink-800 p-4">
      <p className="text-xs text-gray-400">{label}</p>
      <p className={`mt-1.5 text-xl font-semibold tabular-nums ${tone === "ok" ? "text-emerald-300" : tone === "bad" ? "text-red-300" : "text-bone"}`}>
        {value}
      </p>
      {hint && <p className="text-xs text-red-300 mt-0.5">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Contas fixas
// ---------------------------------------------------------------------------

function FixedExpensesCard({ data, onChanged, flash }: { data: Overview; onChanged: () => void; flash: (m: string) => void }) {
  const [paying, setPaying] = useState<FixedRow | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethodOption>("PIX");
  const [payDate, setPayDate] = useState(data.today);
  const [editing, setEditing] = useState<Partial<FixedRow> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function startNew() {
    setEditing({ name: "", amount: undefined, due_day: 10 });
    setErr(null);
  }

  function openPay(row: FixedRow) {
    setPaying(row);
    setPayAmount(String(row.amount).replace(".", ","));
    setPayMethod("PIX");
    setPayDate(data.today);
    setErr(null);
  }

  async function confirmPay() {
    if (!paying) return;
    const amount = parseAmount(payAmount);
    if (amount <= 0) return setErr("Informe o valor pago.");
    setBusy(true);
    setErr(null);
    const res = await apiFetch(`/api/crm/expenses/fixed/${paying.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month: data.month.slice(0, 7), amount, payment_method: payMethod, paid_on: payDate })
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(json.error || "Não foi possível registrar o pagamento.");
    flash(`${paying.name} marcada como paga e lançada no caixa.`);
    setPaying(null);
    onChanged();
  }

  async function saveFixed() {
    if (!editing) return;
    const amount = typeof editing.amount === "number" ? editing.amount : parseAmount(String(editing.amount || ""));
    if (!editing.name || editing.name.trim().length < 2) return setErr("Informe o nome da conta.");
    if (!editing.due_day || editing.due_day < 1 || editing.due_day > 31) return setErr("Dia de vencimento entre 1 e 31.");
    setBusy(true);
    setErr(null);
    const body = { name: editing.name.trim(), amount, due_day: Number(editing.due_day), category: "Contas fixas", branch_id: data.branchId };
    const res = editing.id
      ? await apiFetch(`/api/crm/expenses/fixed/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: body.name, amount: body.amount, due_day: body.due_day })
        })
      : await apiFetch("/api/crm/expenses/fixed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(json.error || "Não foi possível salvar.");
    flash(editing.id ? "Conta fixa atualizada." : "Conta fixa cadastrada.");
    setEditing(null);
    onChanged();
  }

  async function toggleActive(row: FixedRow) {
    await apiFetch(`/api/crm/expenses/fixed/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !row.active })
    });
    onChanged();
  }

  async function remove(row: FixedRow) {
    if (!window.confirm(`Remover a conta fixa "${row.name}"? Os pagamentos já lançados continuam no caixa.`)) return;
    await apiFetch(`/api/crm/expenses/fixed/${row.id}`, { method: "DELETE" });
    flash("Conta fixa removida.");
    onChanged();
  }

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-brass" /> Contas fixas — {monthLabel(data.month)}
        </h2>
        {data.canManageFixed && data.fixed.length > 0 && !editing && (
          <button
            type="button"
            onClick={startNew}
            disabled={data.setupRequired}
            className="px-3 py-2 rounded-lg bg-brass text-ink-950 font-semibold text-sm hover:bg-brass-light disabled:opacity-40 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Cadastrar conta fixa
          </button>
        )}
      </div>

      {err && !paying && !editing && <p className="mt-3 text-sm text-red-300">{err}</p>}

      {editing && (
        <div className="mt-4 rounded-xl border border-brass/40 bg-ink-900 p-4 space-y-3">
          <div className="grid sm:grid-cols-[1fr_8rem_6rem] gap-2">
            <input
              list="fixed-suggestions"
              aria-label="Nome da conta"
              value={editing.name || ""}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="Ex.: Aluguel"
              className={inputCls}
            />
            <datalist id="fixed-suggestions">
              {FIXED_EXPENSE_SUGGESTIONS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <input
              aria-label="Valor previsto"
              inputMode="decimal"
              value={editing.amount === undefined ? "" : String(editing.amount).replace(".", ",")}
              onChange={(e) => setEditing({ ...editing, amount: e.target.value as unknown as number })}
              placeholder="R$ 0,00"
              className={inputCls}
            />
            <input
              aria-label="Dia do vencimento"
              type="number"
              min={1}
              max={31}
              value={editing.due_day || ""}
              onChange={(e) => setEditing({ ...editing, due_day: Number(e.target.value) })}
              placeholder="Dia"
              className={inputCls}
            />
          </div>
          <p className="text-xs text-gray-400">Valor previsto (contas que variam, como luz, podem ser ajustadas na hora de pagar). Vencimento todo dia {editing.due_day || "—"}.</p>
          {err && <p className="text-sm text-red-300">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg text-sm text-gray-300 hover:bg-ink-800">
              Cancelar
            </button>
            <button type="button" disabled={busy} onClick={saveFixed} className={primary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Salvar
            </button>
          </div>
        </div>
      )}

      {data.fixed.length === 0 && !editing ? (
        <div className="mt-4 rounded-xl border border-dashed border-line p-5">
          <p className="font-medium">Nenhuma conta fixa cadastrada ainda.</p>
          <ol className="mt-3 space-y-1.5 text-sm text-gray-400 list-decimal list-inside">
            <li>Cadastre cada conta uma única vez: nome, valor previsto e dia do vencimento.</li>
            <li>Todo mês ela aparece aqui sozinha, com a situação (a vencer, vence hoje, vencida).</li>
            <li>Ao pagar, clique em &quot;Marcar como paga&quot;: o valor real sai do caixa na data do pagamento.</li>
          </ol>
          {data.canManageFixed ? (
            <button type="button" onClick={startNew} disabled={data.setupRequired} className={`${primary} mt-4`}>
              <Plus className="w-4 h-4" /> Cadastrar primeira conta fixa
            </button>
          ) : (
            <p className="text-sm text-gray-400 mt-4">O cadastro das contas fixas é feito pelo gerente.</p>
          )}
        </div>
      ) : data.fixed.length === 0 ? null : (
        <ul className="mt-4 divide-y divide-line">
          {data.fixed.map((f) => {
            const st = STATUS_STYLE[f.status];
            return (
              <li key={f.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`font-medium ${f.active ? "" : "text-gray-500"}`}>{f.name}</p>
                    <p className="text-xs text-gray-400">
                      Vence {dmy(f.due_date)} ·{" "}
                      {f.payment ? `Pago ${brl(f.payment.paid_amount)} em ${dmy(f.payment.paid_on)}` : `Previsto ${brl(f.amount)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${st.cls}`}>{st.label}</span>
                    {f.active && !f.payment && (
                      <button type="button" onClick={() => openPay(f)} className="px-3 py-1.5 rounded-lg bg-brass/15 text-brass text-xs font-semibold hover:bg-brass/25">
                        Marcar como paga
                      </button>
                    )}
                    {data.canManageFixed && (
                      <>
                        <button
                          type="button"
                          aria-label={`Editar ${f.name}`}
                          onClick={() => {
                            setEditing({ id: f.id, name: f.name, amount: Number(f.amount), due_day: f.due_day });
                            setErr(null);
                          }}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-bone hover:bg-ink-700"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleActive(f)}
                          className="px-2 py-1 rounded-lg text-[11px] text-gray-400 hover:text-bone hover:bg-ink-700"
                        >
                          {f.active ? "Pausar" : "Reativar"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remover ${f.name}`}
                          onClick={() => remove(f)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-300 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {paying?.id === f.id && (
                  <div className="mt-3 rounded-xl border border-brass/40 bg-ink-900 p-4 space-y-3">
                    <div className="grid sm:grid-cols-3 gap-2">
                      <label className="text-xs text-gray-400">
                        Valor pago
                        <input inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} mt-1`} />
                      </label>
                      <label className="text-xs text-gray-400">
                        Forma
                        <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethodOption)} className={`${inputCls} mt-1`}>
                          {(["PIX", "DINHEIRO", "CARTAO_DEBITO", "CARTAO_CREDITO"] as PaymentMethodOption[]).map((m) => (
                            <option key={m} value={m}>
                              {PAYMENT_LABELS[m]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs text-gray-400">
                        Pago em
                        <input type="date" value={payDate} max={data.today} onChange={(e) => setPayDate(e.target.value)} className={`${inputCls} mt-1`} />
                      </label>
                    </div>
                    {err && <p className="text-sm text-red-300">{err}</p>}
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setPaying(null)} className="px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-ink-800 inline-flex items-center gap-1">
                        <X className="w-4 h-4" /> Cancelar
                      </button>
                      <button type="button" disabled={busy} onClick={confirmPay} className={primary}>
                        {busy && <Loader2 className="w-4 h-4 animate-spin" />} Confirmar pagamento
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Lançamento rápido de variáveis
// ---------------------------------------------------------------------------

function QuickExpenseCard({ data, onSaved, flash }: { data: Overview; onSaved: () => void; flash: (m: string) => void }) {
  const [drafts, setDrafts] = useState<ExpenseDraft[]>([]);
  const [date, setDate] = useState(data.today);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (!draftsAreValid(drafts)) return setErr("Preencha a descrição e o valor de cada item.");
    setBusy(true);
    setErr(null);
    const res = await apiFetch("/api/crm/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branch_id: data.branchId, occurred_at: date, items: draftsToItems(drafts) })
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(json.error || "Não foi possível lançar.");
    flash(`${json.created} despesa(s) lançada(s) no caixa — ${brl(json.total)}.`);
    setDrafts([]);
    onSaved();
  }

  return (
    <section className={card}>
      <h2 className="font-display text-xl font-semibold flex items-center gap-2">
        <Receipt className="w-5 h-5 text-brass" /> Lançamento rápido
      </h2>
      <p className="text-xs text-gray-400 mt-1">Compras de suprimento e gastos do dia. Entram direto no caixa da filial.</p>
      <div className="mt-4 space-y-4">
        <ExpenseItemsEditor drafts={drafts} onChange={setDrafts} />
        {drafts.length > 0 && (
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="text-xs text-gray-400">
              Data
              <input type="date" value={date} max={data.today} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1 w-auto`} />
            </label>
            <button type="button" disabled={busy} onClick={save} className={primary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Lançar no caixa
            </button>
          </div>
        )}
        {err && <p className="text-sm text-red-300">{err}</p>}
      </div>
    </section>
  );
}
