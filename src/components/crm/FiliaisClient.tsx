"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  Clock,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Link2,
  MapPin,
  Phone,
  Plus,
  Trash2,
  UserCog,
  Users,
  X
} from "lucide-react";
import ScheduleEditor from "@/components/crm/ScheduleEditor";
import { slugifyBranchName } from "@/lib/slug";
import {
  DEFAULT_WEEKLY_SCHEDULE,
  formatWeeklyScheduleSummary,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS
} from "@/lib/time-slots";
import type { Branch, UserProfile, WeeklySchedule } from "@/types/database";

interface FiliaisClientProps {
  initialBranches: Branch[];
  staffSummary: Pick<UserProfile, "id" | "full_name" | "role" | "branch_id" | "active">[];
}

export default function FiliaisClient({ initialBranches, staffSummary }: FiliaisClientProps) {
  const [branches, setBranches] = useState<Branch[]>(initialBranches);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [originUrl, setOriginUrl] = useState<string>("");

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setOriginUrl(window.location.origin);
    }
  }, []);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [openingHours, setOpeningHours] = useState("Seg, Ter, Qua, Qui, Sex, Sáb: 09:00 às 21:00");
  const [businessHours, setBusinessHours] = useState<WeeklySchedule>(DEFAULT_WEEKLY_SCHEDULE);
  const [cnpj, setCnpj] = useState("");
  const [checklistTime, setChecklistTime] = useState("19:00");

  function openCreateModal() {
    setEditingBranch(null);
    setName("");
    setSlug("");
    setSlugTouched(false);
    setAddress("");
    setPhone("");
    setBusinessHours(DEFAULT_WEEKLY_SCHEDULE);
    setOpeningHours(formatWeeklyScheduleSummary(DEFAULT_WEEKLY_SCHEDULE));
    setCnpj("");
    setChecklistTime("19:00");
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openEditModal(branch: Branch) {
    const bh = branch.business_hours || DEFAULT_WEEKLY_SCHEDULE;
    setEditingBranch(branch);
    setName(branch.name);
    setSlug(branch.slug || slugifyBranchName(branch.name));
    setSlugTouched(true);
    setAddress(branch.address);
    setPhone(branch.phone || "");
    setBusinessHours(bh);
    setOpeningHours(branch.opening_hours || formatWeeklyScheduleSummary(bh));
    setCnpj(branch.cnpj || "");
    setChecklistTime(String(branch.expense_checklist_time || "19:00").slice(0, 5));
    setErrorMsg(null);
    setModalOpen(true);
  }

  async function copyBranchUrl(branch: Branch) {
    const path = `/u/${branch.slug || slugifyBranchName(branch.name)}`;
    const full = originUrl ? `${originUrl}${path}` : path;
    try {
      await navigator.clipboard.writeText(full);
      setCopiedId(branch.id);
      setTimeout(() => setCopiedId((prev) => (prev === branch.id ? null : prev)), 2500);
    } catch {
      // Clipboard blocked
    }
  }

  function handleBusinessHoursChange(next: WeeklySchedule | null) {
    const resolved = next || DEFAULT_WEEKLY_SCHEDULE;
    setBusinessHours(resolved);
    setOpeningHours(formatWeeklyScheduleSummary(resolved));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        name,
        slug: slug || slugifyBranchName(name),
        address,
        phone,
        opening_hours: openingHours || formatWeeklyScheduleSummary(businessHours),
        business_hours: businessHours,
        cnpj: cnpj || null,
        // Só envia quando muda: funciona mesmo antes da migração expenses_checklist_2_tabelas.sql.
        ...(checklistTime !== String(editingBranch?.expense_checklist_time || "19:00").slice(0, 5)
          ? { expense_checklist_time: checklistTime }
          : {})
      };

      const url = editingBranch
        ? `/api/admin/branches/${editingBranch.id}`
        : "/api/admin/branches";
      const method = editingBranch ? "PATCH" : "POST";

      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Erro ao salvar filial.");
        return;
      }

      if (editingBranch) {
        setBranches((prev) => prev.map((b) => (b.id === editingBranch.id ? json.branch : b)));
      } else {
        setBranches((prev) => [...prev, json.branch]);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(branch: Branch) {
    const res = await apiFetch(`/api/admin/branches/${branch.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !branch.active })
    });
    const json = await res.json();
    if (res.ok && json.branch) {
      setBranches((prev) => prev.map((b) => (b.id === branch.id ? json.branch : b)));
    }
  }

  async function handleDelete(branch: Branch) {
    if (branch.is_matrix) return;
    if (!confirm(`Excluir a filial "${branch.name}"? Os profissionais vinculados ficarão sem filial.`)) {
      return;
    }
    const res = await apiFetch(`/api/admin/branches/${branch.id}`, { method: "DELETE" });
    if (res.ok) {
      setBranches((prev) => prev.filter((b) => b.id !== branch.id));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brass/15 border border-brass/40 text-brass text-[10px] font-bold uppercase tracking-wider mb-1">
            <Crown className="w-3 h-3" /> Exclusivo Acesso Master
          </div>
          <h1 className="font-display text-2xl font-bold text-brass">
            Filiais & Unidades da Empresa
          </h1>
          <p className="text-sm text-gray-400">
            Cadastre filiais, defina os dias e horários de funcionamento de cada unidade e vincule Gerentes e Barbeiros.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/crm/equipe"
            className="px-3.5 py-2.5 rounded-xl border border-line bg-ink-800 hover:border-brass/50 text-xs font-bold text-gray-200 flex items-center gap-2 transition"
          >
            <UserCog className="w-4 h-4 text-brass" /> Cadastrar Gerentes
          </Link>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-brass hover:bg-brass-light text-ink-950 font-bold text-xs uppercase flex items-center gap-2 transition"
          >
            <Plus className="w-4 h-4" /> Nova Filial
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {branches.map((branch) => {
          const linkedStaff = staffSummary.filter((s) => s.branch_id === branch.id);
          const managersCount = linkedStaff.filter((s) => s.role === "ADMIN").length;
          const barbersCount = linkedStaff.filter((s) => s.role === "COLABORADOR").length;
          const bh = branch.business_hours || DEFAULT_WEEKLY_SCHEDULE;

          return (
            <div
              key={branch.id}
              className="rounded-2xl border border-line bg-ink-800 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-brass/15 border border-brass/40 text-brass flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-base text-white truncate">{branch.name}</h3>
                        {branch.is_matrix && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-brass/20 text-brass">
                            MATRIZ
                          </span>
                        )}
                      </div>
                      {branch.cnpj && (
                        <div className="text-[11px] text-gray-500">CNPJ: {branch.cnpj}</div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleActive(branch)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        branch.active
                          ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"
                          : "bg-gray-700/30 text-gray-400 border-gray-600"
                      }`}
                    >
                      {branch.active ? "Ativa" : "Inativa"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(branch)}
                      title="Editar filial e horários"
                      className="p-2 rounded-lg bg-ink-900 border border-line text-gray-300 hover:border-brass hover:text-brass"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {!branch.is_matrix && (
                      <button
                        type="button"
                        onClick={() => handleDelete(branch)}
                        title="Excluir filial"
                        className="p-2 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-gray-300">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-brass shrink-0 mt-0.5" />
                    <span>{branch.address}</span>
                  </div>
                  {branch.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-brass shrink-0" />
                      <span>{branch.phone}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-brass shrink-0" />
                    <span>{branch.opening_hours}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 pt-1">
                  {WEEKDAY_KEYS.map((k) => {
                    const day = bh[k];
                    const open = Boolean(day?.enabled);
                    return (
                      <span
                        key={k}
                        title={
                          open
                            ? `${WEEKDAY_LABELS[k].full}: ${day.start} às ${day.end}`
                            : `${WEEKDAY_LABELS[k].full}: Fechado`
                        }
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          open
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                            : "bg-ink-900 text-gray-600 border-line"
                        }`}
                      >
                        {WEEKDAY_LABELS[k].short}
                      </span>
                    );
                  })}
                </div>

                {/* URL Exclusiva de Agendamento da Filial */}
                {(() => {
                  const branchPath = `/u/${branch.slug || slugifyBranchName(branch.name)}`;
                  const fullBranchUrl = originUrl ? `${originUrl}${branchPath}` : branchPath;
                  const isCopied = copiedId === branch.id;

                  return (
                    <div className="rounded-xl bg-ink-900 border border-line p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <Link2 className="w-3.5 h-3.5 text-brass shrink-0" />
                        <span className="text-[11px] text-gray-300 truncate font-mono">
                          {fullBranchUrl}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void copyBranchUrl(branch)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border transition ${
                            isCopied
                              ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                              : "bg-ink-800 border-line text-gray-200 hover:border-brass"
                          }`}
                        >
                          {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {isCopied ? "Copiado" : "Copiar URL"}
                        </button>
                        <Link
                          href={branchPath}
                          target="_blank"
                          className="px-2 py-1 rounded-lg text-[10px] font-bold bg-brass/15 border border-brass/40 text-brass flex items-center gap-1 hover:bg-brass/25 transition"
                        >
                          <ExternalLink className="w-3 h-3" /> Abrir
                        </Link>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-brass" />
                  {managersCount} Gerente(s) • {barbersCount} Colaborador(es)
                </span>
                <Link href="/crm/equipe" className="text-brass hover:underline font-semibold">
                  Vincular equipe →
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-ink-800 border border-line rounded-2xl max-w-2xl w-full p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-display text-lg font-bold text-brass flex items-center gap-2">
                <Building2 className="w-5 h-5" />
                {editingBranch ? "Editar Filial & Funcionamento" : "Cadastrar Nova Filial"}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-3 p-3 rounded-xl bg-red-500/15 text-red-400 text-xs">{errorMsg}</div>
            )}

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Nome da Unidade / Filial *</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setName(val);
                      if (!slugTouched) setSlug(slugifyBranchName(val));
                    }}
                    placeholder="Ex.: Unidade Aldeota"
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">URL da Filial (/u/...)</label>
                  <div className="flex items-center rounded-xl bg-ink-900 border border-line overflow-hidden">
                    <span className="px-2.5 py-2 text-gray-500 bg-ink-850 border-r border-line">
                      /u/
                    </span>
                    <input
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(slugifyBranchName(e.target.value));
                      }}
                      placeholder="unidade-aldeota"
                      className="w-full bg-transparent px-2.5 py-2 text-brass font-mono focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Horário do checklist diário de despesas</label>
                <input
                  type="time"
                  value={checklistTime}
                  onChange={(e) => setChecklistTime(e.target.value || "19:00")}
                  className="w-full sm:w-40 rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Neste horário aparece para gerente/recepção a pergunta &quot;teve despesa hoje?&quot;, que só fecha quando respondida.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">CNPJ (opcional)</label>
                  <input
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="00.000.000/0002-00"
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Telefone / WhatsApp</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(85) 99999-0000"
                    className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Endereço Completo *</label>
                <input
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Rua Exemplo, 450 - Bairro, Cidade - UF"
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
                />
              </div>

              <ScheduleEditor
                title="Dias e Horários de Funcionamento (usados no agendamento)"
                value={businessHours}
                onChange={handleBusinessHoursChange}
              />

              <div>
                <label className="block text-gray-400 mb-1">Texto Resumido para Exibição</label>
                <input
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-gray-300"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-brass text-ink-950 font-bold uppercase tracking-wider disabled:opacity-50 mt-2"
              >
                {saving ? "Salvando..." : editingBranch ? "Salvar Alterações" : "Criar Filial"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
