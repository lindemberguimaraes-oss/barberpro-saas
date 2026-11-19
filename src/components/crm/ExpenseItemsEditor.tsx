"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { QUICK_EXPENSE_PRESETS } from "@/lib/expenses";

export type PaymentMethodOption = "PIX" | "CARTAO_CREDITO" | "CARTAO_DEBITO" | "DINHEIRO";

export interface ExpenseDraft {
  key: string;
  category: string;
  description: string;
  amount: string; // texto digitado ("12,50")
  payment_method: PaymentMethodOption;
}

export const PAYMENT_LABELS: Record<string, string> = {
  PIX: "PIX",
  DINHEIRO: "Dinheiro",
  CARTAO_DEBITO: "Débito",
  CARTAO_CREDITO: "Crédito",
  CARTAO: "Cartão"
};

let seq = 0;
export function newDraft(preset?: { label: string; category: string }): ExpenseDraft {
  seq += 1;
  return {
    key: `d${Date.now()}-${seq}`,
    category: preset?.category || "Suprimentos",
    description: preset && preset.label !== "Outros" ? preset.label : "",
    amount: "",
    payment_method: "DINHEIRO"
  };
}

export function parseAmount(text: string): number {
  const clean = text.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export function draftsToItems(drafts: ExpenseDraft[]) {
  return drafts.map((d) => ({
    category: d.category,
    description: d.description.trim(),
    amount: parseAmount(d.amount),
    payment_method: d.payment_method
  }));
}

export function draftsAreValid(drafts: ExpenseDraft[]): boolean {
  return drafts.length > 0 && drafts.every((d) => d.description.trim().length >= 2 && parseAmount(d.amount) > 0);
}

/**
 * Editor de despesas variáveis: toque num atalho (Lâminas, Limpeza, Café...) para
 * adicionar uma linha já preenchida; só falta o valor.
 */
export default function ExpenseItemsEditor({
  drafts,
  onChange
}: {
  drafts: ExpenseDraft[];
  onChange: (drafts: ExpenseDraft[]) => void;
}) {
  const total = drafts.reduce((acc, d) => acc + parseAmount(d.amount), 0);
  const inputCls =
    "rounded-lg bg-ink-900 border border-line px-3 py-2.5 text-sm text-bone placeholder:text-gray-500 focus:outline-none focus:border-brass";

  function update(key: string, patch: Partial<ExpenseDraft>) {
    onChange(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs text-gray-400 mb-2">Toque para adicionar:</p>
        <div className="flex flex-wrap gap-2">
          {QUICK_EXPENSE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange([...drafts, newDraft(p)])}
              className="px-3 py-1.5 rounded-full border border-line bg-ink-900 text-xs text-gray-200 hover:border-brass hover:text-bone transition inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3 text-brass" /> {p.label}
            </button>
          ))}
        </div>
      </div>

      {drafts.length > 0 && (
        <ul className="space-y-2">
          {drafts.map((d) => (
            <li key={d.key} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_7rem_8rem_auto] gap-2 items-center">
              <input
                aria-label="Descrição"
                value={d.description}
                onChange={(e) => update(d.key, { description: e.target.value })}
                placeholder="O que foi comprado?"
                className={`${inputCls} col-span-2 sm:col-span-1 min-w-0`}
              />
              <input
                aria-label="Valor"
                inputMode="decimal"
                value={d.amount}
                onChange={(e) => update(d.key, { amount: e.target.value })}
                placeholder="R$ 0,00"
                className={`${inputCls} min-w-0 tabular-nums`}
              />
              <select
                aria-label="Forma de pagamento"
                value={d.payment_method}
                onChange={(e) => update(d.key, { payment_method: e.target.value as PaymentMethodOption })}
                className={`${inputCls} min-w-0`}
              >
                {(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO"] as PaymentMethodOption[]).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_LABELS[m]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onChange(drafts.filter((x) => x.key !== d.key))}
                aria-label="Remover"
                className="p-2.5 rounded-lg text-gray-400 hover:text-red-300 hover:bg-red-500/10 justify-self-end"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {drafts.length > 0 && (
        <div className="flex items-center justify-between text-sm border-t border-line pt-3">
          <span className="text-gray-400">
            {drafts.length} {drafts.length === 1 ? "item" : "itens"}
          </span>
          <span className="font-semibold text-bone tabular-nums">
            Total {total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          </span>
        </div>
      )}
    </div>
  );
}
