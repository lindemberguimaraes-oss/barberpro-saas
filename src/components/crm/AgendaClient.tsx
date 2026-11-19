"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  Mail,
  Search,
  ShoppingBag,
  Trash2,
  X
} from "lucide-react";
import ManualBookingModal from "@/components/crm/ManualBookingModal";
import { calculateCommissionAmount, calculateNetAppointmentTotal } from "@/lib/finance";
import { addDaysToDate, DEFAULT_TIME_SLOTS, getSaoPauloNow, type TimeSlotOption } from "@/lib/time-slots";
import type {
  Appointment,
  AppointmentStatus,
  Customer,
  PaymentMethod,
  ProductItem,
  ServiceItem,
  UserProfile,
  UserRole
} from "@/types/database";

const STATUS_OPTIONS: AppointmentStatus[] = [
  "PENDENTE",
  "CONFIRMADO",
  "EM_ATENDIMENTO",
  "CONCLUIDO",
  "NO_SHOW",
  "CANCELADO"
];

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: "PIX", label: "PIX" },
  { value: "CARTAO_CREDITO", label: "Cartão de Crédito" },
  { value: "CARTAO_DEBITO", label: "Cartão de Débito" },
  { value: "DINHEIRO", label: "Dinheiro" }
];

interface AgendaClientProps {
  userRole: UserRole;
  userBranchId: string | null;
}

export default function AgendaClient({ userRole, userBranchId }: AgendaClientProps) {
  const canDelete = userRole === "MASTER" || userRole === "ADMIN";
  const todaySP = getSaoPauloNow().date;
  const tomorrowSP = addDaysToDate(todaySP, 1);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [barbers, setBarbers] = useState<UserProfile[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  const [dateFilter, setDateFilter] = useState("");
  const [barberFilter, setBarberFilter] = useState("ALL");
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  // Checkout modal state (pagamento, desconto, produto extra opcional)
  const [completeModalTarget, setCompleteModalTarget] = useState<Appointment | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod>("PIX");
  const [discountInput, setDiscountInput] = useState<string>("0");
  const [extraProductId, setExtraProductId] = useState<string>("");
  const [extraProductQty, setExtraProductQty] = useState<number>(1);
  const [completing, setCompleting] = useState(false);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("10:00");
  const [rescheduleBarberId, setRescheduleBarberId] = useState("");
  const [rescheduleNotes, setRescheduleNotes] = useState("");
  const [rescheduleBusySet, setRescheduleBusySet] = useState<Set<string>>(new Set());
  const [rescheduling, setRescheduling] = useState(false);

  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);

  function notify(msg: string, error = false) {
    setToast({ msg, error });
    setTimeout(() => setToast(null), 4500);
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFilter) params.set("date", dateFilter);
      if (barberFilter !== "ALL") params.set("barberId", barberFilter);
      if (riskFilter !== "ALL") params.set("risk", riskFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);

      const [agRes, barbRes, servRes, prodRes, custRes] = await Promise.all([
        apiFetch(`/api/crm/appointments?${params.toString()}`),
        apiFetch("/api/admin/collaborators"),
        apiFetch("/api/admin/services"),
        apiFetch("/api/admin/products"),
        apiFetch("/api/crm/customers")
      ]);

      const [agJson, barbJson, servJson, prodJson, custJson] = await Promise.all([
        agRes.json(),
        barbRes.json(),
        servRes.json(),
        prodRes.json(),
        custRes.json()
      ]);

      setAppointments(agJson.appointments || []);
      // Só quem atende cliente: recepcionista (ou quem foi marcado como "não atende") fica fora da agenda.
      setBarbers(
        (barbJson.collaborators || []).filter(
          (b: UserProfile) => b.active && b.role !== "RECEPCIONISTA" && b.takes_appointments !== false
        )
      );
      setServices((servJson.services || []).filter((s: ServiceItem) => s.active));
      setProducts((prodJson.products || []).filter((p: ProductItem) => p.active && p.stock_qty > 0));
      setCustomers(custJson.customers || []);
    } finally {
      setLoading(false);
    }
  }, [dateFilter, barberFilter, riskFilter, statusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleBarberId || !rescheduleDate) return;
    let cancelled = false;
    async function loadBusy() {
      try {
        const params = new URLSearchParams({
          barberId: rescheduleBarberId,
          date: rescheduleDate,
          serviceId: rescheduleTarget?.service_id || ""
        });
        const res = await apiFetch(`/api/public/availability?${params.toString()}`, {
          cache: "no-store"
        });
        const json = await res.json();
        if (cancelled || !res.ok) return;
        const slots = (json.slots || []) as TimeSlotOption[];
        const busy = new Set(slots.filter((s) => s.status === "occupied").map((s) => s.time));
        if (
          rescheduleDate === rescheduleTarget?.appointment_date &&
          rescheduleBarberId === rescheduleTarget?.collaborator_id
        ) {
          busy.delete(rescheduleTarget.start_time.slice(0, 5));
        }
        setRescheduleBusySet(busy);
      } catch {
        // Silent fallback
      }
    }
    void loadBusy();
    return () => {
      cancelled = true;
    };
  }, [rescheduleTarget, rescheduleBarberId, rescheduleDate]);

  const displayedAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return appointments;
    return appointments.filter(
      (a) =>
        a.customer?.name?.toLowerCase().includes(q) ||
        a.customer?.phone?.toLowerCase().includes(q) ||
        a.protocol_code.toLowerCase().includes(q)
    );
  }, [appointments, searchQuery]);

  async function updateStatus(appointment: Appointment, status: AppointmentStatus) {
    if (status === "CONCLUIDO") {
      setSelectedPayment((appointment.payment_method as PaymentMethod) || "PIX");
      setDiscountInput(String(appointment.discount_amount ?? 0));
      setExtraProductId("");
      setExtraProductQty(1);
      setCompleteModalTarget(appointment);
      return;
    }

    const res = await apiFetch(`/api/crm/appointments/${appointment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao atualizar status.", true);
      return;
    }
    notify(`Status atualizado para ${status}.`);
    void loadAll();
  }

  function openRescheduleModal(appointment: Appointment) {
    setRescheduleTarget(appointment);
    setRescheduleDate(appointment.appointment_date);
    setRescheduleTime(appointment.start_time.slice(0, 5));
    setRescheduleBarberId(appointment.collaborator_id);
    setRescheduleNotes(appointment.notes || "");
  }

  async function handleConfirmReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setRescheduling(true);
    try {
      const res = await apiFetch(`/api/crm/appointments/${rescheduleTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_date: rescheduleDate,
          start_time: rescheduleTime,
          collaborator_id: rescheduleBarberId,
          notes: rescheduleNotes || null
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || "Não foi possível remarcar.", true);
        return;
      }
      setRescheduleTarget(null);
      notify("Atendimento remarcado com sucesso!");
      void loadAll();
    } finally {
      setRescheduling(false);
    }
  }

  async function handleConfirmCompletion(e: React.FormEvent) {
    e.preventDefault();
    if (!completeModalTarget) return;
    setCompleting(true);
    try {
      const discountVal = Math.max(0, Number(discountInput) || 0);
      const res = await apiFetch(`/api/crm/appointments/${completeModalTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "CONCLUIDO",
          payment_method: selectedPayment,
          discount_amount: discountVal
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || "Erro ao concluir atendimento.", true);
        return;
      }

      let productSaleNote = "";
      if (extraProductId) {
        const saleRes = await apiFetch("/api/crm/sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: extraProductId,
            customerId: completeModalTarget.customer_id,
            branchId: completeModalTarget.branch_id ?? userBranchId,
            quantity: extraProductQty,
            paymentMethod: selectedPayment
          })
        });
        if (!saleRes.ok) {
          const saleJson = await saleRes.json();
          productSaleNote = ` (Obs: venda do produto falhou: ${saleJson.error || "erro"})`;
        } else {
          productSaleNote = " + produto lançado no PDV/estoque!";
        }
      }

      setCompleteModalTarget(null);
      if (json.receiptEmailResult?.sent) {
        notify(`Atendimento concluído! Recibo enviado por e-mail${productSaleNote}`);
      } else {
        notify(`Atendimento concluído e comissão registrada${productSaleNote}`);
      }
      void loadAll();
    } finally {
      setCompleting(false);
    }
  }

  async function deleteAppointment(id: string) {
    if (!confirm("Deseja remover este agendamento?")) return;
    const res = await apiFetch(`/api/crm/appointments/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || "Erro ao excluir agendamento.", true);
      return;
    }
    notify("Agendamento removido.");
    void loadAll();
  }

  const checkoutNetService = completeModalTarget
    ? calculateNetAppointmentTotal(Number(completeModalTarget.price_snapshot), Number(discountInput) || 0)
    : 0;
  const checkoutCommissionPct = Number(completeModalTarget?.collaborator?.commission_pct ?? 50);
  const checkoutCommissionPreview = calculateCommissionAmount(
    checkoutNetService,
    checkoutCommissionPct
  );
  const selectedExtraProduct = products.find((p) => p.id === extraProductId);
  const checkoutGrandTotal =
    checkoutNetService +
    (selectedExtraProduct ? Number(selectedExtraProduct.price) * extraProductQty : 0);

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl text-xs font-bold ${
            toast.error ? "bg-red-600 text-white" : "bg-emerald-600 text-white"
          }`}
        >
          {toast.msg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-brass">
            Agenda, Remarcações & Comanda
          </h1>
          <p className="text-sm text-gray-400">
            Confirme atendimentos, remarque horários, aplique descontos, adicione produtos e envie o recibo automático.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-brass text-ink-950 font-bold text-xs uppercase flex items-center gap-2"
        >
          <CalendarPlus className="w-4 h-4" /> Agendamento Manual
        </button>
      </div>

      {/* Filtros */}
      <div className="rounded-2xl border border-line bg-ink-800 p-4 space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          <button
            type="button"
            onClick={() => setDateFilter(todaySP)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
              dateFilter === todaySP
                ? "bg-brass text-ink-950 border-brass"
                : "bg-ink-900 text-gray-300 border-line"
            }`}
          >
            Hoje ({todaySP.split("-").reverse().slice(0, 2).join("/")})
          </button>
          <button
            type="button"
            onClick={() => setDateFilter(tomorrowSP)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
              dateFilter === tomorrowSP
                ? "bg-brass text-ink-950 border-brass"
                : "bg-ink-900 text-gray-300 border-line"
            }`}
          >
            Amanhã
          </button>
          <button
            type="button"
            onClick={() => setDateFilter("")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
              dateFilter === ""
                ? "bg-brass text-ink-950 border-brass"
                : "bg-ink-900 text-gray-300 border-line"
            }`}
          >
            Todas as datas
          </button>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar cliente, telefone ou #protocolo..."
              className="w-full rounded-xl bg-ink-900 border border-line pl-8 pr-3 py-1.5 text-xs text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 items-center">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl bg-ink-900 border border-line px-3 py-1.5 text-xs text-white"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl bg-ink-900 border border-line px-3 py-1.5 text-xs text-white"
          >
            <option value="ALL">Todos os Status</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <select
            value={barberFilter}
            onChange={(e) => setBarberFilter(e.target.value)}
            className="rounded-xl bg-ink-900 border border-line px-3 py-1.5 text-xs text-white"
          >
            <option value="ALL">Todos os Profissionais</option>
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.full_name}
              </option>
            ))}
          </select>
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="rounded-xl bg-ink-900 border border-line px-3 py-1.5 text-xs text-white"
          >
            <option value="ALL">Todos os Riscos (IA)</option>
            <option value="ALTO">Alto Risco</option>
            <option value="MEDIO">Médio Risco</option>
            <option value="BAIXO">Baixo Risco</option>
          </select>
          {(dateFilter || barberFilter !== "ALL" || riskFilter !== "ALL" || statusFilter !== "ALL" || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setDateFilter("");
                setBarberFilter("ALL");
                setRiskFilter("ALL");
                setStatusFilter("ALL");
                setSearchQuery("");
              }}
              className="text-xs text-gray-400 hover:text-white underline ml-auto"
            >
              Limpar Filtros
            </button>
          )}
        </div>
      </div>

      {/* Lista */}
      {loading ? (
        <p className="text-sm text-gray-400">Carregando agenda...</p>
      ) : displayedAppointments.length === 0 ? (
        <div className="rounded-2xl border border-line bg-ink-800 p-8 text-center text-sm text-gray-400">
          Nenhum agendamento encontrado para os filtros aplicados.
        </div>
      ) : (
        <div className="space-y-3">
          {displayedAppointments.map((a) => {
            const pct = Math.round(Number(a.ai_noshow_score || 0) * 100);
            const badgeClass =
              a.ai_risk_level === "ALTO"
                ? "bg-red-500/20 text-red-400 border-red-500/50"
                : a.ai_risk_level === "MEDIO"
                ? "bg-yellow-500/20 text-yellow-400 border-yellow-500/40"
                : "bg-emerald-500/20 text-emerald-400 border-emerald-500/40";
            const netPaid = calculateNetAppointmentTotal(
              Number(a.price_snapshot),
              Number(a.discount_amount || 0)
            );

            return (
              <div
                key={a.id}
                className="rounded-2xl border border-line bg-ink-800 p-4 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm sm:text-base">
                      {a.appointment_date.split("-").reverse().join("/")} • {a.start_time.slice(0, 5)} —{" "}
                      {a.customer?.name || "Cliente"}
                    </span>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badgeClass}`}>
                      Risco {a.ai_risk_level} ({pct}%)
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-ink-900 border border-line text-gray-400">
                      {a.origin} • #{a.protocol_code}
                    </span>
                    {a.payment_method && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-semibold">
                        Pago: {a.payment_method}
                      </span>
                    )}
                    {a.receipt_email_sent && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30 font-semibold inline-flex items-center gap-1">
                        <Mail className="w-3 h-3" /> Recibo enviado
                      </span>
                    )}
                    {a.campaign?.code && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-brass/15 text-brass border border-brass/30 font-semibold">
                        Cupom {a.campaign.code}
                        {a.traffic_source === "instagram" ? " · Instagram" : a.traffic_source === "email" ? " · E-mail" : ""}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-400">
                    Serviço: <strong className="text-gray-200">{a.service?.name}</strong> (
                    <span className="text-brass font-semibold">R$ {netPaid.toFixed(2)}</span>
                    {Number(a.discount_amount || 0) > 0 && (
                      <span className="text-amber-300"> desc. R$ {Number(a.discount_amount).toFixed(2)}</span>
                    )}
                    ) • Barbeiro: <strong className="text-gray-200">{a.collaborator?.full_name}</strong>
                    {a.commission_amount !== null && a.commission_amount !== undefined && (
                      <span className="text-emerald-400">
                        {" "}
                        • Comissão: R$ {Number(a.commission_amount).toFixed(2)}
                      </span>
                    )}{" "}
                    • E-mail: <span className="text-gray-300">{a.customer?.email || "Não informado"}</span>
                  </div>
                  {a.notes && <div className="text-xs italic text-gray-500">Obs: {a.notes}</div>}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                  {a.status !== "CONCLUIDO" && a.status !== "CANCELADO" && (
                    <>
                      <button
                        type="button"
                        onClick={() => updateStatus(a, "CONCLUIDO")}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Concluir & Comanda
                      </button>
                      <button
                        type="button"
                        onClick={() => openRescheduleModal(a)}
                        className="px-2.5 py-2 rounded-xl bg-ink-900 border border-line hover:border-brass text-gray-200 text-xs font-bold flex items-center gap-1 transition"
                        title="Remarcar data, hora ou profissional"
                      >
                        <CalendarClock className="w-3.5 h-3.5 text-brass" /> Remarcar
                      </button>
                    </>
                  )}

                  <select
                    value={a.status}
                    onChange={(e) => updateStatus(a, e.target.value as AppointmentStatus)}
                    className="rounded-xl bg-ink-900 border border-line px-3 py-2 text-xs font-semibold text-white"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => deleteAppointment(a.id)}
                      className="p-2 rounded-xl bg-red-500/15 text-red-400 hover:bg-red-500/30"
                      title="Excluir (Admin/Master)"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Checkout / Comanda + Desconto + Produto + Recibo */}
      {completeModalTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="font-display text-lg font-bold text-brass flex items-center gap-2">
                <CreditCard className="w-5 h-5" /> Concluir Comanda & Recibo
              </h3>
              <button type="button" onClick={() => setCompleteModalTarget(null)}>
                <X className="w-5 h-5 text-gray-400 hover:text-white" />
              </button>
            </div>

            <div className="rounded-xl bg-ink-850 border border-line p-3.5 text-xs space-y-1">
              <div>
                <span className="text-gray-400">Cliente:</span>{" "}
                <strong>{completeModalTarget.customer?.name}</strong>
              </div>
              <div>
                <span className="text-gray-400">Serviço:</span>{" "}
                <strong>{completeModalTarget.service?.name}</strong> (R${" "}
                {Number(completeModalTarget.price_snapshot).toFixed(2)})
              </div>
              <div>
                <span className="text-gray-400">Profissional:</span>{" "}
                <strong>{completeModalTarget.collaborator?.full_name}</strong> ({checkoutCommissionPct}% comissão)
              </div>
            </div>

            <form onSubmit={handleConfirmCompletion} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">Desconto (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={Number(completeModalTarget.price_snapshot)}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div className="rounded-xl bg-ink-900 border border-line p-2.5 flex flex-col justify-center">
                  <span className="text-[10px] text-gray-400">Comissão Barbeiro</span>
                  <strong className="text-emerald-400 text-sm">
                    R$ {checkoutCommissionPreview.toFixed(2)}
                  </strong>
                </div>
              </div>

              {products.length > 0 && (
                <div className="rounded-xl border border-line bg-ink-850 p-3 space-y-2">
                  <label className="block text-gray-300 font-semibold flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5 text-brass" /> Adicionar Produto na Comanda (opcional)
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={extraProductId}
                      onChange={(e) => setExtraProductId(e.target.value)}
                      className="flex-1 rounded-xl bg-ink-900 border border-line px-2.5 py-2 text-white"
                    >
                      <option value="">Nenhum produto extra</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (R$ {Number(p.price).toFixed(2)} • Est: {p.stock_qty})
                        </option>
                      ))}
                    </select>
                    {extraProductId && (
                      <input
                        type="number"
                        min={1}
                        max={selectedExtraProduct?.stock_qty || 1}
                        value={extraProductQty}
                        onChange={(e) => setExtraProductQty(Number(e.target.value))}
                        className="w-16 rounded-xl bg-ink-900 border border-line px-2 py-2 text-white text-center"
                      />
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-gray-300 font-semibold mb-2">
                  Forma de Pagamento *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSelectedPayment(opt.value)}
                      className={`py-2.5 px-3 rounded-xl font-bold border text-center transition ${
                        selectedPayment === opt.value
                          ? "bg-brass text-ink-950 border-brass"
                          : "bg-ink-900 text-gray-300 border-line hover:border-brass"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-ink-900 border border-brass/40 p-3 flex justify-between items-center text-sm font-bold">
                <span>Total Líquido a Receber:</span>
                <span className="text-brass">R$ {checkoutGrandTotal.toFixed(2)}</span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCompleteModalTarget(null)}
                  className="px-4 py-2 rounded-xl bg-ink-900 border border-line"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={completing}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  {completing ? "Finalizando..." : "Confirmar & Enviar Recibo"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Remarcação */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="font-display text-lg font-bold text-brass flex items-center gap-2">
                <CalendarClock className="w-5 h-5" /> Remarcar Atendimento
              </h3>
              <button type="button" onClick={() => setRescheduleTarget(null)}>
                <X className="w-5 h-5 text-gray-400 hover:text-white" />
              </button>
            </div>

            <form onSubmit={handleConfirmReschedule} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 font-semibold mb-1">Profissional *</label>
                <select
                  value={rescheduleBarberId}
                  onChange={(e) => setRescheduleBarberId(e.target.value)}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                >
                  {barbers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 font-semibold mb-1">Nova Data *</label>
                  <input
                    type="date"
                    required
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 font-semibold mb-1">Novo Horário *</label>
                  <select
                    value={rescheduleTime}
                    onChange={(e) => setRescheduleTime(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  >
                    {DEFAULT_TIME_SLOTS.map((slot) => {
                      const busy = rescheduleBusySet.has(slot);
                      return (
                        <option key={slot} value={slot} disabled={busy}>
                          {slot} {busy ? "(Ocupado)" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-400 font-semibold mb-1">Observações</label>
                <input
                  value={rescheduleNotes}
                  onChange={(e) => setRescheduleNotes(e.target.value)}
                  placeholder="Motivo ou observação da remarcação"
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 rounded-xl bg-ink-900 border border-line"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={rescheduling}
                  className="px-5 py-2 rounded-xl bg-brass text-ink-950 font-bold"
                >
                  {rescheduling ? "Remarcando..." : "Salvar Novo Horário"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ManualBookingModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => void loadAll()}
        customers={customers}
        barbers={barbers}
        services={services}
      />
    </div>
  );
}
