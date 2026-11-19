"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useEffect, useState } from "react";
import { CalendarPlus, X } from "lucide-react";
import { DEFAULT_TIME_SLOTS, getSaoPauloNow, type TimeSlotOption } from "@/lib/time-slots";
import type { Customer, ServiceItem, UserProfile } from "@/types/database";

interface ManualBookingModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  customers: Customer[];
  barbers: UserProfile[];
  services: ServiceItem[];
}

export default function ManualBookingModal({
  open,
  onClose,
  onCreated,
  customers,
  barbers,
  services
}: ManualBookingModalProps) {
  const todaySP = getSaoPauloNow().date;

  const [selectedCustomerId, setSelectedCustomerId] = useState("NEW");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [collaboratorId, setCollaboratorId] = useState(barbers[0]?.id || "");
  const [serviceId, setServiceId] = useState(services[0]?.id || "");
  const [appointmentDate, setAppointmentDate] = useState(todaySP);
  const [startTime, setStartTime] = useState("10:00");
  const [notes, setNotes] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [occupiedSet, setOccupiedSet] = useState<Set<string>>(new Set());
  const [scheduleNote, setScheduleNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!collaboratorId && barbers[0]?.id) setCollaboratorId(barbers[0].id);
    if (!serviceId && services[0]?.id) setServiceId(services[0].id);
  }, [open, barbers, services, collaboratorId, serviceId]);

  useEffect(() => {
    const activeBarberId = collaboratorId || barbers[0]?.id;
    const activeServiceId = serviceId || services[0]?.id;
    if (!open || !activeBarberId || !appointmentDate) return;

    let cancelled = false;
    async function checkAvailability() {
      try {
        const params = new URLSearchParams({
          barberId: activeBarberId,
          date: appointmentDate,
          serviceId: activeServiceId || ""
        });
        const res = await apiFetch(`/api/public/availability?${params.toString()}`, {
          cache: "no-store"
        });
        const json = await res.json();
        if (cancelled || !res.ok) return;

        const slots = (json.slots || []) as TimeSlotOption[];
        const nextOccupied = new Set(
          slots.filter((s) => s.status === "occupied").map((s) => s.time)
        );
        setOccupiedSet(nextOccupied);
        setScheduleNote(json.closedReason || null);

        const firstFree = slots.find((s) => s.status === "available")?.time;
        if (firstFree && nextOccupied.has(startTime)) {
          setStartTime(firstFree);
        }
      } catch {
        // Silent fallback to DEFAULT_TIME_SLOTS
      }
    }

    void checkAvailability();
    return () => {
      cancelled = true;
    };
  }, [open, collaboratorId, serviceId, appointmentDate, barbers, services, startTime]);

  if (!open) return null;

  function handleCustomerSelect(val: string) {
    setSelectedCustomerId(val);
    if (val === "NEW") {
      setCustomerName("");
      setCustomerEmail("");
      setCustomerPhone("");
      return;
    }
    const found = customers.find((c) => c.id === val);
    if (found) {
      setCustomerName(found.name);
      setCustomerEmail(found.email || "");
      setCustomerPhone(found.phone);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const res = await apiFetch("/api/crm/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: selectedCustomerId === "NEW" ? undefined : selectedCustomerId,
          customerName,
          customerEmail,
          customerPhone,
          collaboratorId: collaboratorId || barbers[0]?.id,
          serviceId: serviceId || services[0]?.id,
          appointmentDate,
          startTime,
          notes,
          sendEmail
        })
      });

      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Erro ao criar agendamento.");
        return;
      }

      onCreated();
      onClose();
    } catch {
      setError("Falha de rede ao salvar agendamento.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-ink-800 border border-line rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
          <h3 className="font-display text-lg font-bold text-brass flex items-center gap-2">
            <CalendarPlus className="w-5 h-5" /> Agendamento Manual (CRM)
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-400 text-xs">
            {error}
          </div>
        )}

        {scheduleNote && (
          <div className="mb-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
            Aviso de escala: {scheduleNote} (encaixe manual ainda permitido se necessário).
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block text-gray-400 font-semibold mb-1">Cliente Cadastrado</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => handleCustomerSelect(e.target.value)}
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            >
              <option value="NEW">+ Novo Cliente (preencher abaixo)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.phone}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 font-semibold mb-1">Nome *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-gray-400 font-semibold mb-1">WhatsApp *</label>
              <input
                type="text"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 font-semibold mb-1">E-mail (p/ Notificação)</label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-gray-400 font-semibold mb-1">Profissional *</label>
              <select
                value={collaboratorId}
                onChange={(e) => setCollaboratorId(e.target.value)}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              >
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-gray-400 font-semibold mb-1">Serviço *</label>
              <select
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (R$ {s.price})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-gray-400 font-semibold mb-1">Data *</label>
              <input
                type="date"
                required
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-gray-400 font-semibold mb-1">Horário *</label>
              <select
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
              >
                {DEFAULT_TIME_SLOTS.map((slot) => {
                  const busy = occupiedSet.has(slot);
                  return (
                    <option key={slot} value={slot} disabled={busy}>
                      {slot} {busy ? "(Ocupado)" : "(Livre)"}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-gray-400 font-semibold mb-1">Observações</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Encaixe via telefone"
              className="w-full rounded-xl bg-ink-900 border border-line px-3 py-2 text-white"
            />
          </div>

          <label className="flex items-center gap-2 text-gray-300 pt-1">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
            />
            Disparar e-mail de confirmação (caso o cliente possua e-mail)
          </label>

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-ink-900 border border-line text-gray-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-brass text-ink-950 font-bold disabled:opacity-50"
            >
              {saving ? "Salvando..." : "Confirmar Agendamento"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
