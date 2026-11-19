"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Building2,
  Calendar,
  Download,
  Plus,
  Scissors,
  Trash2,
  Users,
  Wallet,
  X
} from "lucide-react";
import { summarizeFinancePeriod } from "@/lib/finance";
import { addDaysToDate, getSaoPauloNow } from "@/lib/time-slots";
import type {
  Appointment,
  Branch,
  CashMovement,
  CashMovementType,
  PaymentMethod,
  ProductSale,
  UserProfile,
  UserRole
} from "@/types/database";

interface FinanceiroClientProps {
  userRole: UserRole;
  userName: string;
  userBranchId: string | null;
}

const CATEGORY_SUGGESTIONS: Record<CashMovementType, string[]> = {
  DESPESA: ["Aluguel", "Energia / Água / Internet", "Compra de Insumos", "Manutenção", "Marketing", "Outros"],
  SANGRIA: ["Retirada de Caixa", "Depósito Bancário", "Adiantamento / Vale", "Outros"],
  ENTRADA: ["Suprimento / Troco Inicial", "Recebimento Avulso", "Outros"],
  ESTORNO: ["Estorno de Atendimento", "Devolução de Produto", "Ajuste de Caixa"]
};

const MOVEMENT_BADGES: Record<CashMovementType, string> = {
  ENTRADA: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  DESPESA: "bg-red-500/15 text-red-400 border-red-500/40",
  SANGRIA: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  ESTORNO: "bg-purple-500/15 text-purple-300 border-purple-500/40"
};

const PAYMENT_LABELS: Record<string, string> = {
  PIX: "PIX",
  CARTAO: "Cartão",
  CARTAO_CREDITO: "Cartão Crédito",
  CARTAO_DEBITO: "Cartão Débito",
  DINHEIRO: "Dinheiro",
  NAO_INFORMADO: "Não informado"
};

const spDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function saleToSpDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return spDateFmt.format(d);
}

export default function FinanceiroClient({
  userRole,
  userName,
  userBranchId
}: FinanceiroClientProps) {
  const isManager = userRole === "MASTER" || userRole === "ADMIN";
  const isMasterUser = userRole === "MASTER";
  const todaySP = getSaoPauloNow().date;

  const [preset, setPreset] = useState<"MONTH" | "TODAY" | "7D" | "ALL" | "CUSTOM">("MONTH");
  const [dateFrom, setDateFrom] = useState(`${todaySP.slice(0, 7)}-01`);
  const [dateTo, setDateTo] = useState(todaySP);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("ALL");

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [collaborators, setCollaborators] = useState<UserProfile[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [movType, setMovType] = useState<CashMovementType>("DESPESA");
  const [category, setCategory] = useState("Compra de Insumos");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PIX");
  const [occurredAt, setOccurredAt] = useState(todaySP);
  const [movBranchId, setMovBranchId] = useState<string>(userBranchId || "");

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  function applyPreset(next: "MONTH" | "TODAY" | "7D" | "ALL") {
    setPreset(next);
    if (next === "ALL") {
      setDateFrom("");
      setDateTo("");
    } else if (next === "TODAY") {
      setDateFrom(todaySP);
      setDateTo(todaySP);
    } else if (next === "7D") {
      setDateFrom(addDaysToDate(todaySP, -6));
      setDateTo(todaySP);
    } else if (next === "MONTH") {
      setDateFrom(`${todaySP.slice(0, 7)}-01`);
      setDateTo(todaySP);
    }
  }

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);
      if (isMasterUser && selectedBranchId !== "ALL") params.set("branchId", selectedBranchId);

      const res = await apiFetch(`/api/crm/financeiro?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || "Falha ao carregar dados financeiros.");
        return;
      }
      setAppointments(json.appointments || []);
      setSales(json.sales || []);
      setMovements(json.movements || []);
      setCollaborators(json.collaborators || []);
      setBranches(json.branches || []);
      if (!movBranchId && json.branches?.[0]?.id) {
        setMovBranchId(json.branches[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, isMasterUser, selectedBranchId, movBranchId]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const d = saleToSpDate(s.sold_at);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
  }, [sales, dateFrom, dateTo]);

  const summary = useMemo(
    () =>
      summarizeFinancePeriod({
        appointments,
        sales: filteredSales,
        movements,
        collaborators
      }),
    [appointments, filteredSales, movements, collaborators]
  );

  async function handleSaveMovement(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch("/api/crm/financeiro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch_id: isMasterUser ? movBranchId || null : userBranchId,
          movement_type: movType,
          category,
          description,
          amount: Number(amount),
          payment_method: paymentMethod,
          occurred_at: occurredAt
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Erro ao registrar movimentação.");
        return;
      }
      setModalOpen(false);
      setDescription("");
      setAmount("");
      notify("Movimentação registrada no livro caixa!");
      void loadFinance();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMovement(id: string) {
    if (!confirm("Remover este lançamento financeiro?")) return;
    const res = await apiFetch(`/api/crm/financeiro/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao remover lançamento.");
      return;
    }
    notify("Lançamento removido.");
    void loadFinance();
  }

  function handleExportCsv() {
    const lines = [
      "Secao;Nome/Descricao;Data/Categoria;Qtd/Forma;Valor Bruto;Desconto;Valor Liquido/Comissao",
      `RESUMO;Receita Liquida Servicos;${dateFrom || "inicio"}..${dateTo || "hoje"};${summary.completedCount} atend.;${summary.serviceGrossRevenue.toFixed(2)};${summary.serviceDiscounts.toFixed(2)};${summary.serviceNetRevenue.toFixed(2)}`,
      `RESUMO;Receita Produtos PDV;${dateFrom || "inicio"}..${dateTo || "hoje"};${filteredSales.length} vendas;;;${summary.productRevenue.toFixed(2)}`,
      `RESUMO;Comissoes da Equipe;${dateFrom || "inicio"}..${dateTo || "hoje"};;;;-${summary.commissionsTotal.toFixed(2)}`,
      `RESUMO;Despesas + Sangrias + Estornos;${dateFrom || "inicio"}..${dateTo || "hoje"};;;;-${(summary.expensesTotal + summary.withdrawalsTotal + summary.refundsTotal).toFixed(2)}`,
      `RESUMO;Saldo Liquido Caixa;${dateFrom || "inicio"}..${dateTo || "hoje"};;;;${summary.netCashBalance.toFixed(2)}`,
      ...summary.barberBreakdown.map(
        (b) =>
          `COMISSAO;${b.name};${b.commissionPct}%;${b.completedCount} atend.;${b.grossRevenue.toFixed(2)};${b.discountsTotal.toFixed(2)};${b.commissionTotal.toFixed(2)}`
      ),
      ...movements.map(
        (m) =>
          `CAIXA_${m.movement_type};"${m.description.replace(/"/g, '""')}";${m.occurred_at};${m.category} / ${m.payment_method};;;${Number(m.amount).toFixed(2)}`
      )
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `caixa-comissoes-${dateFrom || "geral"}-a-${dateTo || todaySP}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalOutflows = summary.expensesTotal + summary.withdrawalsTotal + summary.refundsTotal;

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-2xl text-xs font-bold">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-brass">
            {isManager ? "Caixa, Despesas & Comissões" : `Minhas Comissões & Produção — ${userName}`}
          </h1>
          <p className="text-sm text-gray-400">
            {isManager
              ? "Separação entre faturamento bruto, descontos, comissões da equipe, despesas e saldo líquido de caixa."
              : "Acompanhe seus atendimentos concluídos, descontos aplicados e o valor de comissão a receber."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2.5 rounded-xl bg-ink-800 border border-line hover:border-brass text-xs font-bold text-gray-200 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-brass" /> Exportar CSV
          </button>
          {isManager && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-brass hover:bg-brass-light text-ink-950 text-xs font-bold uppercase flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Lançar Despesa / Caixa
            </button>
          )}
        </div>
      </div>

      {/* Filtros de período e filial */}
      <div className="rounded-2xl border border-line bg-ink-800 p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-brass uppercase mr-1 inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> Período:
          </span>
          {(
            [
              { key: "TODAY", label: "Hoje" },
              { key: "7D", label: "Últimos 7 dias" },
              { key: "MONTH", label: "Este mês" },
              { key: "ALL", label: "Todo o período" }
            ] as const
          ).map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => applyPreset(btn.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                preset === btn.key
                  ? "bg-brass text-ink-950 border-brass"
                  : "bg-ink-900 text-gray-300 border-line hover:border-brass/50"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2 text-xs">
          <div>
            <label className="block text-[10px] uppercase text-gray-400 mb-1">De</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setPreset("CUSTOM");
                setDateFrom(e.target.value);
              }}
              className="rounded-xl bg-ink-900 border border-line px-2.5 py-1.5 text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase text-gray-400 mb-1">Até</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setPreset("CUSTOM");
                setDateTo(e.target.value);
              }}
              className="rounded-xl bg-ink-900 border border-line px-2.5 py-1.5 text-white"
            />
          </div>
          {isMasterUser && branches.length > 0 && (
            <div>
              <label className="block text-[10px] uppercase text-gray-400 mb-1 flex items-center gap-1">
                <Building2 className="w-3 h-3 text-brass" /> Filial
              </label>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="rounded-xl bg-ink-900 border border-line px-2.5 py-1.5 text-white"
              >
                <option value="ALL">Todas as filiais</option>
                {branches.map((br) => (
                  <option key={br.id} value={br.id}>
                    {br.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* KPIs Financeiros */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex justify-between text-[11px] text-gray-400 uppercase font-semibold">
            <span>Serviços (Líquido)</span>
            <Scissors className="w-4 h-4 text-brass" />
          </div>
          <div className="text-2xl font-extrabold text-brass mt-2">
            R$ {summary.serviceNetRevenue.toFixed(2)}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">
            {summary.completedCount} concluídos • Desc: R$ {summary.serviceDiscounts.toFixed(2)}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex justify-between text-[11px] text-gray-400 uppercase font-semibold">
            <span>Produtos (PDV)</span>
            <ArrowUpCircle className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-extrabold text-sky-400 mt-2">
            R$ {summary.productRevenue.toFixed(2)}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">{filteredSales.length} vendas no período</div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex justify-between text-[11px] text-gray-400 uppercase font-semibold">
            <span>Comissões</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-2">
            R$ {summary.commissionsTotal.toFixed(2)}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">Total a repassar</div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex justify-between text-[11px] text-gray-400 uppercase font-semibold">
            <span>Saídas / Despesas</span>
            <ArrowDownCircle className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl font-extrabold text-red-400 mt-2">
            R$ {totalOutflows.toFixed(2)}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">Despesas, sangrias e estornos</div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4 col-span-2 lg:col-span-1">
          <div className="flex justify-between text-[11px] text-gray-400 uppercase font-semibold">
            <span>Resultado Barbearia</span>
            <Wallet className="w-4 h-4 text-white" />
          </div>
          <div
            className={`text-2xl font-extrabold mt-2 ${
              summary.netCashBalance >= 0 ? "text-white" : "text-red-400"
            }`}
          >
            R$ {summary.netCashBalance.toFixed(2)}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">Após comissões e saídas</div>
        </div>
      </div>

      {/* Formas de pagamento recebidas */}
      {Object.keys(summary.paymentMethodTotals).length > 0 && (
        <div className="rounded-2xl border border-line bg-ink-800 p-4 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold uppercase text-brass">Recebimentos por Meio:</span>
          {Object.entries(summary.paymentMethodTotals).map(([method, total]) => (
            <span
              key={method}
              className="text-xs px-3 py-1 rounded-xl bg-ink-900 border border-line text-gray-200"
            >
              {PAYMENT_LABELS[method] || method}:{" "}
              <strong className="text-brass">R$ {total.toFixed(2)}</strong>
            </span>
          ))}
        </div>
      )}

      {/* Demonstrativo de Comissões por Profissional */}
      <div className="rounded-2xl border border-line bg-ink-800 overflow-hidden">
        <div className="p-4 border-b border-line flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-brass">
            Demonstrativo de Comissões por Profissional
          </h2>
          <span className="text-xs text-gray-400">Calculado sobre atendimentos CONCLUÍDOS</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-ink-850 text-gray-400 uppercase border-b border-line">
              <tr>
                <th className="p-3.5">Profissional</th>
                <th className="p-3.5">Atendimentos</th>
                <th className="p-3.5">Bruto</th>
                <th className="p-3.5">Descontos</th>
                <th className="p-3.5">Líquido</th>
                <th className="p-3.5">Comissão</th>
                <th className="p-3.5">Parte Barbearia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-5 text-center text-gray-400">
                    Calculando demonstrativo...
                  </td>
                </tr>
              ) : summary.barberBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-5 text-center text-gray-400">
                    Nenhum atendimento concluído neste período. Conclua atendimentos na Agenda informando o pagamento para gerar comissões.
                  </td>
                </tr>
              ) : (
                summary.barberBreakdown.map((b) => (
                  <tr key={b.collaboratorId} className="hover:bg-ink-850/50">
                    <td className="p-3.5 font-bold text-white">{b.name}</td>
                    <td className="p-3.5">{b.completedCount}</td>
                    <td className="p-3.5">R$ {b.grossRevenue.toFixed(2)}</td>
                    <td className="p-3.5 text-amber-400">- R$ {b.discountsTotal.toFixed(2)}</td>
                    <td className="p-3.5 font-semibold text-white">R$ {b.netRevenue.toFixed(2)}</td>
                    <td className="p-3.5 font-extrabold text-emerald-400">
                      R$ {b.commissionTotal.toFixed(2)} ({b.commissionPct}%)
                    </td>
                    <td className="p-3.5 font-semibold text-brass">
                      R$ {b.houseShare.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Livro Caixa (Movimentações manuais: Despesas, Sangrias, Suprimentos, Estornos) */}
      {isManager && (
        <div className="rounded-2xl border border-line bg-ink-800 overflow-hidden">
          <div className="p-4 border-b border-line flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-brass">
              Movimentações de Caixa (Despesas, Sangrias, Entradas & Estornos)
            </h2>
            <span className="text-xs text-gray-400">{movements.length} lançamento(s)</span>
          </div>
          {movements.length === 0 ? (
            <div className="p-6 text-center text-xs text-gray-400">
              Nenhuma movimentação manual lançada no período.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {movements.map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-ink-850/50"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${MOVEMENT_BADGES[m.movement_type]}`}
                      >
                        {m.movement_type}
                      </span>
                      <span className="text-[11px] font-semibold text-gray-300">{m.category}</span>
                      <span className="text-gray-500">•</span>
                      <span className="text-gray-400">
                        {m.occurred_at.split("-").reverse().join("/")} •{" "}
                        {PAYMENT_LABELS[m.payment_method] || m.payment_method}
                      </span>
                    </div>
                    <div className="text-white font-medium">{m.description}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`font-extrabold text-sm ${
                        m.movement_type === "ENTRADA" ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {m.movement_type === "ENTRADA" ? "+" : "-"} R$ {Number(m.amount).toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMovement(m.id)}
                      className="p-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/30"
                      title="Excluir lançamento"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal Lançamento Financeiro */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="font-display text-lg font-bold text-brass">
                Novo Lançamento de Caixa
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/15 text-red-400 text-xs">{errorMsg}</div>
            )}

            <form onSubmit={handleSaveMovement} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Tipo *</label>
                  <select
                    value={movType}
                    onChange={(e) => {
                      const next = e.target.value as CashMovementType;
                      setMovType(next);
                      setCategory(CATEGORY_SUGGESTIONS[next][0]);
                    }}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  >
                    <option value="DESPESA">DESPESA (Saída)</option>
                    <option value="SANGRIA">SANGRIA (Retirada)</option>
                    <option value="ENTRADA">ENTRADA (Suprimento)</option>
                    <option value="ESTORNO">ESTORNO (Devolução)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Categoria *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  >
                    {CATEGORY_SUGGESTIONS[movType].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Descrição *</label>
                <input
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex.: Compra de lâminas e álcool gel"
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-gray-400 mb-1">Valor (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Meio *</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-2.5 py-2 text-white"
                  >
                    <option value="DINHEIRO">Dinheiro</option>
                    <option value="PIX">PIX</option>
                    <option value="CARTAO_DEBITO">Débito</option>
                    <option value="CARTAO_CREDITO">Crédito</option>
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Data *</label>
                  <input
                    type="date"
                    required
                    value={occurredAt}
                    onChange={(e) => setOccurredAt(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-2.5 py-2 text-white"
                  />
                </div>
              </div>

              {isMasterUser && branches.length > 0 && (
                <div>
                  <label className="block text-gray-400 mb-1">Filial</label>
                  <select
                    value={movBranchId}
                    onChange={(e) => setMovBranchId(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  >
                    <option value="">Geral (Sem filial específica)</option>
                    {branches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-ink-900 border border-line"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-brass text-ink-950 font-bold"
                >
                  {saving ? "Salvando..." : "Salvar Lançamento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
