import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  computeEndTime,
  generateWorkingSlotsForDate,
  getRelevantSlotsForDate,
  getSaoPauloNow,
  hasTimeOverlap,
  type TimeSlotOption
} from "@/lib/time-slots";
import type { WeeklySchedule } from "@/types/database";

export const dynamic = "force-dynamic";

interface BusySlotRow {
  collaborator_id: string;
  start_time: string;
  end_time: string;
}

interface BarberScheduleRow {
  id: string;
  branch_id: string | null;
  work_schedule: WeeklySchedule | null;
}

interface BranchScheduleRow {
  id: string;
  business_hours: WeeklySchedule | null;
}

function buildSlotStatusList(
  relevantSlots: string[],
  busy: { start_time: string; end_time: string }[],
  durationMinutes: number
): TimeSlotOption[] {
  return relevantSlots.map((slot) => {
    const slotEnd = computeEndTime(slot, durationMinutes);
    const isOccupied = busy.some((item) =>
      hasTimeOverlap(slot, slotEnd, item.start_time, item.end_time)
    );
    return {
      time: slot,
      status: isOccupied ? "occupied" : "available"
    };
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const barberId = searchParams.get("barberId");
  const date = searchParams.get("date");
  const serviceId = searchParams.get("serviceId");

  if (!date) {
    return NextResponse.json({ error: "Parâmetro date é obrigatório." }, { status: 400 });
  }

  try {
    const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? getSupabaseAdmin() : await createClient();

    let durationMinutes = 45;
    if (serviceId) {
      const { data: service } = await db
        .from("services")
        .select("duration_minutes")
        .eq("id", serviceId)
        .single();
      if (service?.duration_minutes) {
        durationMinutes = service.duration_minutes;
      }
    }

    const saoPauloNow = getSaoPauloNow();
    const noCacheHeaders = { "Cache-Control": "no-store, max-age=0" };
    const requestedBarberId = !barberId || barberId === "ALL" ? null : barberId;

    const [{ data: busyRows, error: busyErr }, { data: barbers }, { data: branches }] =
      await Promise.all([
        db.rpc("get_busy_slots", { p_date: date, p_barber_id: requestedBarberId }),
        db
          .from("barber_profiles_public")
          .select("id, branch_id, work_schedule")
          .eq("active", true),
        db.from("branches").select("id, business_hours").eq("active", true)
      ]);

    if (busyErr) {
      return NextResponse.json({ error: busyErr.message }, { status: 500, headers: noCacheHeaders });
    }

    const existing = (busyRows || []) as BusySlotRow[];
    const branchList = (branches || []) as BranchScheduleRow[];
    const branchMap = new Map<string, WeeklySchedule | null>();
    for (const br of branchList) {
      branchMap.set(br.id, br.business_hours || null);
    }
    const defaultBranchHours = branchList[0]?.business_hours || null;

    const barberList = (barbers || []) as BarberScheduleRow[];

    if (!barberId || barberId === "ALL") {
      const busyByBarber: Record<string, BusySlotRow[]> = {};
      for (const row of existing) {
        if (!busyByBarber[row.collaborator_id]) busyByBarber[row.collaborator_id] = [];
        busyByBarber[row.collaborator_id].push(row);
      }

      const barbersAvailability: Record<string, string[]> = {};
      const barbersSlots: Record<string, TimeSlotOption[]> = {};
      const barbersClosedReasons: Record<string, string | null> = {};

      for (const b of barberList) {
        const branchHours = b.branch_id
          ? branchMap.get(b.branch_id) ?? defaultBranchHours
          : defaultBranchHours;

        const working = generateWorkingSlotsForDate(date, b.work_schedule, branchHours);
        const relevant = getRelevantSlotsForDate(date, working.slots);
        const busy = busyByBarber[b.id] || [];
        const slotList = buildSlotStatusList(relevant, busy, durationMinutes);

        barbersSlots[b.id] = slotList;
        barbersAvailability[b.id] = slotList
          .filter((s) => s.status === "available")
          .map((s) => s.time);
        barbersClosedReasons[b.id] = working.closedReason;
      }

      return NextResponse.json(
        {
          date,
          now: saoPauloNow,
          durationMinutes,
          barbersAvailability,
          barbersSlots,
          barbersClosedReasons
        },
        { headers: noCacheHeaders }
      );
    }

    const targetBarber = barberList.find((b) => b.id === barberId);
    const branchHours = targetBarber?.branch_id
      ? branchMap.get(targetBarber.branch_id) ?? defaultBranchHours
      : defaultBranchHours;

    const working = generateWorkingSlotsForDate(date, targetBarber?.work_schedule, branchHours);
    const relevant = getRelevantSlotsForDate(date, working.slots);
    const slots = buildSlotStatusList(relevant, existing, durationMinutes);
    const availableSlots = slots.filter((s) => s.status === "available").map((s) => s.time);

    return NextResponse.json(
      {
        date,
        now: saoPauloNow,
        barberId,
        durationMinutes,
        availableSlots,
        slots,
        closedReason: working.closedReason
      },
      { headers: noCacheHeaders }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
