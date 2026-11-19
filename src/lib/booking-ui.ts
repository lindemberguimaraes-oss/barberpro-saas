// Utilitários da jornada de agendamento do portal público (sem dependências de React).

export function formatBRL(value: number): string {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatDuration(minutes: number): string {
  if (!minutes) return "";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** "2026-11-18" → "qua., 18 de nov." */
export function formatLongDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short"
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Máscara de celular brasileiro: (85) 99999-9999 */
export function maskBrazilPhone(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function isValidBrazilPhone(masked: string): boolean {
  const digits = masked.replace(/\D/g, "");
  return digits.length === 10 || digits.length === 11;
}

export type DayPeriod = "Manhã" | "Tarde" | "Noite";

export function periodOf(time: string): DayPeriod {
  const h = Number(time.slice(0, 2));
  if (h < 12) return "Manhã";
  if (h < 18) return "Tarde";
  return "Noite";
}

function toCalendarStamp(date: string, time: string): string {
  return `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
}

function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export interface CalendarEventInput {
  title: string;
  date: string;
  time: string;
  durationMinutes: number;
  location: string;
  details: string;
}

export function googleCalendarUrl(ev: CalendarEventInput): string {
  const start = toCalendarStamp(ev.date, ev.time);
  const end = toCalendarStamp(ev.date, addMinutes(ev.time, ev.durationMinutes));
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title,
    dates: `${start}/${end}`,
    ctz: "America/Sao_Paulo",
    details: ev.details,
    location: ev.location
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function icsDataUrl(ev: CalendarEventInput): string {
  const esc = (s: string) => s.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const start = toCalendarStamp(ev.date, ev.time);
  const end = toCalendarStamp(ev.date, addMinutes(ev.time, ev.durationMinutes));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BarberPro//Agendamento//PT-BR",
    "BEGIN:VEVENT",
    `UID:${start}-${Math.random().toString(36).slice(2)}@barberpro`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;TZID=America/Sao_Paulo:${start}`,
    `DTEND;TZID=America/Sao_Paulo:${end}`,
    `SUMMARY:${esc(ev.title)}`,
    `LOCATION:${esc(ev.location)}`,
    `DESCRIPTION:${esc(ev.details)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    "DESCRIPTION:Lembrete do seu horário",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}

export function whatsappUrl(phone: string | null | undefined, text: string): string | null {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const full = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
