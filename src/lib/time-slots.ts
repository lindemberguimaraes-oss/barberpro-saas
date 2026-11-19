import type { DaySchedule, WeeklySchedule } from "@/types/database";

export const DEFAULT_TIME_SLOTS = [
  "09:00",
  "09:30",
  "10:00",
  "10:30",
  "11:00",
  "11:30",
  "12:00",
  "13:30",
  "14:00",
  "14:30",
  "15:00",
  "15:30",
  "16:00",
  "16:30",
  "17:00",
  "17:30",
  "18:00",
  "18:30",
  "19:00",
  "19:30",
  "20:00",
  "20:30"
];

export const WEEKDAY_KEYS = ["1", "2", "3", "4", "5", "6", "0"] as const;

export const WEEKDAY_LABELS: Record<string, { short: string; full: string }> = {
  "0": { short: "Dom", full: "Domingo" },
  "1": { short: "Seg", full: "Segunda-feira" },
  "2": { short: "Ter", full: "Terça-feira" },
  "3": { short: "Qua", full: "Quarta-feira" },
  "4": { short: "Qui", full: "Quinta-feira" },
  "5": { short: "Sex", full: "Sexta-feira" },
  "6": { short: "Sáb", full: "Sábado" }
};

export const DEFAULT_WEEKLY_SCHEDULE: WeeklySchedule = {
  "0": { enabled: false, start: "09:00", end: "14:00", break_start: null, break_end: null },
  "1": { enabled: true, start: "09:00", end: "21:00", break_start: "12:30", break_end: "13:30" },
  "2": { enabled: true, start: "09:00", end: "21:00", break_start: "12:30", break_end: "13:30" },
  "3": { enabled: true, start: "09:00", end: "21:00", break_start: "12:30", break_end: "13:30" },
  "4": { enabled: true, start: "09:00", end: "21:00", break_start: "12:30", break_end: "13:30" },
  "5": { enabled: true, start: "09:00", end: "21:00", break_start: "12:30", break_end: "13:30" },
  "6": { enabled: true, start: "09:00", end: "21:00", break_start: "12:30", break_end: "13:30" }
};

export type TimeSlotStatus = "available" | "occupied";

export interface TimeSlotOption {
  time: string;
  status: TimeSlotStatus;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
    .toString()
    .padStart(2, "0");
  const m = (totalMinutes % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function computeEndTime(startTime: string, durationMinutes: number): string {
  return minutesToTime(timeToMinutes(startTime) + durationMinutes);
}

export function hasTimeOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  const s1 = timeToMinutes(aStart);
  const e1 = timeToMinutes(aEnd);
  const s2 = timeToMinutes(bStart);
  const e2 = timeToMinutes(bEnd);
  return s1 < e2 && e1 > s2;
}

export function getWeekdayKey(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return String(new Date(Date.UTC(y, m - 1, d)).getUTCDay());
}

/**
 * Generates candidate 30-min start slots for a specific date by intersecting
 * the branch's operating hours and the barber's work schedule, excluding breaks.
 */
export function generateWorkingSlotsForDate(
  appointmentDate: string,
  barberSchedule?: WeeklySchedule | null,
  branchSchedule?: WeeklySchedule | null,
  slotIntervalMinutes = 30
): { slots: string[]; closedReason: string | null } {
  const dayKey = getWeekdayKey(appointmentDate);
  const branchDay: DaySchedule | undefined = branchSchedule?.[dayKey];
  const barberDay: DaySchedule | undefined = barberSchedule?.[dayKey];

  if (branchSchedule && (!branchDay || !branchDay.enabled)) {
    return { slots: [], closedReason: "Unidade fechada neste dia da semana" };
  }

  if (barberSchedule && (!barberDay || !barberDay.enabled)) {
    return { slots: [], closedReason: "Folga programada para este profissional" };
  }

  const effectiveStart =
    branchDay && barberDay
      ? Math.max(timeToMinutes(branchDay.start), timeToMinutes(barberDay.start))
      : timeToMinutes((barberDay || branchDay)?.start || "09:00");

  const effectiveEnd =
    branchDay && barberDay
      ? Math.min(timeToMinutes(branchDay.end), timeToMinutes(barberDay.end))
      : timeToMinutes((barberDay || branchDay)?.end || "21:00");

  if (effectiveEnd - effectiveStart < slotIntervalMinutes) {
    return { slots: [], closedReason: "Sem janela de atendimento configurada para este dia" };
  }

  const breaks: Array<{ start: number; end: number }> = [];
  for (const day of [branchDay, barberDay]) {
    if (day?.break_start && day?.break_end) {
      const bStart = timeToMinutes(day.break_start);
      const bEnd = timeToMinutes(day.break_end);
      if (bEnd > bStart) breaks.push({ start: bStart, end: bEnd });
    }
  }

  const slots: string[] = [];
  for (let t = effectiveStart; t <= effectiveEnd - slotIntervalMinutes; t += slotIntervalMinutes) {
    const inBreak = breaks.some((b) => t >= b.start && t < b.end);
    if (!inBreak) {
      slots.push(minutesToTime(t));
    }
  }

  return { slots, closedReason: slots.length === 0 ? "Sem horários configurados" : null };
}

/**
 * Formats a WeeklySchedule into a human-readable summary like "Seg a Sáb: 09:00 às 21:00".
 */
export function formatWeeklyScheduleSummary(schedule?: WeeklySchedule | null): string {
  if (!schedule) return "Segue horário da filial";
  const activeKeys = WEEKDAY_KEYS.filter((k) => schedule[k]?.enabled);
  if (activeKeys.length === 0) return "Sem dias ativos";

  const dayNames = activeKeys.map((k) => WEEKDAY_LABELS[k].short).join(", ");
  const first = schedule[activeKeys[0]];
  const allSameTime = activeKeys.every(
    (k) => schedule[k]?.start === first.start && schedule[k]?.end === first.end
  );
  if (allSameTime) {
    return `${dayNames}: ${first.start} às ${first.end}`;
  }
  return `${activeKeys.length} dias ativos (horários variados)`;
}

/**
 * Returns the current date (YYYY-MM-DD), time (HH:MM) and minutes since midnight
 * in the America/Sao_Paulo timezone so slot filtering never drifts due to UTC.
 */
export function getSaoPauloNow(): { date: string; time: string; minutes: number } {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(now);
  return { date, time, minutes: timeToMinutes(time) };
}

export const MAX_BOOKING_DAYS_AHEAD = 5;

/**
 * Filters out past slots when the requested date is today (or earlier) in São Paulo time.
 */
export function getRelevantSlotsForDate(
  appointmentDate: string,
  slots: string[] = DEFAULT_TIME_SLOTS,
  maxDaysAhead: number = MAX_BOOKING_DAYS_AHEAD
): string[] {
  const now = getSaoPauloNow();
  const maxDate = addDaysToDate(now.date, maxDaysAhead);
  if (appointmentDate < now.date || appointmentDate > maxDate) return [];
  if (appointmentDate > now.date) return slots;
  return slots.filter((slot) => timeToMinutes(slot) > now.minutes);
}

export function isSlotInPast(appointmentDate: string, startTime: string): boolean {
  const now = getSaoPauloNow();
  if (appointmentDate < now.date) return true;
  if (appointmentDate > now.date) return false;
  return timeToMinutes(startTime) <= now.minutes;
}

export function addDaysToDate(yyyyMmDd: string, days: number): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().split("T")[0];
}

export function isDateBeyondBookingWindow(
  appointmentDate: string,
  maxDaysAhead: number = MAX_BOOKING_DAYS_AHEAD
): boolean {
  const maxDate = addDaysToDate(getSaoPauloNow().date, maxDaysAhead);
  return appointmentDate > maxDate;
}

export interface BookingDayOption {
  date: string;
  topLabel: string;
  ddMm: string;
  isToday: boolean;
  isTomorrow: boolean;
}

export function getUpcomingBookingDays(daysAhead: number = MAX_BOOKING_DAYS_AHEAD): BookingDayOption[] {
  const today = getSaoPauloNow().date;
  const weekdayFmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    weekday: "short"
  });

  const options: BookingDayOption[] = [];
  for (let i = 0; i <= daysAhead; i++) {
    const dateStr = addDaysToDate(today, i);
    const [y, m, d] = dateStr.split("-").map(Number);
    const utcDate = new Date(Date.UTC(y, m - 1, d));
    const weekday = weekdayFmt.format(utcDate).replace(".", "").toUpperCase();
    const ddMm = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;

    options.push({
      date: dateStr,
      topLabel: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : weekday,
      ddMm,
      isToday: i === 0,
      isTomorrow: i === 1
    });
  }
  return options;
}
