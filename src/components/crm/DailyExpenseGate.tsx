"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ClipboardCheck, Loader2, Receipt } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import ExpenseItemsEditor, {
  draftsAreValid,
  draftsToItems,
  newDraft,
  type ExpenseDraft
} from "@/components/crm/ExpenseItemsEditor";

interface PendingCheck {
  date: string;
  isToday: boolean;
  branchName: string;
}

const POLL_MS = 60_000;

function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
}

/**
 * Checklist diário de despesas (gerente / recepcionista).
 * No horário configurado da filial, cobre a tela inteira até alguém responder:
 * "não houve despesa" ou lançar as despesas do dia. Não tem botão de fechar.
 */
export default function DailyExpenseGate({ enabled }: { enabled: boolean }) {
  const [pending, setPending] = useState<PendingCheck | null>(null);
  const [mode, setMode] = useState<"ask" | "launch" | "none">("ask");
  const [drafts, setDrafts] = useState<ExpenseDraft[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const check = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await apiFetch("/api/crm/expenses/checklist", { cache: "no-store" });
      if (!res.ok) return; // falha de rede/permissão não pode travar o CRM
      const json = await res.json();
      setPending((prev) => {
        const next = (json.pending as PendingCheck | null) || null;
        if (next && (!prev || prev.date !== next.date)) {
          setMode("ask");
          setDrafts([]);
          setNote("");
          setError(null);
        }
        return next;
      });
    } catch {
      /* ignora: tenta de novo no próximo ciclo */
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void check();
    const id = window.setInterval(check, POLL_MS);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, check]);

  async function submit(hadExpense: boolean) {
    if (!pending) return;
    setError(null);
    if (hadExpense && !draftsAreValid(drafts)) {
      setError("Preencha a descrição e o valor de cada despesa.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/crm/expenses/checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: pending.date,
          had_expense: hadExpense,
          note: note.trim() || undefined,
          items: hadExpense ? draftsToItems(drafts) : []
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Não foi possível salvar. Tente novamente.");
        return;
      }
      setDone(
        hadExpense
          ? `Despesas lançadas no caixa${json.total ? ` (total ${Number(json.total).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})` : ""}.`
          : "Registrado: sem despesas no dia."
      );
      setPending(null);
      window.setTimeout(() => setDone(null), 3500);
      void check(); // pode haver outro dia pendente
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  if (done && !pending) {
    return (
      <div role="status" className="fixed bottom-5 right-5 z-[60] rounded-xl border border-emerald-500/40 bg-ink-850 px-4 py-3 text-sm text-emerald-300 shadow-lift inline-flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4" /> {done}
      </div>
    );
  }

  if (!pending) return null;

  const dayLabel = pending.isToday ? "hoje" : formatDay(pending.date);

  return (
    <div
      className="fixed inset-0 z-[60] bg-ink-950/90 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checklist-title"
      onKeyDown={(e) => e.key === "Escape" && e.preventDefault()}
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-line bg-ink-850 p-6 sm:p-7 shadow-lift">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-full bg-brass/15 text-brass grid place-items-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-brass">Checklist do caixa · {pending.branchName}</p>
            <h2 id="checklist-title" className="font-display text-2xl font-semibold mt-1 leading-tight">
              Teve alguma despesa {pending.isToday ? "hoje" : `em ${dayLabel}`}?
            </h2>
            <p className="text-sm text-gray-400 mt-1">
              Compras de suprimento, limpeza, café, manutenção… Responda para liberar o sistema.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {mode === "ask" && (
          <div className="mt-6 grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode("none")}
              className="rounded-2xl border border-line bg-ink-900 p-4 text-left hover:border-brass transition"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              <p className="font-semibold mt-2">Não, nenhuma despesa</p>
              <p className="text-xs text-gray-400 mt-0.5">Registrar o dia sem gastos</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("launch");
                if (drafts.length === 0) setDrafts([newDraft()]);
              }}
              className="rounded-2xl border border-brass/50 bg-brass/10 p-4 text-left hover:bg-brass/15 transition"
            >
              <Receipt className="w-5 h-5 text-brass" />
              <p className="font-semibold mt-2">Sim, lançar despesas</p>
              <p className="text-xs text-gray-400 mt-0.5">Entram direto no caixa da filial</p>
            </button>
          </div>
        )}

        {mode === "none" && (
          <div className="mt-6 space-y-4">
            <label className="block text-sm">
              <span className="text-gray-400">Observação (opcional)</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: estoque ainda suficiente"
                className="mt-1.5 w-full rounded-lg bg-ink-900 border border-line px-3 py-2.5 text-sm focus:outline-none focus:border-brass"
              />
            </label>
            <div className="flex flex-wrap gap-2 justify-end">
              <button type="button" onClick={() => setMode("ask")} className="px-4 py-2.5 rounded-xl text-sm text-gray-300 hover:bg-ink-800">
                Voltar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submit(false)}
                className="px-5 py-2.5 rounded-xl bg-brass text-ink-950 font-semibold text-sm hover:bg-brass-light disabled:opacity-50 inline-flex items-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Confirmar: sem despesas
              </button>
            </div>
          </div>
        )}

        {mode === "launch" && (
          <div className="mt-6 space-y-5">
            <ExpenseItemsEditor drafts={drafts} onChange={setDrafts} />
            <div className="flex flex-wrap gap-2 justify-end">
              <button type="button" onClick={() => setMode("ask")} className="px-4 py-2.5 rounded-xl text-sm text-gray-300 hover:bg-ink-800">
                Voltar
              </button>
              <button
                type="button"
                disabled={saving || drafts.length === 0}
                onClick={() => submit(true)}
                className="px-5 py-2.5 rounded-xl bg-brass text-ink-950 font-semibold text-sm hover:bg-brass-light disabled:opacity-50 inline-flex items-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Lançar e concluir
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
