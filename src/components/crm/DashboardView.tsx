"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CalendarCheck,
  DollarSign,
  Mail,
  ShoppingBag,
  Users
} from "lucide-react";
import { addDaysToDate, getSaoPauloNow } from "@/lib/time-slots";
import { calculateNetAppointmentTotal } from "@/lib/finance";
import type { Branch, NotificationLog, UserRole } from "@/types/database";

interface DashboardAppointmentItem {
  id: string;
  appointment_date: string;
  price_snapshot: number;
  discount_amount?: number;
  status: string;
  ai_risk_level: string;
  collaborator_id: string;
  branch_id: string | null;
}

interface DashboardSaleItem {
  id: string;
  total_price: number;
  quantity: number;
  sold_by: string;
  branch_id?: string | null;
  sold_at: string;
}

interface DashboardViewProps {
  role: UserRole;
  userName: string;
  appointments: DashboardAppointmentItem[];
  sales: DashboardSaleItem[];
  customersCount: number;
  logs: NotificationLog[];
  branches?: Branch[];
}

type DatePreset = "ALL" | "TODAY" | "7D" | "MONTH" | "CUSTOM";

const AI_FEATURE_WEIGHTS = [
  { name: "Confirmação Lembrete", peso: 30.7 },
  { name: "Antecedência (h)", peso: 12.3 },
  { name: "Taxa Faltas Hist.", peso: 11.3 },
  { name: "Fidelidade (Cortes)", peso: 10.0 },
  { name: "Valor Serviço", peso: 5.5 }
];

const spDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function toSaoPauloDate(isoOrDate: string): string {
  if (!isoOrDate) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return isoOrDate.slice(0, 10);
  return spDateFmt.format(parsed);
}

export default function DashboardView({
  role,
  userName,
  appointments,
  sales,
  customersCount,
  logs,
  branches = []
}: DashboardViewProps) {
  const todaySP = getSaoPauloNow().date;
  const monthStartSP = `${todaySP.slice(0, 7)}-01`;
  const sevenDaysAgoSP = addDaysToDate(todaySP, -6);

  const [preset, setPreset] = useState<DatePreset>("ALL");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("ALL");

  function applyPreset(nextPreset: DatePreset) {
    setPreset(nextPreset);
    if (nextPreset === "ALL") {
      setDateFrom("");
      setDateTo("");
    } else if (nextPreset === "TODAY") {
      setDateFrom(todaySP);
      setDateTo(todaySP);
    } else if (nextPreset === "7D") {
      setDateFrom(sevenDaysAgoSP);
      setDateTo(todaySP);
    } else if (nextPreset === "MONTH") {
      setDateFrom(monthStartSP);
      setDateTo(todaySP);
    }
  }

  function isWithinDateRange(dateStr: string): boolean {
    if (!dateFrom && !dateTo) return true;
    if (dateFrom && dateStr < dateFrom) return false;
    if (dateTo && dateStr > dateTo) return false;
    return true;
  }

  const filteredAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (selectedBranchId !== "ALL" && a.branch_id !== selectedBranchId) return false;
      return isWithinDateRange(a.appointment_date);
    });
  }, [appointments, selectedBranchId, dateFrom, dateTo]);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      if (selectedBranchId !== "ALL" && s.branch_id !== selectedBranchId) return false;
      return isWithinDateRange(toSaoPauloDate(s.sold_at));
    });
  }, [sales, selectedBranchId, dateFrom, dateTo]);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => isWithinDateRange(toSaoPauloDate(l.sent_at))).slice(0, 15);
  }, [logs, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const activeApps = filteredAppointments.filter((a) => a.status !== "CANCELADO");
    const concludedApps = filteredAppointments.filter((a) => a.status === "CONCLUIDO");
    const noShowApps = filteredAppointments.filter((a) => a.status === "NO_SHOW");

    const serviceRevenue = activeApps.reduce(
      (acc, a) => acc + calculateNetAppointmentTotal(a.price_snapshot, a.discount_amount || 0),
      0
    );
    const concludedRevenue = concludedApps.reduce(
      (acc, a) => acc + calculateNetAppointmentTotal(a.price_snapshot, a.discount_amount || 0),
      0
    );

    const productRevenue = filteredSales.reduce((acc, s) => acc + Number(s.total_price || 0), 0);
    const productsSoldQty = filteredSales.reduce((acc, s) => acc + Number(s.quantity || 0), 0);
    const highRiskCount = filteredAppointments.filter(
      (a) => a.ai_risk_level === "ALTO" && a.status !== "CANCELADO" && a.status !== "CONCLUIDO"
    ).length;

    const avgTicket =
      concludedApps.length > 0
        ? (concludedRevenue + productRevenue) / concludedApps.length
        : activeApps.length > 0
        ? serviceRevenue / activeApps.length
        : 0;

    const noShowRate =
      filteredAppointments.length > 0
        ? Math.round((noShowApps.length / filteredAppointments.length) * 100)
        : 0;

    return {
      appointmentsCount: filteredAppointments.length,
      concludedCount: concludedApps.length,
      serviceRevenue,
      productRevenue,
      productsSoldQty,
      highRiskCount,
      avgTicket,
      noShowRate,
      customersCount
    };
  }, [filteredAppointments, filteredSales, customersCount]);

  const revenueData = [
    { name: "Serviços (Agenda)", value: stats.serviceRevenue || 0 },
    { name: "Produtos (PDV)", value: stats.productRevenue || 0 }
  ];

  const periodLabel =
    dateFrom || dateTo
      ? `${dateFrom ? dateFrom.split("-").reverse().join("/") : "início"} até ${
          dateTo ? dateTo.split("-").reverse().join("/") : "hoje"
        }`
      : "Todo o período";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-brass">
            {role === "MASTER"
              ? "Dashboard Executivo (Master)"
              : role === "ADMIN"
              ? "Dashboard Gerencial (Filial)"
              : `Painel de ${userName}`}
          </h1>
          <p className="text-sm text-gray-400">
            {role === "MASTER" || role === "ADMIN"
              ? "Visão global de atendimentos, vendas de produtos, alertas de No-Show e notificações."
              : "Acompanhamento dos seus atendimentos, vendas registradas e alertas da IA."}
          </p>
        </div>
      </div>

      {/* Barra de Filtro por Data (e Filial para Master) */}
      <div className="rounded-2xl border border-line bg-ink-800 p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-brass uppercase tracking-wider mr-1 inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" /> Período:
          </span>
          {(
            [
              { key: "ALL", label: "Todo o período" },
              { key: "TODAY", label: "Hoje" },
              { key: "7D", label: "Últimos 7 dias" },
              { key: "MONTH", label: "Este mês" }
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

        <div className="flex flex-wrap items-end gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] uppercase text-gray-400 mb-1">Data inicial</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setPreset("CUSTOM");
                setDateFrom(e.target.value);
              }}
              className="rounded-xl bg-ink-900 border border-line px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase text-gray-400 mb-1">Data final</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setPreset("CUSTOM");
                setDateTo(e.target.value);
              }}
              className="rounded-xl bg-ink-900 border border-line px-2.5 py-1.5 text-xs text-white"
            />
          </div>

          {role === "MASTER" && branches.length > 0 && (
            <div>
              <label className="block text-[10px] uppercase text-gray-400 mb-1 flex items-center gap-1">
                <Building2 className="w-3 h-3 text-brass" /> Filial
              </label>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="rounded-xl bg-ink-900 border border-line px-2.5 py-1.5 text-xs text-white"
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

          {(dateFrom || dateTo || selectedBranchId !== "ALL") && (
            <button
              type="button"
              onClick={() => {
                applyPreset("ALL");
                setSelectedBranchId("ALL");
              }}
              className="px-3 py-1.5 rounded-xl bg-ink-900 border border-line text-gray-300 hover:border-red-400/50 hover:text-red-300 text-xs"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex items-center justify-between text-xs text-gray-400 uppercase font-semibold">
            <span>Agendamentos</span>
            <CalendarCheck className="w-4 h-4 text-brass" />
          </div>
          <div className="text-2xl font-extrabold mt-2">{stats.appointmentsCount}</div>
          <div className="text-xs text-gray-500 mt-1 truncate">
            {stats.concludedCount} concluídos • No-show {stats.noShowRate}%
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex items-center justify-between text-xs text-gray-400 uppercase font-semibold">
            <span>Receita Serviços</span>
            <DollarSign className="w-4 h-4 text-brass" />
          </div>
          <div className="text-2xl font-extrabold text-brass mt-2">
            R$ {stats.serviceRevenue.toFixed(0)}
          </div>
          <div className="text-xs text-gray-500 mt-1">{periodLabel}</div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex items-center justify-between text-xs text-gray-400 uppercase font-semibold">
            <span>Produtos (PDV)</span>
            <ShoppingBag className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-extrabold text-sky-400 mt-2">
            R$ {stats.productRevenue.toFixed(0)}
          </div>
          <div className="text-xs text-gray-500 mt-1">{stats.productsSoldQty} un. vendidas</div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex items-center justify-between text-xs text-gray-400 uppercase font-semibold">
            <span>Ticket Médio</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-2">
            R$ {stats.avgTicket.toFixed(0)}
          </div>
          <div className="text-xs text-gray-500 mt-1">Por atendimento</div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex items-center justify-between text-xs text-gray-400 uppercase font-semibold">
            <span>Risco No-Show</span>
            <AlertTriangle className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl font-extrabold text-red-400 mt-2">{stats.highRiskCount}</div>
          <div className="text-xs text-red-400/80 mt-1">Alertas altos (IA)</div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-4">
          <div className="flex items-center justify-between text-xs text-gray-400 uppercase font-semibold">
            <span>Clientes CRM</span>
            <Users className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-extrabold text-purple-400 mt-2">{stats.customersCount}</div>
          <div className="text-xs text-gray-500 mt-1">Base cadastrada</div>
        </div>
      </div>

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-line bg-ink-800 p-5">
          <h2 className="font-display text-base font-bold text-brass mb-3">
            Receita: Serviços vs Produtos Vendidos
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={revenueData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={4}
                >
                  <Cell fill="#C9A46A" />
                  <Cell fill="#38bdf8" />
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: "#14171D", borderColor: "#2B3039", fontSize: "12px" }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-ink-800 p-5">
          <h2 className="font-display text-base font-bold text-brass mb-3">
            Peso das Variáveis (IA Previsão de No-Show)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={AI_FEATURE_WEIGHTS} layout="vertical" margin={{ left: 20 }}>
                <XAxis type="number" stroke="#9ca3af" fontSize={11} />
                <YAxis type="category" dataKey="name" stroke="#d1d5db" fontSize={11} width={130} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#14171D", borderColor: "#2B3039", fontSize: "12px" }}
                />
                <Bar dataKey="peso" fill="#C9A46A" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Logs de E-mail */}
      <div className="rounded-2xl border border-line bg-ink-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-brass flex items-center gap-2">
            <Mail className="w-4 h-4" /> Auditoria de E-mails de Confirmação
          </h2>
          <span className="text-[11px] text-gray-500">{periodLabel}</span>
        </div>
        {filteredLogs.length === 0 ? (
          <p className="text-xs text-gray-400">
            Nenhum disparo de e-mail registrado para o período selecionado.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {filteredLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-ink-850 border border-line"
              >
                <div>
                  <strong className="text-brass">{log.recipient_email}</strong> — {log.subject}
                  {log.error_message && (
                    <span className="block text-red-400 mt-0.5">{log.error_message}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-bold ${
                      log.status === "SENT"
                        ? "bg-emerald-500/20 text-emerald-400"
                        : "bg-red-500/20 text-red-400"
                    }`}
                  >
                    {log.status}
                  </span>
                  <span className="text-gray-500">
                    {new Date(log.sent_at).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo"
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
