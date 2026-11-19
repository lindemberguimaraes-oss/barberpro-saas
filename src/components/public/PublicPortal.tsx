"use client";

import { apiFetch } from "@/lib/api-client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  RotateCcw,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserRound,
  Users,
  X,
  Zap
} from "lucide-react";
import { resolvePalette } from "@/lib/themes";
import {
  addDaysToDate,
  computeEndTime,
  getSaoPauloNow,
  getUpcomingBookingDays,
  hasTimeOverlap,
  MAX_BOOKING_DAYS_AHEAD,
  type TimeSlotOption
} from "@/lib/time-slots";
import {
  formatBRL,
  formatDuration,
  formatLongDate,
  googleCalendarUrl,
  icsDataUrl,
  isValidBrazilPhone,
  maskBrazilPhone,
  periodOf,
  whatsappUrl,
  type DayPeriod
} from "@/lib/booking-ui";
import type {
  BarbershopSettings,
  Branch,
  ProductItem,
  PublicBarber,
  ServiceItem
} from "@/types/database";

interface PublicPortalProps {
  settings: BarbershopSettings;
  services: ServiceItem[];
  products: ProductItem[];
  barbers: PublicBarber[];
  branches?: Branch[];
  lockedBranch?: Branch | null;
  /** Endereço do cliente (/c/<brandSlug>) com a escolha de unidades. */
  brandSlug?: string | null;
}

interface BookingConfirmation {
  protocolCode: string;
  serviceName: string;
  barberName: string;
  price: number;
  durationMinutes: number;
  date: string;
  time: string;
  customerName: string;
  customerEmail: string;
  emailSent: boolean;
  campaignCode?: string | null;
  discount?: number;
}

const ANY_BARBER = "ANY";
const DEFAULT_HERO =
  "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=1800&q=80";
const DEFAULT_AVATAR =
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80";
const PERIODS: DayPeriod[] = ["Manhã", "Tarde", "Noite"];

export default function PublicPortal({
  settings,
  services,
  products,
  barbers,
  branches = [],
  lockedBranch = null,
  brandSlug = null
}: PublicPortalProps) {
  const palette = resolvePalette(settings);
  const card = palette.sharp ? "rounded-md" : "rounded-2xl";
  const ctl = palette.sharp ? "rounded-md" : "rounded-xl";
  const pill = palette.sharp ? "rounded-md" : "rounded-full";

  const initialNow = useMemo(() => getSaoPauloNow(), []);
  const today = initialNow.date;
  const tomorrow = addDaysToDate(today, 1);
  const bookingDays = useMemo(() => getUpcomingBookingDays(MAX_BOOKING_DAYS_AHEAD), []);

  // ---------- Seleções da jornada ----------
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    lockedBranch?.id || branches[0]?.id || ""
  );
  const effectiveBranchId = lockedBranch?.id || selectedBranchId;
  const multiBranch = !lockedBranch && branches.length > 1;

  const visibleServices = useMemo(
    () =>
      (lockedBranch || multiBranch) && effectiveBranchId
        ? services.filter((s) => !s.branch_id || s.branch_id === effectiveBranchId)
        : services,
    [services, lockedBranch, multiBranch, effectiveBranchId]
  );
  const visibleBarbers = useMemo(
    () =>
      lockedBranch
        ? barbers.filter((b) => b.branch_id === lockedBranch.id)
        : multiBranch && effectiveBranchId
          ? barbers.filter((b) => !b.branch_id || b.branch_id === effectiveBranchId)
          : barbers,
    [barbers, lockedBranch, multiBranch, effectiveBranchId]
  );

  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [selectedBarberId, setSelectedBarberId] = useState<string>(ANY_BARBER);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [selectedTime, setSelectedTime] = useState<string>("");

  const [barbersSlots, setBarbersSlots] = useState<Record<string, TimeSlotOption[]>>({});
  const [barbersClosedReasons, setBarbersClosedReasons] = useState<Record<string, string | null>>({});
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [reminderOptIn, setReminderOptIn] = useState(true);
  // "Lembrar meus dados": guardado só neste aparelho (sem senha, sem cadastro).
  const [rememberMe, setRememberMe] = useState(true);
  const [returningName, setReturningName] = useState<string | null>(null);
  const [editingSaved, setEditingSaved] = useState(false);

  useEffect(() => {
    const saved = loadSavedCustomer();
    if (!saved) return;
    setCustomerName(saved.name);
    setCustomerPhone(saved.phone);
    setCustomerEmail(saved.email);
    setReturningName(saved.name);
  }, []);
  // Campanha (link do Instagram/e-mail com ?c=CUPOM&origem=instagram): guardada na sessão do navegador.
  const [campaign, setCampaign] = useState<{ code: string; headline: string; discountPct: number; endsOn: string; branchId: string | null; source: "instagram" | "email" | "link" } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    let code = q.get("c");
    let source = q.get("origem") || "link";
    try {
      if (code) window.sessionStorage.setItem("barberpro:campanha", JSON.stringify({ code, source }));
      else {
        const saved = JSON.parse(window.sessionStorage.getItem("barberpro:campanha") || "null");
        if (saved) ({ code, source } = saved);
      }
    } catch { /* navegação privada: segue sem guardar */ }
    if (!code) return;
    const src = source === "instagram" || source === "email" ? source : "link";
    apiFetch("/api/public/campaign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, source: src }) })
      .then((r) => r.json())
      .then((j) => { if (j.campaign) setCampaign({ ...j.campaign, source: src }); })
      .catch(() => {});
  }, []);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);
  const [copied, setCopied] = useState(false);

  const [manageOpen, setManageOpen] = useState(false);
  const [cancelProtocol, setCancelProtocol] = useState("");
  const [cancelEmail, setCancelEmail] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<{ msg: string; error?: boolean } | null>(null);

  const stepRefs = {
    service: useRef<HTMLElement>(null),
    barber: useRef<HTMLElement>(null),
    time: useRef<HTMLElement>(null),
    details: useRef<HTMLElement>(null),
    booking: useRef<HTMLElement>(null)
  };

  const selectedService = visibleServices.find((s) => s.id === selectedServiceId) || null;
  // Cupom vale na filial da campanha (ou em todas) e para datas até o fim da campanha.
  const campaignForBranch =
    campaign && (!campaign.branchId || campaign.branchId === effectiveBranchId) ? campaign : null;
  const couponActive = Boolean(campaignForBranch && selectedDate <= campaignForBranch.endsOn);
  const couponDiscount =
    couponActive && selectedService && campaignForBranch
      ? Math.round(selectedService.price * campaignForBranch.discountPct) / 100
      : 0;
  const durationMinutes = selectedService?.duration_minutes || 45;

  // ---------- Disponibilidade ----------
  const fetchAvailability = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!selectedDate) return;
      if (!opts?.silent) {
        setLoadingSlots(true);
        setSelectedTime("");
      }
      try {
        const params = new URLSearchParams({
          barberId: "ALL",
          date: selectedDate,
          serviceId: selectedServiceId || ""
        });
        const res = await apiFetch(`/api/public/availability?${params.toString()}`, {
          cache: "no-store"
        });
        const json = await res.json();
        if (res.ok && json.barbersSlots) {
          setBarbersSlots(json.barbersSlots);
          setBarbersClosedReasons(json.barbersClosedReasons || {});
        }
      } catch {
        if (!opts?.silent) setBarbersSlots({});
      } finally {
        if (!opts?.silent) setLoadingSlots(false);
      }
    },
    [selectedDate, selectedServiceId]
  );

  useEffect(() => {
    void fetchAvailability();
  }, [fetchAvailability]);

  /** Slots exibidos: do barbeiro escolhido, ou a união de todos em "Sem preferência". */
  const displayedSlots: TimeSlotOption[] = useMemo(() => {
    if (selectedBarberId !== ANY_BARBER) return barbersSlots[selectedBarberId] || [];
    const byTime = new Map<string, TimeSlotOption["status"]>();
    for (const b of visibleBarbers) {
      for (const slot of barbersSlots[b.id] || []) {
        const prev = byTime.get(slot.time);
        if (prev !== "available") byTime.set(slot.time, slot.status);
      }
    }
    return [...byTime.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([time, status]) => ({ time, status }));
  }, [selectedBarberId, barbersSlots, visibleBarbers]);

  const availableCount = displayedSlots.filter((s) => s.status === "available").length;

  function firstBarberFreeAt(time: string): PublicBarber | undefined {
    return visibleBarbers.find((b) =>
      (barbersSlots[b.id] || []).some((s) => s.time === time && s.status === "available")
    );
  }

  const resolvedBarber: PublicBarber | undefined =
    selectedBarberId === ANY_BARBER
      ? selectedTime
        ? firstBarberFreeAt(selectedTime)
        : undefined
      : visibleBarbers.find((b) => b.id === selectedBarberId);

  /** Atalho da jornada: o próximo horário livre da data carregada, com qualquer barbeiro. */
  const nextFree = useMemo(() => {
    let best: { time: string; barber: PublicBarber } | null = null;
    for (const b of visibleBarbers) {
      const slot = (barbersSlots[b.id] || []).find((s) => s.status === "available");
      if (slot && (!best || slot.time < best.time)) best = { time: slot.time, barber: b };
    }
    return best;
  }, [visibleBarbers, barbersSlots]);

  // ---------- Navegação entre passos ----------
  function scrollTo(ref: React.RefObject<HTMLElement | null>) {
    window.requestAnimationFrame(() =>
      ref.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  function chooseService(id: string) {
    setSelectedServiceId(id);
    setErrorMsg(null);
    scrollTo(stepRefs.barber);
  }

  function chooseBarber(id: string) {
    setSelectedBarberId(id);
    setSelectedTime("");
    scrollTo(stepRefs.time);
  }

  function chooseTime(time: string) {
    setSelectedTime(time);
    setErrorMsg(null);
    scrollTo(stepRefs.details);
  }

  function chooseBranch(branchId: string) {
    setSelectedBranchId(branchId);
    setSelectedBarberId(ANY_BARBER);
    setSelectedTime("");
    const stillValid = services.some(
      (s) => s.id === selectedServiceId && (!s.branch_id || s.branch_id === branchId)
    );
    if (!stillValid) setSelectedServiceId("");
  }

  function takeNextFree() {
    if (!nextFree) return;
    if (!selectedServiceId && visibleServices[0]) setSelectedServiceId(visibleServices[0].id);
    setSelectedBarberId(nextFree.barber.id);
    setSelectedTime(nextFree.time);
    scrollTo(selectedServiceId ? stepRefs.details : stepRefs.service);
  }

  const phoneValid = isValidBrazilPhone(customerPhone);
  const detailsValid =
    customerName.trim().length >= 2 && /\S+@\S+\.\S+/.test(customerEmail) && phoneValid;
  const steps = {
    service: Boolean(selectedService),
    barber: Boolean(selectedBarberId),
    time: Boolean(selectedTime && resolvedBarber),
    details: detailsValid
  };
  const readyToSubmit = steps.service && steps.time && steps.details;
  const nextPendingRef = !steps.service
    ? stepRefs.service
    : !steps.time
      ? stepRefs.time
      : stepRefs.details;

  // ---------- Ações ----------
  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    setErrorMsg(null);

    if (!selectedService) {
      setErrorMsg("Escolha um serviço para continuar.");
      scrollTo(stepRefs.service);
      return;
    }
    if (!selectedTime || !resolvedBarber) {
      setErrorMsg("Escolha um horário disponível.");
      scrollTo(stepRefs.time);
      return;
    }
    if (!detailsValid) {
      setErrorMsg("Confira seu nome, e-mail e WhatsApp.");
      scrollTo(stepRefs.details);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/public/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone,
          collaboratorId: resolvedBarber.id,
          serviceId: selectedService.id,
          appointmentDate: selectedDate,
          startTime: selectedTime,
          hasReminderOptIn: reminderOptIn,
          ...(campaignForBranch ? { campaignCode: campaignForBranch.code, trafficSource: campaignForBranch.source } : {})
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível concluir o agendamento.");
        if (res.status === 409) void fetchAvailability({ silent: true });
        return;
      }

      if (rememberMe) {
        saveCustomer({ name: customerName.trim(), phone: customerPhone, email: customerEmail.trim() });
        setReturningName(customerName.trim());
        setEditingSaved(false);
      } else {
        clearSavedCustomer();
        setReturningName(null);
      }

      setConfirmation({
        protocolCode: data.protocolCode,
        serviceName: data.serviceName,
        barberName: data.barberName,
        price: typeof data.finalPrice === "number" ? data.finalPrice : data.price,
        durationMinutes,
        date: selectedDate,
        time: selectedTime,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        emailSent: Boolean(data.emailResult?.sent),
        campaignCode: data.campaignCode ?? null,
        discount: Number(data.discount) || 0
      });

      const bookedEnd = computeEndTime(selectedTime, durationMinutes);
      setBarbersSlots((prev) => ({
        ...prev,
        [resolvedBarber.id]: (prev[resolvedBarber.id] || []).map((slot) =>
          hasTimeOverlap(slot.time, computeEndTime(slot.time, durationMinutes), selectedTime, bookedEnd)
            ? { ...slot, status: "occupied" }
            : slot
        )
      }));
      scrollTo(stepRefs.booking);
      void fetchAvailability({ silent: true });
    } catch {
      setErrorMsg("Erro de comunicação com o servidor. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  function startNewBooking() {
    setConfirmation(null);
    setSelectedTime("");
    setSelectedServiceId("");
    setSelectedBarberId(ANY_BARBER);
    setCopied(false);
    scrollTo(stepRefs.service);
  }

  async function handlePublicCancel(e: React.FormEvent) {
    e.preventDefault();
    setCancelFeedback(null);
    setCancelling(true);
    try {
      const res = await apiFetch("/api/public/appointments/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ protocolCode: cancelProtocol, customerEmail: cancelEmail })
      });
      const data = await res.json();
      if (!res.ok) {
        setCancelFeedback({ msg: data.error || "Não foi possível cancelar.", error: true });
        return;
      }
      setCancelFeedback({
        msg: `Reserva ${cancelProtocol.toUpperCase()} cancelada. O horário já foi liberado.`
      });
      setCancelProtocol("");
      setCancelEmail("");
      void fetchAvailability({ silent: true });
    } catch {
      setCancelFeedback({ msg: "Falha de comunicação ao cancelar.", error: true });
    } finally {
      setCancelling(false);
    }
  }

  async function copyProtocol(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard indisponível */
    }
  }

  // ---------- Estilo do tema ----------
  const themeVars = {
    "--bg-primary": palette.bgPrimary,
    "--bg-secondary": palette.bgSecondary,
    "--bg-card": palette.bgCard,
    "--border-color": palette.border,
    "--text-primary": palette.textPrimary,
    "--text-secondary": palette.textSecondary,
    "--accent": palette.accent,
    "--accent-text": palette.accentText,
    fontFamily: palette.fontBody
  } as React.CSSProperties;

  const display: React.CSSProperties = {
    fontFamily: palette.fontDisplay,
    textTransform: palette.uppercaseDisplay ? "uppercase" : "none",
    letterSpacing: palette.uppercaseDisplay ? "0.03em" : "-0.015em",
    fontVariationSettings: palette.uppercaseDisplay ? undefined : '"opsz" 96, "SOFT" 50'
  };

  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.address)}`;
  const igHandle = (settings.instagram || "").replace("@", "").trim();
  // WhatsApp só aparece se a barbearia ligar no CMS (sem atendimento humano, fica desligado).
  const whatsappOn = settings.whatsapp_enabled === true;
  const shopWhatsApp = whatsappOn && whatsappUrl(
    settings.whatsapp,
    `Olá! Vim pelo site da ${settings.name} e gostaria de uma informação.`
  );
  const firstName = (settings.name || "").split(/[—–-]/)[0].trim();

  const eyebrow = "bp-eyebrow text-[var(--accent)]";
  const muted = "text-[var(--text-secondary)]";
  const surface = `${card} border border-[var(--border-color)] bg-[var(--bg-card)]`;
  const inputCls = `w-full ${ctl} border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3.5 py-3 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 transition focus:border-[var(--accent)] focus:outline-none`;
  const primaryBtn = `${ctl} bg-[var(--accent)] text-[var(--accent-text)] font-semibold transition hover:brightness-110 active:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed`;

  // ---------- Render ----------
  return (
    <div
      style={themeVars}
      className="min-h-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] pb-24 lg:pb-0"
    >
      {/* ===== Header ===== */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-color)] bg-[var(--bg-primary)]/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a href="#topo" className="flex items-center gap-3 min-w-0">
            {settings.logo_url ? (
              <img
                src={settings.logo_url}
                alt=""
                className="w-10 h-10 object-contain shrink-0"
              />
            ) : (
              <span
                className={`w-9 h-9 ${pill} grid place-items-center bg-[var(--accent)] text-[var(--accent-text)] shrink-0`}
                aria-hidden
              >
                <Scissors className="w-4 h-4" />
              </span>
            )}
            <span style={display} className="text-lg sm:text-xl font-semibold truncate">
              {settings.name}
            </span>
          </a>

          <nav className={`hidden md:flex items-center gap-7 text-sm ${muted}`} aria-label="Seções">
            <a href="#agendar" className="hover:text-[var(--text-primary)] transition">
              Serviços
            </a>
            <a href="#equipe" className="hover:text-[var(--text-primary)] transition">
              Equipe
            </a>
            {products.length > 0 && (
              <a href="#produtos" className="hover:text-[var(--text-primary)] transition">
                Produtos
              </a>
            )}
            <a href="#localizacao" className="hover:text-[var(--text-primary)] transition">
              Como chegar
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setManageOpen(true);
                setCancelFeedback(null);
              }}
              className={`hidden sm:inline-flex px-3.5 py-2 ${ctl} text-sm ${muted} hover:text-[var(--text-primary)] transition`}
            >
              Meu agendamento
            </button>
            <a href="#agendar" className={`${primaryBtn} px-4 py-2 text-sm inline-flex items-center gap-1.5`}>
              Agendar
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>
        </div>
      </header>

      {/* ===== Hero ===== */}
      <section id="topo" className="relative isolate overflow-hidden">
        <img
          src={settings.hero_banner_url || DEFAULT_HERO}
          alt=""
          className="absolute inset-0 -z-10 h-full w-full object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/70 to-black/30" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-[var(--bg-primary)] to-transparent" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-20 pb-24 sm:pt-28 sm:pb-32 grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
          <div className="space-y-6 bp-rise">
            <span
              className={`inline-flex items-center gap-2 px-3 py-1.5 ${pill} bg-white/10 backdrop-blur text-[12px] font-medium text-white/90 ring-1 ring-white/15`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
              Agendamento online · sem cadastro
            </span>
            <h1 style={display} className="text-[2.6rem] leading-[1.02] sm:text-6xl font-semibold text-white">
              {settings.highlight_enabled && settings.highlight_title
                ? settings.highlight_title.charAt(0) + settings.highlight_title.slice(1).toLowerCase()
                : settings.name}
            </h1>
            <p className="text-base sm:text-lg text-white/75 leading-relaxed max-w-xl">
              {settings.highlight_enabled && settings.highlight_description
                ? settings.highlight_description
                : settings.slogan}
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="#agendar" className={`${primaryBtn} px-6 py-3.5 text-[15px] inline-flex items-center gap-2`}>
                {settings.highlight_cta_text || "Agendar horário"}
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="#localizacao"
                className={`px-6 py-3.5 ${ctl} text-[15px] font-medium text-white ring-1 ring-white/25 hover:bg-white/10 transition inline-flex items-center gap-2`}
              >
                <MapPin className="w-4 h-4" /> Como chegar
              </a>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-white/70">
              <li className="inline-flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--accent)]" /> {settings.opening_hours}
              </li>
              <li className="inline-flex items-center gap-2">
                <Mail className="w-4 h-4 text-[var(--accent)]" /> Confirmação por e-mail
              </li>
              <li className="inline-flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[var(--accent)]" /> Cancele online
              </li>
            </ul>
          </div>

          {/* Atalho: próximo horário livre */}
          <div className="hidden lg:block bp-rise" style={{ animationDelay: "120ms" }}>
            <div className="rounded-2xl bg-black/45 backdrop-blur-md ring-1 ring-white/15 p-5 text-white space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-white/70">
                <Zap className="w-4 h-4 text-[var(--accent)]" />
                {selectedDate === today ? "Próximo horário livre hoje" : `Primeiro horário em ${formatLongDate(selectedDate)}`}
              </div>
              {loadingSlots ? (
                <div className="h-14 rounded-xl bg-white/10 animate-pulse" />
              ) : nextFree ? (
                <>
                  <div className="flex items-center gap-3">
                    <img
                      src={nextFree.barber.avatar_url || DEFAULT_AVATAR}
                      alt=""
                      className="w-12 h-12 rounded-full object-cover ring-2 ring-[var(--accent)]"
                    />
                    <div>
                      <div style={display} className="text-3xl font-semibold leading-none">
                        {nextFree.time}
                      </div>
                      <div className="text-sm text-white/70 mt-1">com {nextFree.barber.full_name}</div>
                    </div>
                  </div>
                  <button type="button" onClick={takeNextFree} className={`${primaryBtn} w-full py-2.5 text-sm`}>
                    Reservar este horário
                  </button>
                </>
              ) : (
                <div className="text-sm text-white/75 space-y-2">
                  <p>Sem horários livres nesta data.</p>
                  {selectedDate === today && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(tomorrow)}
                      className="underline underline-offset-4 text-[var(--accent)]"
                    >
                      Ver horários de amanhã
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===== Agendamento guiado ===== */}
      <main className="flex-1">
        <section
          id="agendar"
          ref={stepRefs.booking}
          className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-20 scroll-mt-20"
          aria-labelledby="titulo-agendar"
        >
          <div className="mb-10 max-w-2xl">
            <span className={eyebrow}>Reserve em 4 passos</span>
            <h2 id="titulo-agendar" style={display} className="text-3xl sm:text-[2.6rem] font-semibold mt-2 leading-tight">
              {confirmation ? "Tudo certo, até breve!" : "Seu horário, do seu jeito"}
            </h2>
            {!confirmation && (
              <p className={`${muted} mt-3`}>
                Escolha o serviço, o profissional e o horário. Leva menos de um minuto e você recebe a
                confirmação na hora.
              </p>
            )}
          </div>

          {confirmation ? (
            <ConfirmationPanel
              confirmation={confirmation}
              settings={settings}
              display={display}
              surface={surface}
              ctl={ctl}
              primaryBtn={primaryBtn}
              copied={copied}
              onCopy={copyProtocol}
              onNew={startNewBooking}
              onManage={() => setManageOpen(true)}
            />
          ) : (
            <div className="grid lg:grid-cols-[1fr_340px] gap-8 items-start">
              {campaignForBranch && (
                <div
                  role="status"
                  className={`lg:col-span-2 ${card} border border-[var(--accent)] px-5 py-4 flex flex-wrap items-center gap-x-4 gap-y-1`}
                >
                  <Sparkles className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <p className="font-semibold">{campaignForBranch.headline}</p>
                  <p className={`text-sm ${muted}`}>
                    {campaignForBranch.discountPct > 0
                      ? `Cupom ${campaignForBranch.code} aplicado: ${String(campaignForBranch.discountPct).replace(".", ",")}% de desconto`
                      : `Campanha ${campaignForBranch.code}`}
                    {` · válido para horários até ${campaignForBranch.endsOn.split("-").reverse().slice(0, 2).join("/")}`}
                  </p>
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-6 min-w-0" noValidate>
                {/* Passo 1 — Serviço */}
                <StepSection
                  refEl={stepRefs.service}
                  number={1}
                  title="Escolha o serviço"
                  done={steps.service}
                  summary={selectedService ? `${selectedService.name} · ${formatBRL(selectedService.price)}` : undefined}
                  display={display}
                  surface={surface}
                >
                  {multiBranch && (
                    <div className="mb-5">
                      <p className={`text-xs font-medium ${muted} mb-2`}>Unidade</p>
                      <div className="flex flex-wrap gap-2">
                        {branches.map((br) => {
                          const active = selectedBranchId === br.id;
                          return (
                            <button
                              key={br.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => chooseBranch(br.id)}
                              className={`px-3.5 py-2 ${ctl} text-sm border transition inline-flex items-center gap-2 ${
                                active
                                  ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]"
                                  : "border-[var(--border-color)] hover:border-[var(--accent)]/60"
                              }`}
                            >
                              <Building2 className="w-4 h-4 text-[var(--accent)]" /> {br.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {lockedBranch && (
                    <div className={`mb-5 flex flex-wrap items-center justify-between gap-2 text-sm ${muted}`}>
                      <span className="inline-flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[var(--accent)]" />
                        <strong className="text-[var(--text-primary)] font-medium">{lockedBranch.name}</strong>
                        · {lockedBranch.address}
                      </span>
                      {branches.length > 1 && brandSlug && !lockedBranch?.is_test && (
                        <Link href={`/c/${brandSlug}`} className="underline underline-offset-4 hover:text-[var(--accent)]">
                          Outras unidades
                        </Link>
                      )}
                    </div>
                  )}

                  {visibleServices.length === 0 ? (
                    <EmptyState
                      title="Catálogo em atualização"
                      text={
                        shopWhatsApp
                          ? "Os serviços desta unidade ainda não foram publicados. Fale com a gente pelo WhatsApp para agendar."
                          : "Os serviços desta unidade ainda não foram publicados. Volte em breve para agendar."
                      }
                      action={
                        shopWhatsApp ? (
                          <a href={shopWhatsApp} target="_blank" rel="noreferrer" className={`${primaryBtn} px-4 py-2.5 text-sm inline-flex items-center gap-2`}>
                            <MessageCircle className="w-4 h-4" /> Chamar no WhatsApp
                          </a>
                        ) : null
                      }
                    />
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Serviços">
                      {visibleServices.map((s) => {
                        const active = s.id === selectedServiceId;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => chooseService(s.id)}
                            className={`group min-w-0 text-left ${ctl} border p-4 transition flex gap-4 ${
                              active
                                ? "border-[var(--accent)] bg-[var(--accent)]/[0.07] ring-1 ring-[var(--accent)]"
                                : "border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)]/60"
                            }`}
                          >
                            {s.image_url ? (
                              <img src={s.image_url} alt="" className={`w-16 h-16 ${ctl} object-cover shrink-0`} />
                            ) : (
                              <span className={`w-16 h-16 ${ctl} grid place-items-center bg-[var(--bg-card)] shrink-0`}>
                                <Scissors className="w-5 h-5 text-[var(--accent)]" />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="flex items-start justify-between gap-2">
                                <span className="font-semibold leading-snug">{s.name}</span>
                                <RadioDot active={active} />
                              </span>
                              {s.description && (
                                <span className={`block text-[13px] ${muted} mt-1 line-clamp-2`}>{s.description}</span>
                              )}
                              <span className="flex items-center gap-3 mt-2 text-sm">
                                <span className="font-semibold text-[var(--accent)]">{formatBRL(s.price)}</span>
                                <span className={`inline-flex items-center gap-1 ${muted}`}>
                                  <Clock className="w-3.5 h-3.5" /> {formatDuration(s.duration_minutes)}
                                </span>
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </StepSection>

                {/* Passo 2 — Profissional */}
                <StepSection
                  refEl={stepRefs.barber}
                  id="equipe"
                  number={2}
                  title="Escolha o profissional"
                  done={steps.barber}
                  summary={
                    selectedBarberId === ANY_BARBER
                      ? resolvedBarber
                        ? `Sem preferência · ${resolvedBarber.full_name}`
                        : "Sem preferência"
                      : resolvedBarber?.full_name
                  }
                  display={display}
                  surface={surface}
                >
                  {visibleBarbers.length === 0 ? (
                    <EmptyState title="Equipe em atualização" text="Nenhum profissional disponível nesta unidade no momento." />
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Profissionais">
                      <BarberOption
                        active={selectedBarberId === ANY_BARBER}
                        onSelect={() => chooseBarber(ANY_BARBER)}
                        ctl={ctl}
                        title="Sem preferência"
                        subtitle="Mais horários livres"
                        badge={loadingSlots ? null : availabilityBadge(
                          visibleBarbers.reduce(
                            (acc, b) => acc + (barbersSlots[b.id] || []).filter((s) => s.status === "available").length,
                            0
                          ) > 0
                        )}
                        avatar={
                          <span className="w-12 h-12 rounded-full grid place-items-center bg-[var(--accent)]/15 text-[var(--accent)] shrink-0">
                            <Users className="w-5 h-5" />
                          </span>
                        }
                      />
                      {visibleBarbers.map((b) => {
                        const list = barbersSlots[b.id];
                        const free = (list || []).filter((s) => s.status === "available").length;
                        return (
                          <BarberOption
                            key={b.id}
                            active={selectedBarberId === b.id}
                            onSelect={() => chooseBarber(b.id)}
                            ctl={ctl}
                            title={b.full_name}
                            subtitle={b.specialty || (b.chair_number ? `Cadeira ${b.chair_number}` : "Barbeiro")}
                            badge={
                              loadingSlots || !list
                                ? null
                                : free > 0
                                  ? `${free} ${free === 1 ? "horário" : "horários"}`
                                  : barbersClosedReasons[b.id]
                                    ? "Folga"
                                    : "Lotado"
                            }
                            badgeTone={free > 0 ? "ok" : "off"}
                            avatar={
                              <img
                                src={b.avatar_url || DEFAULT_AVATAR}
                                alt=""
                                className="w-12 h-12 rounded-full object-cover shrink-0"
                              />
                            }
                          />
                        );
                      })}
                    </div>
                  )}
                </StepSection>

                {/* Passo 3 — Data e horário */}
                <StepSection
                  refEl={stepRefs.time}
                  number={3}
                  title="Escolha data e horário"
                  done={steps.time}
                  summary={selectedTime ? `${formatLongDate(selectedDate)} às ${selectedTime}` : undefined}
                  display={display}
                  surface={surface}
                >
                  <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 snap-x" role="radiogroup" aria-label="Datas">
                    {bookingDays.map((day) => {
                      const active = selectedDate === day.date;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSelectedDate(day.date)}
                          className={`snap-start shrink-0 w-[4.5rem] py-2.5 ${ctl} border text-center transition ${
                            active
                              ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)]"
                              : "border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)]/60"
                          }`}
                        >
                          <span className={`block text-[11px] font-medium ${active ? "" : muted}`}>
                            {day.topLabel === "Hoje" || day.topLabel === "Amanhã"
                              ? day.topLabel
                              : day.topLabel.charAt(0) + day.topLabel.slice(1).toLowerCase()}
                          </span>
                          <span className="block text-base font-semibold mt-0.5">{day.ddMm.slice(0, 2)}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className={`mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs ${muted}`} aria-hidden>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full border border-[var(--text-secondary)]/60" /> Disponível
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" /> Selecionado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[var(--text-secondary)]/25" /> Ocupado
                    </span>
                  </div>

                  <div className="mt-4 min-h-[6rem]">
                    {loadingSlots ? (
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                        {Array.from({ length: 12 }).map((_, i) => (
                          <div key={i} className={`h-11 ${ctl} bg-[var(--bg-secondary)] animate-pulse`} />
                        ))}
                      </div>
                    ) : displayedSlots.length === 0 || availableCount === 0 ? (
                      <EmptyState
                        title={
                          selectedBarberId !== ANY_BARBER && barbersClosedReasons[selectedBarberId]
                            ? `${barbersClosedReasons[selectedBarberId]}`
                            : selectedDate === today
                              ? "Os horários de hoje acabaram"
                              : "Sem horários livres nesta data"
                        }
                        text={
                          selectedBarberId !== ANY_BARBER
                            ? "Tente outro dia ou escolha “Sem preferência” para ver todos os profissionais."
                            : "Escolha outro dia para ver mais opções."
                        }
                        action={
                          <div className="flex flex-wrap gap-2">
                            {selectedDate === today && (
                              <button type="button" onClick={() => setSelectedDate(tomorrow)} className={`${primaryBtn} px-4 py-2 text-sm`}>
                                Ver amanhã
                              </button>
                            )}
                            {selectedBarberId !== ANY_BARBER && (
                              <button
                                type="button"
                                onClick={() => setSelectedBarberId(ANY_BARBER)}
                                className={`px-4 py-2 ${ctl} text-sm border border-[var(--border-color)] hover:border-[var(--accent)]`}
                              >
                                Sem preferência
                              </button>
                            )}
                          </div>
                        }
                      />
                    ) : (
                      <div className="space-y-5">
                        {PERIODS.map((period) => {
                          const slots = displayedSlots.filter((s) => periodOf(s.time) === period);
                          if (slots.length === 0) return null;
                          return (
                            <div key={period}>
                              <p className={`text-xs font-medium ${muted} mb-2`}>{period}</p>
                              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                {slots.map((slot) => {
                                  const occupied = slot.status === "occupied";
                                  const active = !occupied && selectedTime === slot.time;
                                  return (
                                    <button
                                      key={slot.time}
                                      type="button"
                                      disabled={occupied}
                                      aria-pressed={active}
                                      aria-label={`${slot.time} — ${occupied ? "ocupado" : active ? "selecionado" : "disponível"}`}
                                      onClick={() => chooseTime(slot.time)}
                                      className={`h-11 ${ctl} text-sm font-medium tabular-nums transition border ${
                                        occupied
                                          ? "border-transparent bg-[var(--text-secondary)]/10 text-[var(--text-secondary)]/50 line-through cursor-not-allowed"
                                          : active
                                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)] shadow-lg shadow-black/20"
                                            : "border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)]"
                                      }`}
                                    >
                                      {slot.time}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </StepSection>

                {/* Passo 4 — Dados */}
                <StepSection
                  refEl={stepRefs.details}
                  number={4}
                  title="Seus dados"
                  done={steps.details}
                  summary={steps.details ? customerName.trim() : undefined}
                  display={display}
                  surface={surface}
                >
                  {returningName && !editingSaved ? (
                    <div className={`${ctl} border border-[var(--accent)]/40 bg-[var(--accent)]/[0.06] p-4 flex flex-wrap items-center justify-between gap-3`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-full grid place-items-center bg-[var(--accent)] text-[var(--accent-text)] font-semibold shrink-0">
                          {returningName.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold truncate">Olá de novo, {returningName.split(" ")[0]}!</p>
                          <p className={`text-sm ${muted} truncate`}>
                            {customerPhone} · {customerEmail}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <button
                          type="button"
                          onClick={() => setEditingSaved(true)}
                          className={`px-3 py-2 ${ctl} border border-[var(--border-color)] hover:border-[var(--accent)] transition`}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearSavedCustomer();
                            setReturningName(null);
                            setEditingSaved(false);
                            setCustomerName("");
                            setCustomerPhone("");
                            setCustomerEmail("");
                          }}
                          className={`px-3 py-2 ${ctl} ${muted} hover:text-[var(--text-primary)] transition`}
                        >
                          Não é você?
                        </button>
                      </div>
                    </div>
                  ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Nome completo" htmlFor="bp-name" className="sm:col-span-2">
                      <input
                        id="bp-name"
                        autoComplete="name"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Como devemos te chamar?"
                        className={inputCls}
                      />
                    </Field>
                    <Field
                      label="WhatsApp"
                      htmlFor="bp-phone"
                      hint={customerPhone && !phoneValid ? "Informe DDD + número" : undefined}
                    >
                      <input
                        id="bp-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(maskBrazilPhone(e.target.value))}
                        placeholder="(85) 99999-9999"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="E-mail" htmlFor="bp-email" hint="Enviamos a confirmação e o recibo">
                      <input
                        id="bp-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        required
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="voce@email.com"
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  )}
                  <label className={`mt-4 flex items-start gap-3 text-sm ${muted} cursor-pointer`}>
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                    />
                    <span>
                      Lembrar meus dados neste aparelho para o próximo agendamento.
                      <span className="block text-xs opacity-80">Fica salvo só aqui, sem senha e sem criar conta.</span>
                    </span>
                  </label>
                  <label className={`mt-3 flex items-start gap-3 text-sm ${muted} cursor-pointer`}>
                    <input
                      type="checkbox"
                      checked={reminderOptIn}
                      onChange={(e) => setReminderOptIn(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                    />
                    Quero receber a confirmação e o recibo do serviço por e-mail.
                  </label>
                </StepSection>

                {errorMsg && (
                  <div role="alert" className={`${ctl} border border-red-500/40 bg-red-500/10 text-red-300 px-4 py-3 text-sm`}>
                    {errorMsg}
                  </div>
                )}

                {/* Botão final (mobile/tablet; no desktop fica no resumo) */}
                <button type="submit" disabled={submitting} className={`${primaryBtn} lg:hidden w-full py-4 text-base`}>
                  {submitting ? "Confirmando..." : "Confirmar agendamento"}
                </button>
              </form>

              {/* Resumo fixo */}
              <aside className="hidden lg:block sticky top-24" aria-label="Resumo do agendamento">
                <div className={`${surface} p-6 shadow-lift`}>
                  <p className={eyebrow}>Resumo</p>
                  <dl className="mt-4 space-y-4 text-sm">
                    <SummaryRow icon={<Scissors className="w-4 h-4" />} label="Serviço" value={selectedService?.name} />
                    <SummaryRow
                      icon={<UserRound className="w-4 h-4" />}
                      label="Profissional"
                      value={
                        selectedBarberId === ANY_BARBER
                          ? resolvedBarber
                            ? `${resolvedBarber.full_name} (sem preferência)`
                            : "Sem preferência"
                          : resolvedBarber?.full_name
                      }
                    />
                    <SummaryRow
                      icon={<CalendarPlus className="w-4 h-4" />}
                      label="Data e horário"
                      value={selectedTime ? `${formatLongDate(selectedDate)}, ${selectedTime}` : undefined}
                    />
                    {selectedService && (
                      <SummaryRow icon={<Clock className="w-4 h-4" />} label="Duração" value={formatDuration(durationMinutes)} />
                    )}
                  </dl>
                  <div className="mt-5 pt-5 border-t border-[var(--border-color)] flex items-baseline justify-between">
                    <span className={muted}>Total</span>
                    <span className="text-right">
                      {couponDiscount > 0 && selectedService && (
                        <span className={`block text-sm line-through ${muted}`}>{formatBRL(selectedService.price)}</span>
                      )}
                      <span style={display} className="text-3xl font-semibold">
                        {selectedService ? formatBRL(selectedService.price - couponDiscount) : "—"}
                      </span>
                    </span>
                  </div>
                  {couponDiscount > 0 && campaignForBranch && (
                    <p className="text-xs text-[var(--accent)] mt-1">
                      Cupom {campaignForBranch.code}: −{formatBRL(couponDiscount)}
                    </p>
                  )}
                  <p className={`text-xs ${muted} mt-1`}>Pagamento no local: PIX, cartão ou dinheiro.</p>
                  <button
                    type="button"
                    onClick={() => (readyToSubmit ? handleSubmit() : scrollTo(nextPendingRef))}
                    disabled={submitting}
                    className={`${primaryBtn} mt-5 w-full py-3.5 text-[15px] inline-flex items-center justify-center gap-2`}
                  >
                    {submitting ? (
                      "Confirmando..."
                    ) : readyToSubmit ? (
                      <>
                        <Sparkles className="w-4 h-4" /> Confirmar agendamento
                      </>
                    ) : (
                      <>
                        Continuar <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                  <p className={`text-xs ${muted} mt-3 flex items-center gap-1.5`}>
                    <ShieldCheck className="w-3.5 h-3.5" /> Sem senha. Cancele online quando precisar.
                  </p>
                </div>
              </aside>
            </div>
          )}
        </section>

        {/* ===== Produtos ===== */}
        {products.length > 0 && (
          <section id="produtos" className="border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/40 scroll-mt-20">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20">
              <span className={eyebrow}>Para levar para casa</span>
              <h2 style={display} className="text-3xl sm:text-4xl font-semibold mt-2">
                Produtos da casa
              </h2>
              <p className={`${muted} mt-2`}>Disponíveis no balcão durante a sua visita.</p>
              <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4">
                {products.map((p) => (
                  <article key={p.id} className={`${surface} overflow-hidden`}>
                    {p.image_url ? (
                      <img src={p.image_url} alt="" className="w-full aspect-square object-cover" />
                    ) : (
                      <div className="aspect-square grid place-items-center bg-[var(--bg-secondary)]">
                        <ShoppingBag className="w-8 h-8 text-[var(--accent)]/70" />
                      </div>
                    )}
                    <div className="p-4">
                      <p className={`text-[11px] uppercase tracking-wider ${muted}`}>{p.category}</p>
                      <h3 className="font-medium mt-1 leading-snug">{p.name}</h3>
                      <div className="flex items-center justify-between mt-3">
                        <span className="font-semibold text-[var(--accent)]">{formatBRL(p.price)}</span>
                        {p.stock_qty <= 0 && <span className="text-xs text-red-300">Esgotado</span>}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ===== Localização ===== */}
        <section id="localizacao" className="border-t border-[var(--border-color)] scroll-mt-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20 grid md:grid-cols-2 gap-10 items-center">
            <div>
              <span className={eyebrow}>Onde estamos</span>
              <h2 style={display} className="text-3xl sm:text-4xl font-semibold mt-2">
                Venha nos visitar
              </h2>
              <ul className={`mt-6 space-y-4 ${muted}`}>
                <li className="flex gap-3">
                  <MapPin className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                  <span className="text-[var(--text-primary)]">{lockedBranch?.address || settings.address}</span>
                </li>
                <li className="flex gap-3">
                  <Clock className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                  {settings.opening_hours}
                </li>
                {settings.phone && (
                  <li className="flex gap-3">
                    <Phone className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
                    <a href={`tel:${settings.phone.replace(/\D/g, "")}`} className="hover:text-[var(--text-primary)]">
                      {settings.phone}
                    </a>
                  </li>
                )}
              </ul>
            </div>
            <div className={`${surface} p-6 space-y-3`}>
              <a href={mapsHref} target="_blank" rel="noreferrer" className={`${primaryBtn} w-full py-3 text-[15px] inline-flex items-center justify-center gap-2`}>
                <Navigation className="w-4 h-4" /> Abrir rota no Google Maps
              </a>
              {shopWhatsApp && (
                <a
                  href={shopWhatsApp}
                  target="_blank"
                  rel="noreferrer"
                  className={`w-full py-3 ${ctl} text-[15px] border border-[var(--border-color)] hover:border-[var(--accent)] inline-flex items-center justify-center gap-2 transition`}
                >
                  <MessageCircle className="w-4 h-4" /> Falar no WhatsApp
                </a>
              )}
              {igHandle && (
                <a
                  href={`https://instagram.com/${igHandle}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`w-full py-3 ${ctl} text-[15px] border border-[var(--border-color)] hover:border-[var(--accent)] inline-flex items-center justify-center gap-2 transition`}
                >
                  <Instagram className="w-4 h-4" /> @{igHandle}
                </a>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* ===== Rodapé ===== */}
      <footer className="border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className={`max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row gap-4 sm:items-center justify-between text-sm ${muted}`}>
          <div>
            <span style={display} className="text-[var(--text-primary)] font-semibold">
              {firstName || settings.name}
            </span>
            {settings.cnpj ? <span> · CNPJ {settings.cnpj}</span> : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="button" onClick={() => setManageOpen(true)} className="hover:text-[var(--text-primary)]">
              Cancelar agendamento
            </button>
            <Link href="/login" className="hover:text-[var(--text-primary)]">
              Área da equipe
            </Link>
            <span className="text-xs opacity-70">Agendamento por BarberPro</span>
          </div>
        </div>
      </footer>

      {/* ===== Barra fixa mobile ===== */}
      {!confirmation && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-color)] bg-[var(--bg-primary)]/95 backdrop-blur-xl px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">
                {selectedService ? selectedService.name : "Nenhum serviço escolhido"}
              </p>
              <p className={`text-xs ${muted} truncate`}>
                {selectedTime
                  ? `${formatLongDate(selectedDate)}, ${selectedTime}${resolvedBarber ? ` · ${resolvedBarber.full_name}` : ""}`
                  : `Passo ${!steps.service ? 1 : !steps.time ? 3 : 4} de 4`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => (readyToSubmit ? handleSubmit() : scrollTo(nextPendingRef))}
              disabled={submitting}
              className={`${primaryBtn} px-5 py-3 text-sm shrink-0`}
            >
              {submitting ? "..." : readyToSubmit ? "Confirmar" : "Continuar"}
            </button>
          </div>
        </div>
      )}

      {/* ===== Gerenciar / cancelar ===== */}
      {manageOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-gerenciar"
          onClick={(e) => e.target === e.currentTarget && setManageOpen(false)}
        >
          <div className={`w-full sm:max-w-md ${palette.sharp ? "rounded-md" : "rounded-t-3xl sm:rounded-3xl"} border border-[var(--border-color)] bg-[var(--bg-card)] p-6 bp-rise`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="titulo-gerenciar" style={display} className="text-2xl font-semibold">
                  Cancelar um agendamento
                </h2>
                <p className={`text-sm ${muted} mt-1`}>
                  Use o protocolo que enviamos por e-mail. O horário é liberado na hora.
                </p>
              </div>
              <button type="button" onClick={() => setManageOpen(false)} aria-label="Fechar" className={`p-1.5 ${ctl} hover:bg-[var(--bg-secondary)]`}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePublicCancel} className="mt-5 space-y-3">
              {cancelFeedback && (
                <div
                  role="status"
                  className={`${ctl} px-3 py-2.5 text-sm ${
                    cancelFeedback.error
                      ? "bg-red-500/10 text-red-300 border border-red-500/40"
                      : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/40"
                  }`}
                >
                  {cancelFeedback.msg}
                </div>
              )}
              <Field label="Protocolo" htmlFor="bp-protocol">
                <input
                  id="bp-protocol"
                  required
                  value={cancelProtocol}
                  onChange={(e) => setCancelProtocol(e.target.value.toUpperCase())}
                  placeholder="AG-7KQ4-M2X"
                  className={`${inputCls} font-mono tracking-wider`}
                />
              </Field>
              <Field label="E-mail usado na reserva" htmlFor="bp-cancel-email">
                <input
                  id="bp-cancel-email"
                  type="email"
                  required
                  value={cancelEmail}
                  onChange={(e) => setCancelEmail(e.target.value)}
                  placeholder="voce@email.com"
                  className={inputCls}
                />
              </Field>
              <button
                type="submit"
                disabled={cancelling}
                className={`w-full py-3 ${ctl} bg-red-600 hover:bg-red-500 text-white font-semibold disabled:opacity-50 transition`}
              >
                {cancelling ? "Cancelando..." : "Cancelar agendamento"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ======================================================================
// Componentes de apoio
// ======================================================================

function availabilityBadge(hasAny: boolean): string {
  return hasAny ? "Mais rápido" : "Lotado";
}

function RadioDot({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className={`mt-0.5 w-5 h-5 rounded-full border grid place-items-center shrink-0 transition ${
        active ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]" : "border-[var(--border-color)]"
      }`}
    >
      {active && <Check className="w-3 h-3" strokeWidth={3} />}
    </span>
  );
}

function StepSection({
  refEl,
  id,
  number,
  title,
  done,
  summary,
  display,
  surface,
  children
}: {
  refEl: React.RefObject<HTMLElement | null>;
  id?: string;
  number: number;
  title: string;
  done: boolean;
  summary?: string;
  display: React.CSSProperties;
  surface: string;
  children: React.ReactNode;
}) {
  return (
    <section
      ref={refEl as React.RefObject<HTMLElement>}
      id={id}
      className={`${surface} p-5 sm:p-6 scroll-mt-24`}
      aria-labelledby={`passo-${number}`}
    >
      <header className="flex items-center gap-3 mb-5">
        <span
          className={`w-8 h-8 rounded-full grid place-items-center text-sm font-semibold shrink-0 transition ${
            done
              ? "bg-[var(--accent)] text-[var(--accent-text)]"
              : "border border-[var(--border-color)] text-[var(--text-secondary)]"
          }`}
        >
          {done ? <Check className="w-4 h-4" strokeWidth={3} /> : number}
        </span>
        <div className="min-w-0">
          <h3 id={`passo-${number}`} style={display} className="text-xl font-semibold leading-tight">
            {title}
          </h3>
          {summary && <p className="text-sm text-[var(--text-secondary)] truncate">{summary}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

function BarberOption({
  active,
  onSelect,
  ctl,
  title,
  subtitle,
  badge,
  badgeTone = "ok",
  avatar
}: {
  active: boolean;
  onSelect: () => void;
  ctl: string;
  title: string;
  subtitle: string;
  badge: string | null;
  badgeTone?: "ok" | "off";
  avatar: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={`min-w-0 text-left ${ctl} border p-3.5 flex items-center gap-3 transition ${
        active
          ? "border-[var(--accent)] bg-[var(--accent)]/[0.07] ring-1 ring-[var(--accent)]"
          : "border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)]/60"
      }`}
    >
      {avatar}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold truncate">{title}</span>
        <span className="block text-[13px] text-[var(--text-secondary)] truncate">{subtitle}</span>
        {badge && (
          <span
            className={`inline-block mt-1.5 text-[11px] font-medium ${
              badgeTone === "ok" ? "text-emerald-400" : "text-[var(--text-secondary)]"
            }`}
          >
            {badge}
          </span>
        )}
      </span>
      <RadioDot active={active} />
    </button>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  className = "",
  children
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="block text-sm font-medium mb-1.5">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-[var(--text-secondary)] mt-1.5">{hint}</p>}
    </div>
  );
}

function SummaryRow({ icon, label, value }: { icon: React.ReactNode; label: string; value?: string }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-[var(--accent)]">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs text-[var(--text-secondary)]">{label}</dt>
        <dd className={`font-medium truncate ${value ? "" : "text-[var(--text-secondary)]/60"}`}>
          {value || "A escolher"}
        </dd>
      </div>
    </div>
  );
}

function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-md mx-auto">{text}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

function ConfirmationPanel({
  confirmation,
  settings,
  display,
  surface,
  ctl,
  primaryBtn,
  copied,
  onCopy,
  onNew,
  onManage
}: {
  confirmation: BookingConfirmation;
  settings: BarbershopSettings;
  display: React.CSSProperties;
  surface: string;
  ctl: string;
  primaryBtn: string;
  copied: boolean;
  onCopy: (code: string) => void;
  onNew: () => void;
  onManage: () => void;
}) {
  const event = {
    title: `${confirmation.serviceName} — ${settings.name}`,
    date: confirmation.date,
    time: confirmation.time,
    durationMinutes: confirmation.durationMinutes,
    location: settings.address,
    details: `Protocolo ${confirmation.protocolCode} com ${confirmation.barberName}. Para cancelar, use o protocolo no site.`
  };
  const wa = settings.whatsapp_enabled === true && whatsappUrl(
    settings.whatsapp,
    `Olá! Acabei de agendar ${confirmation.serviceName} para ${formatLongDate(confirmation.date)} às ${confirmation.time} (protocolo ${confirmation.protocolCode}).`
  );
  const ghostBtn = `${ctl} border border-[var(--border-color)] hover:border-[var(--accent)] px-4 py-3 text-sm inline-flex items-center justify-center gap-2 transition`;

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-8 items-start bp-rise" role="status" aria-live="polite">
      <div className={`${surface} p-6 sm:p-8`}>
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-full grid place-items-center bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </span>
          <div>
            <p style={display} className="text-2xl font-semibold">
              Agendamento confirmado
            </p>
            <p className="text-sm text-[var(--text-secondary)]">
              {confirmation.emailSent
                  ? `Enviamos os detalhes para ${confirmation.customerEmail}.`
                  : `Guarde o protocolo abaixo. O e-mail para ${confirmation.customerEmail} pode demorar alguns minutos.`}
            </p>
          </div>
        </div>

        <dl className="mt-8 grid sm:grid-cols-2 gap-x-8 gap-y-5">
          <Detail label="Serviço" value={confirmation.serviceName} />
          <Detail label="Profissional" value={confirmation.barberName} />
          <Detail label="Quando" value={`${formatLongDate(confirmation.date)}, às ${confirmation.time}`} />
          <Detail
            label="Valor"
            value={
              confirmation.campaignCode && (confirmation.discount || 0) > 0
                ? `${formatBRL(confirmation.price)} (cupom ${confirmation.campaignCode}: −${formatBRL(confirmation.discount || 0)})`
                : formatBRL(confirmation.price)
            }
          />
        </dl>

        <div className="mt-8 grid sm:grid-cols-3 gap-3">
          <a href={googleCalendarUrl(event)} target="_blank" rel="noreferrer" className={ghostBtn}>
            <CalendarPlus className="w-4 h-4" /> Google Agenda
          </a>
          <a href={icsDataUrl(event)} download="agendamento.ics" className={ghostBtn}>
            <CalendarPlus className="w-4 h-4" /> Apple / Outlook
          </a>
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className={ghostBtn}>
              <MessageCircle className="w-4 h-4" /> Avisar no WhatsApp
            </a>
          )}
        </div>
      </div>

      <aside className={`${surface} p-6 space-y-5`}>
        <div>
          <p className="text-xs text-[var(--text-secondary)]">Seu protocolo</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="font-mono text-xl tracking-wider">{confirmation.protocolCode}</span>
            <button
              type="button"
              onClick={() => onCopy(confirmation.protocolCode)}
              className={`p-2 ${ctl} hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)]`}
              aria-label="Copiar protocolo"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-2">Use-o para cancelar online, se precisar.</p>
        </div>
        <button type="button" onClick={onNew} className={`${primaryBtn} w-full py-3`}>
          Fazer outro agendamento
        </button>
        <button
          type="button"
          onClick={onManage}
          className="w-full text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5"
        >
          Precisa cancelar? <ChevronDown className="w-4 h-4 -rotate-90" />
        </button>
      </aside>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--text-secondary)]">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}

// ======================================================================
// Dados do cliente lembrados no aparelho (localStorage)
// ======================================================================

interface SavedCustomer {
  name: string;
  phone: string;
  email: string;
}

const SAVED_CUSTOMER_KEY = "barberpro:cliente:v1";

function loadSavedCustomer(): SavedCustomer | null {
  try {
    const raw = window.localStorage.getItem(SAVED_CUSTOMER_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SavedCustomer>;
    if (!data.name || !data.phone || !data.email) return null;
    return { name: String(data.name), phone: maskBrazilPhone(String(data.phone)), email: String(data.email) };
  } catch {
    return null;
  }
}

function saveCustomer(data: SavedCustomer) {
  try {
    window.localStorage.setItem(SAVED_CUSTOMER_KEY, JSON.stringify(data));
  } catch {
    /* armazenamento indisponível (aba anônima, bloqueado): segue sem lembrar */
  }
}

function clearSavedCustomer() {
  try {
    window.localStorage.removeItem(SAVED_CUSTOMER_KEY);
  } catch {
    /* ignorado */
  }
}
