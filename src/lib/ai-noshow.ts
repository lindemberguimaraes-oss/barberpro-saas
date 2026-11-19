import type { AppointmentOrigin, RiskLevel } from "@/types/database";
import { getSaoPauloNow } from "./time-slots.ts";

export interface NoShowInput {
  totalCuts: number;
  totalNoShows: number;
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  origin: AppointmentOrigin;
  hasReminderOptIn: boolean;
}

export interface NoShowPrediction {
  score: number;
  level: RiskLevel;
  reasons: string[];
}

/**
 * Modelo logístico calibrado para previsão de No-Show em barbearias.
 * Retorna score entre 0.050 e 0.950 e nível (BAIXO, MEDIO, ALTO).
 * Utiliza getSaoPauloNow() com offset -03:00 para manter antecedência independente do fuso do servidor.
 */
export function predictNoShowRisk(input: NoShowInput): NoShowPrediction {
  let logOdds = -2.0; // Base ~12%
  const reasons: string[] = [];

  // 1. Fidelidade e histórico de comparecimento
  if (input.totalCuts === 0 && input.totalNoShows === 0) {
    logOdds += 0.85;
    reasons.push("Primeira visita registrada (sem histórico prévio)");
  } else if (input.totalCuts >= 5 && input.totalNoShows === 0) {
    logOdds -= 1.1;
    reasons.push("Cliente fiel sem faltas anteriores");
  }

  // 2. Histórico de faltas anteriores
  if (input.totalNoShows > 0) {
    const rate = input.totalCuts > 0 ? input.totalNoShows / (input.totalCuts + input.totalNoShows) : 0.5;
    logOdds += input.totalNoShows * 0.85 + rate * 1.1;
    reasons.push(`Histórico com ${input.totalNoShows} falta(s) anterior(es)`);
  }

  // 3. Antecedência do agendamento no fuso America/Sao_Paulo (-03:00)
  const target = new Date(`${input.appointmentDate}T${input.startTime.slice(0, 5)}:00-03:00`);
  const nowSP = getSaoPauloNow();
  const nowDate = new Date(`${nowSP.date}T${nowSP.time}:00-03:00`);
  const diffHours = Math.max(0, (target.getTime() - nowDate.getTime()) / (1000 * 60 * 60));

  if (diffHours > 48) {
    logOdds += 0.75;
    reasons.push("Agendamento com mais de 48h de antecedência");
  } else if (diffHours <= 6) {
    logOdds -= 0.6;
    reasons.push("Agendamento de curto prazo (mesmo dia)");
  }

  // 4. Lembrete / canal
  if (!input.hasReminderOptIn) {
    logOdds += 1.15;
    reasons.push("Sem aceite de lembrete prévio");
  } else {
    logOdds -= 0.75;
  }

  if (input.origin === "MANUAL_CRM") {
    logOdds -= 0.25;
  }

  const rawProb = 1 / (1 + Math.exp(-logOdds));
  const score = Number(Math.min(Math.max(rawProb, 0.05), 0.95).toFixed(3));
  const level: RiskLevel = score >= 0.55 ? "ALTO" : score >= 0.25 ? "MEDIO" : "BAIXO";

  return { score, level, reasons };
}
