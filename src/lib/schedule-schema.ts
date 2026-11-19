import { z } from "zod";

const hhmmRegex = /^\d{2}:\d{2}$/;

export const dayScheduleSchema = z.object({
  enabled: z.boolean(),
  start: z.string().regex(hhmmRegex, "Horário inicial inválido."),
  end: z.string().regex(hhmmRegex, "Horário final inválido."),
  break_start: z.string().regex(hhmmRegex).nullable().optional(),
  break_end: z.string().regex(hhmmRegex).nullable().optional()
});

export const weeklyScheduleSchema = z.record(z.string(), dayScheduleSchema);
