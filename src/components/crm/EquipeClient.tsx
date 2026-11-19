"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useState } from "react";
import {
  Building2,
  Clock,
  Crown,
  Edit3,
  History,
  Monitor,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import ImageUploader from "@/components/crm/ImageUploader";
import ScheduleEditor from "@/components/crm/ScheduleEditor";
import { formatWeeklyScheduleSummary } from "@/lib/time-slots";
import type { AuditLog, Branch, UserProfile, UserRole, WeeklySchedule } from "@/types/database";

interface EquipeClientProps {
  initialCollaborators: UserProfile[];
  initialBranches?: Branch[];
  initialAuditLogs?: AuditLog[];
  currentUserId: string;
  currentUserRole: UserRole;
  currentUserBranchId?: string | null;
}

const ENTITY_LABELS: Record<string, string> = {
  appointments: "Agenda",
  customers: "Clientes",
  product_sales: "PDV / Vendas",
  barbershop_settings: "Site & Config",
  barbershop_email_config: "E-mail SMTP",
  services: "Serviços",
  products: "Produtos",
  collaborators: "Equipe",
  branches: "Filiais",
  auth: "Login / Acesso",
};

const ACTION_BADGE_CLASSES: Record<string, string> = {
  CREATE: "bg-emerald-500/15 text-emerald-400 border-emerald-500/40",
  UPDATE: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  DELETE: "bg-red-500/15 text-red-400 border-red-500/40",
  SALE: "bg-purple-500/15 text-purple-300 border-purple-500/40",
  LOGIN: "bg-sky-500/15 text-sky-300 border-sky-500/40",
};

const ACTION_LABELS: Record<string, string> = {
  CREATE: "CRIAÇÃO",
  UPDATE: "EDIÇÃO",
  DELETE: "EXCLUSÃO",
  SALE: "VENDA",
  LOGIN: "ACESSO",
};

function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "Nenhum acesso registrado";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Data inválida";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function isMobileDevice(device: string | null | undefined): boolean {
  if (!device) return false;
  return /iPhone|iPad|Android/i.test(device);
}

export default function EquipeClient({
  initialCollaborators,
  initialBranches = [],
  initialAuditLogs = [],
  currentUserId,
  currentUserRole,
  currentUserBranchId = null,
}: EquipeClientProps) {
  const isMasterUser = currentUserRole === "MASTER";
  const defaultBranchId = initialBranches[0]?.id || "";

  const [activeTab, setActiveTab] = useState<"team" | "logs">("team");
  const [collaborators, setCollaborators] = useState<UserProfile[]>(initialCollaborators);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(initialAuditLogs);
  const [logsLoading, setLogsLoading] = useState(false);
  const [filterEntity, setFilterEntity] = useState("ALL");
  const [filterActorId, setFilterActorId] = useState("ALL");
  const [filterQuery, setFilterQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<UserProfile | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("COLABORADOR");
  const [branchId, setBranchId] = useState<string>(currentUserBranchId || defaultBranchId);
  const [canViewAll, setCanViewAll] = useState(false);
  const [commissionPct, setCommissionPct] = useState(50);
  const [specialty, setSpecialty] = useState("Corte & Barba");
  const [chairNumber, setChairNumber] = useState(1);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [workSchedule, setWorkSchedule] = useState<WeeklySchedule | null>(null);

  function openCreateModal(presetRole: "ADMIN" | "COLABORADOR" | "RECEPCIONISTA" = "COLABORADOR") {
    setEditingMember(null);
    setFullName("");
    setEmail("");
    setPassword("");
    setRole(presetRole);
    setBranchId(isMasterUser ? defaultBranchId : currentUserBranchId || defaultBranchId);
    setCanViewAll(presetRole === "ADMIN" || presetRole === "RECEPCIONISTA");
    setCommissionPct(presetRole === "RECEPCIONISTA" ? 0 : 50);
    setSpecialty(
      presetRole === "ADMIN" ? "Gerência & Atendimento" : presetRole === "RECEPCIONISTA" ? "Recepção & Caixa" : "Corte & Barba"
    );
    setChairNumber(1);
    setAvatarUrl("");
    setWorkSchedule(null);
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openEditModal(member: UserProfile) {
    setEditingMember(member);
    setFullName(member.full_name);
    setEmail(member.email);
    setPassword("");
    setRole(member.role);
    setBranchId(member.branch_id || "");
    setCanViewAll(member.can_view_all_schedules);
    setCommissionPct(member.commission_pct);
    setSpecialty(member.specialty || "Corte & Barba");
    setChairNumber(member.chair_number || 1);
    setAvatarUrl(member.avatar_url || "");
    setWorkSchedule(member.work_schedule || null);
    setErrorMsg(null);
    setModalOpen(true);
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      if (editingMember) {
        const res = await apiFetch(`/api/admin/collaborators/${editingMember.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: fullName,
            ...(isMasterUser && editingMember.role !== "MASTER"
              ? { role: role === "MASTER" ? "ADMIN" : role, branch_id: branchId || null }
              : {}),
            can_view_all_schedules: canViewAll || role === "ADMIN" || role === "RECEPCIONISTA",
            commission_pct: Number(commissionPct),
            specialty,
            chair_number: Number(chairNumber),
            avatar_url: avatarUrl || null,
            work_schedule: workSchedule
          })
        });
        const json = await res.json();
        if (!res.ok) {
          setErrorMsg(json.error || "Erro ao atualizar membro.");
          return;
        }
        setCollaborators((prev) => prev.map((c) => (c.id === editingMember.id ? json.collaborator : c)));
        setModalOpen(false);
        return;
      }

      const res = await apiFetch("/api/admin/collaborators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          role: isMasterUser ? role : role === "RECEPCIONISTA" ? "RECEPCIONISTA" : "COLABORADOR",
          branch_id: branchId || null,
          can_view_all_schedules: canViewAll || role === "ADMIN",
          commission_pct: Number(commissionPct),
          specialty,
          chair_number: Number(chairNumber),
          avatar_url: avatarUrl || null,
          work_schedule: workSchedule
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Erro ao criar acesso.");
        return;
      }
      setCollaborators((prev) => [...prev, json.collaborator]);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(col: UserProfile) {
    const res = await apiFetch(`/api/admin/collaborators/${col.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !col.active })
    });
    const json = await res.json();
    if (res.ok && json.collaborator) {
      setCollaborators((prev) => prev.map((c) => (c.id === col.id ? json.collaborator : c)));
    }
  }

  async function deleteCollaborator(id: string) {
    if (!confirm("Remover permanentemente este colaborador e seu login?")) return;
    const res = await apiFetch(`/api/admin/collaborators/${id}`, { method: "DELETE" });
    if (res.ok) {
      setCollaborators((prev) => prev.filter((c) => c.id !== id));
    }
  }

  async function fetchAuditLogs(opts?: { entity?: string; actorId?: string; q?: string }) {
    setLogsLoading(true);
    try {
      const params = new URLSearchParams();
      const entity = opts?.entity ?? filterEntity;
      const actorId = opts?.actorId ?? filterActorId;
      const q = opts?.q ?? filterQuery;
      if (entity && entity !== "ALL") params.set("entity", entity);
      if (actorId && actorId !== "ALL") params.set("actorId", actorId);
      if (q.trim()) params.set("q", q.trim());

      const res = await apiFetch(`/api/admin/audit-logs?${params.toString()}`);
      const json = await res.json();
      if (res.ok && Array.isArray(json.logs)) {
        setAuditLogs(json.logs);
      }
    } finally {
      setLogsLoading(false);
    }
  }

  function handleTabChange(tab: "team" | "logs") {
    setActiveTab(tab);
    if (tab === "logs") {
      void fetchAuditLogs();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brass/15 border border-brass/40 text-brass text-[10px] font-bold uppercase tracking-wider mb-1">
            {isMasterUser ? (
              <>
                <Crown className="w-3 h-3" /> Acesso Master Global
              </>
            ) : (
              <>
                <Shield className="w-3 h-3" /> Acesso Gerente (Admin)
              </>
            )}
          </div>
          <h1 className="font-display text-2xl font-bold text-brass">
            Equipe, Acessos & Auditoria
          </h1>
          <p className="text-sm text-gray-400">
            {isMasterUser
              ? "Como MASTER, você pode cadastrar Gerentes (Admin) por filial, barbeiros, ver dispositivos conectados e auditar todas as alterações."
              : "Gerencie colaboradores da sua filial, acompanhe dispositivos e visualize o log de alterações."}
          </p>
        </div>
        {activeTab === "team" && (
          <div className="flex flex-wrap items-center gap-2">
            {isMasterUser && (
              <button
                type="button"
                onClick={() => openCreateModal("ADMIN")}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 font-bold text-xs uppercase flex items-center gap-2 transition"
              >
                <Shield className="w-4 h-4" /> Novo Gerente (Admin)
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateModal("RECEPCIONISTA")}
              className="px-3.5 py-2.5 rounded-xl border border-line text-gray-200 hover:border-brass font-bold text-xs uppercase flex items-center gap-2 transition"
            >
              <UserPlus className="w-4 h-4" /> Nova Recepcionista
            </button>
            <button
              type="button"
              onClick={() => openCreateModal("COLABORADOR")}
              className="px-4 py-2.5 rounded-xl bg-brass text-ink-950 font-bold text-xs uppercase flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" /> Novo Colaborador
            </button>
          </div>
        )}
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        <button
          type="button"
          onClick={() => handleTabChange("team")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            activeTab === "team"
              ? "bg-brass text-ink-950"
              : "bg-ink-800 text-gray-300 border border-line hover:border-brass/50"
          }`}
        >
          <Users className="w-4 h-4" />
          Equipe & Dispositivos
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              activeTab === "team" ? "bg-ink-950/20 text-ink-950" : "bg-line text-gray-300"
            }`}
          >
            {collaborators.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange("logs")}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            activeTab === "logs"
              ? "bg-brass text-ink-950"
              : "bg-ink-800 text-gray-300 border border-line hover:border-brass/50"
          }`}
        >
          <History className="w-4 h-4" />
          Log de Alterações
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              activeTab === "logs" ? "bg-ink-950/20 text-ink-950" : "bg-line text-gray-300"
            }`}
          >
            {auditLogs.length}
          </span>
        </button>
      </div>

      {activeTab === "team" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {collaborators.map((c) => {
            const DeviceIcon = isMobileDevice(c.last_device) ? Smartphone : Monitor;
            const branchObj = initialBranches.find((b) => b.id === c.branch_id);
            const canModifyMember =
              c.role !== "MASTER" && (isMasterUser || c.role === "COLABORADOR" || c.role === "RECEPCIONISTA");

            return (
              <div
                key={c.id}
                className="rounded-2xl border border-line bg-ink-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={
                        c.avatar_url ||
                        "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80"
                      }
                      alt={c.full_name}
                      className="w-12 h-12 rounded-full object-cover border-2 border-brass shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm truncate">{c.full_name}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                            c.role === "MASTER"
                              ? "bg-brass/25 text-brass border border-brass/40"
                              : c.role === "ADMIN"
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                              : c.role === "RECEPCIONISTA"
                              ? "bg-violet-500/20 text-violet-300"
                              : "bg-sky-500/20 text-sky-400"
                          }`}
                        >
                          {c.role === "MASTER" && <Crown className="w-2.5 h-2.5" />}
                          {c.role === "MASTER"
                            ? "MASTER"
                            : c.role === "ADMIN"
                            ? "GERENTE (ADMIN)"
                            : c.role === "RECEPCIONISTA"
                            ? "RECEPCIONISTA"
                            : "BARBEIRO"}
                        </span>
                      </div>
                      <div className="text-xs text-gray-400 truncate">{c.email}</div>
                      <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="inline-flex items-center gap-1 text-gray-300">
                          <Building2 className="w-3 h-3 text-brass" />
                          {c.role === "MASTER"
                            ? "Todas as filiais (Global)"
                            : branchObj?.name || "Sem filial definida"}
                        </span>
                        <span>• Cadeira #{c.chair_number || 1} • Comissão {c.commission_pct}%</span>
                      </div>
                      <div className="text-[10px] text-emerald-400/90 mt-0.5">
                        Escala: {formatWeeklyScheduleSummary(c.work_schedule)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canModifyMember && (
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        title="Editar cargo, filial ou dados"
                        className="p-2 rounded-lg bg-ink-900 border border-line text-gray-300 hover:border-brass hover:text-brass"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={c.id === currentUserId || !canModifyMember}
                      onClick={() => toggleActive(c)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition disabled:opacity-40 ${
                        c.active
                          ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"
                          : "bg-gray-700/30 text-gray-400 border-gray-600"
                      }`}
                    >
                      {c.active ? "Ativo" : "Inativo"}
                    </button>
                    {c.id !== currentUserId && canModifyMember && (
                      <button
                        type="button"
                        onClick={() => deleteCollaborator(c.id)}
                        className="p-2 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Último dispositivo e último acesso */}
                <div className="pt-2.5 border-t border-line/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-ink-900 border border-line text-gray-300">
                    <DeviceIcon className="w-3.5 h-3.5 text-brass shrink-0" />
                    {c.last_device || "Dispositivo ainda não registrado"}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-gray-400">
                    <Clock className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                    Último acesso:{" "}
                    <strong className="text-gray-200 font-medium">
                      {formatDateTimeBR(c.last_login_at)}
                    </strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Barra de filtros */}
          <div className="rounded-2xl border border-line bg-ink-800 p-4 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] text-gray-400 mb-1">Buscar no resumo ou nome</label>
              <div className="relative">
                <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void fetchAuditLogs();
                  }}
                  placeholder="Ex.: corte, serviço, venda, cliente..."
                  className="w-full rounded-xl bg-ink-900 border border-line pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-brass"
                />
              </div>
            </div>

            <div className="min-w-[160px]">
              <label className="block text-[11px] text-gray-400 mb-1">Módulo / Área</label>
              <select
                value={filterEntity}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterEntity(val);
                  void fetchAuditLogs({ entity: val });
                }}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-xs text-white"
              >
                <option value="ALL">Todas as áreas</option>
                {Object.entries(ENTITY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[180px]">
              <label className="block text-[11px] text-gray-400 mb-1">Colaborador</label>
              <select
                value={filterActorId}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterActorId(val);
                  void fetchAuditLogs({ actorId: val });
                }}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-xs text-white"
              >
                <option value="ALL">Todos</option>
                {collaborators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void fetchAuditLogs()}
              disabled={logsLoading}
              className="px-4 py-2 rounded-xl bg-brass text-ink-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? "animate-spin" : ""}`} />
              Atualizar
            </button>
          </div>

          {/* Lista de logs */}
          <div className="rounded-2xl border border-line bg-ink-800 overflow-hidden">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-400">
                {logsLoading
                  ? "Carregando histórico de alterações..."
                  : "Nenhuma alteração registrada para os filtros selecionados."}
              </div>
            ) : (
              <div className="divide-y divide-line">
                {auditLogs.map((log) => {
                  const badgeClass =
                    ACTION_BADGE_CLASSES[log.action] || "bg-gray-700/30 text-gray-300 border-gray-600";
                  const actionLabel = ACTION_LABELS[log.action] || log.action;
                  const entityLabel = ENTITY_LABELS[log.entity] || log.entity;
                  const LogDeviceIcon = isMobileDevice(log.device_info) ? Smartphone : Monitor;

                  return (
                    <div
                      key={log.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-ink-700/60 transition"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${badgeClass}`}
                          >
                            {actionLabel}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-ink-900 border border-line text-gray-300">
                            {entityLabel}
                          </span>
                          <span className="text-xs font-bold text-white">{log.actor_name}</span>
                          <span className="text-[10px] text-gray-500 uppercase">({log.actor_role})</span>
                        </div>
                        <p className="text-xs text-gray-200">{log.summary}</p>
                      </div>

                      <div className="flex sm:flex-col items-start sm:items-end gap-1.5 shrink-0 text-[11px] text-gray-400">
                        <span className="inline-flex items-center gap-1 text-gray-300 font-medium">
                          <Clock className="w-3 h-3 text-brass" />
                          {formatDateTimeBR(log.created_at)}
                        </span>
                        {log.device_info && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-gray-500">
                            <LogDeviceIcon className="w-3 h-3" />
                            {log.device_info}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-display text-lg font-bold text-brass flex items-center gap-2">
                <Shield className="w-5 h-5" />{" "}
                {editingMember
                  ? `Editar Acesso: ${editingMember.full_name}`
                  : role === "ADMIN"
                  ? "Cadastrar Gerente (Admin)"
                  : role === "RECEPCIONISTA"
                  ? "Cadastrar Recepcionista"
                  : "Cadastrar Barbeiro (Login)"}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-3 p-3 rounded-xl bg-red-500/15 text-red-400 text-xs">{errorMsg}</div>
            )}

            <form onSubmit={handleSaveMember} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Nome Completo *</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">E-mail de Login *</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingMember)}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {!editingMember && (
                  <div>
                    <label className="block text-gray-400 mb-1">Senha Inicial *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-gray-400 mb-1">Papel / Nível de Acesso *</label>
                  <select
                    value={role}
                    disabled={!isMasterUser && Boolean(editingMember)}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white disabled:opacity-60"
                  >
                    <option value="COLABORADOR">BARBEIRO — atende clientes</option>
                    <option value="RECEPCIONISTA">RECEPCIONISTA — agenda, clientes, PDV e despesas</option>
                    {isMasterUser && (
                      <option value="ADMIN">GERENTE — Acesso Admin da Filial</option>
                    )}
                  </select>
                </div>
                {initialBranches.length > 0 && (
                  <div className={editingMember ? "" : "sm:col-span-2"}>
                    <label className="block text-gray-400 mb-1">Filial de Atuação</label>
                    <select
                      value={branchId}
                      disabled={!isMasterUser}
                      onChange={(e) => setBranchId(e.target.value)}
                      className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white disabled:opacity-60"
                    >
                      {isMasterUser && (
                        <option value="">Todas as filiais (Acesso Geral)</option>
                      )}
                      {initialBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Especialidade</label>
                  <input
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Nº Cadeira</label>
                  <input
                    type="number"
                    min={1}
                    value={chairNumber}
                    onChange={(e) => setChairNumber(Number(e.target.value))}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Comissão (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={commissionPct}
                    onChange={(e) => setCommissionPct(Number(e.target.value))}
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
              </div>

              <ImageUploader
                label="Avatar / Foto"
                value={avatarUrl}
                onChange={setAvatarUrl}
                folder="avatars"
                recommendedResolution="512 × 512 px (1:1 Quadrada)"
                hint="JPG ou WebP • Rosto centralizado para recorte circular"
                minWidth={300}
                minHeight={300}
              />

              <ScheduleEditor
                title="Escala de Atendimento (Agendamento)"
                value={workSchedule}
                onChange={setWorkSchedule}
                allowInherit
                inheritLabel="Seguir horário de funcionamento da filial"
              />

              <label className="flex items-center gap-2 text-gray-300 pt-1">
                <input
                  type="checkbox"
                  checked={canViewAll}
                  onChange={(e) => setCanViewAll(e.target.checked)}
                />
                Permitir ver a agenda de todos os barbeiros (útil para recepcionista)
              </label>

              <div className="flex justify-end gap-2 pt-3">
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
                  {saving
                    ? "Salvando..."
                    : editingMember
                    ? "Salvar Alterações"
                    : role === "ADMIN"
                    ? "Criar Gerente (Admin)"
                    : role === "RECEPCIONISTA"
                    ? "Criar Recepcionista"
                    : "Criar Barbeiro"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
