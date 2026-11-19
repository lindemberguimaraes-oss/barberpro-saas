"use client";

import React from "react";
import { Clock, Copy } from "lucide-react";
import {
  DEFAULT_WEEKLY_SCHEDULE,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS
} from "@/lib/time-slots";
import type { DaySchedule, WeeklySchedule } from "@/types/database";

interface ScheduleEditorProps {
  title: string;
  value: WeeklySchedule | null;
  onChange: (next: WeeklySchedule | null) => void;
  allowInherit?: boolean;
  inheritLabel?: string;
}

function cloneDefault(): WeeklySchedule {
  return JSON.parse(JSON.stringify(DEFAULT_WEEKLY_SCHEDULE)) as WeeklySchedule;
}

export default function ScheduleEditor({
  title,
  value,
  onChange,
  allowInherit = false,
  inheritLabel = "Seguir horário padrão da filial"
}: ScheduleEditorProps) {
  const isInheriting = allowInherit && value === null;
  const schedule = value || cloneDefault();

  function updateDay(key: string, patch: Partial<DaySchedule>) {
    const current = schedule[key] || DEFAULT_WEEKLY_SCHEDULE[key];
    onChange({
      ...schedule,
      [key]: { ...current, ...patch }
    });
  }

  function applyPreset(preset: "mon_sat" | "mon_fri" | "all_days") {
    const next: WeeklySchedule = cloneDefault();
    for (const key of WEEKDAY_KEYS) {
      if (preset === "mon_sat") {
        next[key] = { ...next[key], enabled: key !== "0" };
      } else if (preset === "mon_fri") {
        next[key] = { ...next[key], enabled: key !== "0" && key !== "6" };
      } else {
        next[key] = { ...next[key], enabled: true };
      }
    }
    onChange(next);
  }

  function copyMondayToWeekdays() {
    const mon = schedule["1"] || DEFAULT_WEEKLY_SCHEDULE["1"];
    const next: WeeklySchedule = { ...schedule };
    for (const k of ["2", "3", "4", "5", "6"]) {
      next[k] = { ...mon };
    }
    onChange(next);
  }

  return (
    <div className="rounded-xl border border-line bg-ink-900 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-brass flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" /> {title}
        </span>

        {allowInherit && (
          <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isInheriting}
              onChange={(e) => onChange(e.target.checked ? null : cloneDefault())}
            />
            {inheritLabel}
          </label>
        )}
      </div>

      {isInheriting ? (
        <p className="text-[11px] text-gray-400">
          O profissional seguirá automaticamente os dias, horário de abertura/fechamento e pausa configurados na filial dele. Desmarque acima para definir escala individual.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <button
              type="button"
              onClick={() => applyPreset("mon_sat")}
              className="px-2 py-1 rounded bg-ink-800 border border-line hover:border-brass text-gray-300"
            >
              Seg–Sáb (09h–21h)
            </button>
            <button
              type="button"
              onClick={() => applyPreset("mon_fri")}
              className="px-2 py-1 rounded bg-ink-800 border border-line hover:border-brass text-gray-300"
            >
              Seg–Sex
            </button>
            <button
              type="button"
              onClick={() => applyPreset("all_days")}
              className="px-2 py-1 rounded bg-ink-800 border border-line hover:border-brass text-gray-300"
            >
              Dom–Sáb
            </button>
            <button
              type="button"
              onClick={copyMondayToWeekdays}
              className="px-2 py-1 rounded bg-brass/15 border border-brass/40 text-brass inline-flex items-center gap-1 ml-auto"
            >
              <Copy className="w-3 h-3" /> Copiar Seg → Sáb
            </button>
          </div>

          <div className="space-y-1.5">
            {WEEKDAY_KEYS.map((key) => {
              const day = schedule[key] || DEFAULT_WEEKLY_SCHEDULE[key];
              const label = WEEKDAY_LABELS[key];
              return (
                <div
                  key={key}
                  className={`rounded-lg border px-2.5 py-2 flex flex-wrap items-center gap-2 text-[11px] ${
                    day.enabled
                      ? "bg-ink-800 border-line"
                      : "bg-ink-900 border-ink-700 opacity-60"
                  }`}
                >
                  <label className="flex items-center gap-1.5 w-16 font-bold text-gray-200 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={day.enabled}
                      onChange={(e) => updateDay(key, { enabled: e.target.checked })}
                    />
                    {label.short}
                  </label>

                  {day.enabled ? (
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="text-gray-500">Das</span>
                        <input
                          type="time"
                          value={day.start}
                          onChange={(e) => updateDay(key, { start: e.target.value })}
                          className="rounded bg-ink-900 border border-line px-1.5 py-0.5 text-white"
                        />
                        <span className="text-gray-500">às</span>
                        <input
                          type="time"
                          value={day.end}
                          onChange={(e) => updateDay(key, { end: e.target.value })}
                          className="rounded bg-ink-900 border border-line px-1.5 py-0.5 text-white"
                        />
                      </div>

                      <div className="flex items-center gap-1 ml-auto">
                        <span className="text-gray-500">Pausa:</span>
                        <input
                          type="time"
                          value={day.break_start || ""}
                          onChange={(e) =>
                            updateDay(key, { break_start: e.target.value || null })
                          }
                          className="rounded bg-ink-900 border border-line px-1.5 py-0.5 text-white"
                        />
                        <span className="text-gray-500">–</span>
                        <input
                          type="time"
                          value={day.break_end || ""}
                          onChange={(e) =>
                            updateDay(key, { break_end: e.target.value || null })
                          }
                          className="rounded bg-ink-900 border border-line px-1.5 py-0.5 text-white"
                        />
                        {(day.break_start || day.break_end) && (
                          <button
                            type="button"
                            onClick={() => updateDay(key, { break_start: null, break_end: null })}
                            title="Sem pausa"
                            className="text-gray-400 hover:text-red-400 px-1 font-bold"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <span className="text-[11px] text-gray-500 italic">Fechado / Folga</span>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
