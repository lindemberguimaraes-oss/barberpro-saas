import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysToDate,
  computeEndTime,
  generateWorkingSlotsForDate,
  getRelevantSlotsForDate,
  getSaoPauloNow,
  hasTimeOverlap,
  isDateBeyondBookingWindow,
  isSlotInPast
} from "../src/lib/time-slots.ts";
import {
  calculateCommissionAmount,
  calculateNetAppointmentTotal,
  summarizeFinancePeriod
} from "../src/lib/finance.ts";
import { slugifyBranchName } from "../src/lib/slug.ts";
import { parseDeviceLabel } from "../src/lib/audit.ts";
import { predictNoShowRisk } from "../src/lib/ai-noshow.ts";

test("hasTimeOverlap detects collisions and permits back-to-back boundaries", () => {
  assert.equal(hasTimeOverlap("10:00", "10:45", "10:30", "11:15"), true);
  assert.equal(hasTimeOverlap("10:00", "10:45", "09:30", "10:15"), true);
  assert.equal(hasTimeOverlap("10:00", "10:45", "10:45", "11:30"), false);
  assert.equal(computeEndTime("20:30", 45), "21:15");
});

test("generateWorkingSlotsForDate respects branch hours, barber schedule and lunch breaks", () => {
  const branchHours = {
    "0": { enabled: false, start: "09:00", end: "14:00", break_start: null, break_end: null },
    "2": { enabled: true, start: "09:00", end: "20:00", break_start: "12:30", break_end: "13:30" }
  };
  const barberSchedule = {
    "0": { enabled: true, start: "09:00", end: "13:00", break_start: null, break_end: null },
    "2": { enabled: true, start: "10:00", end: "18:00", break_start: null, break_end: null }
  };

  // Sunday 2026-11-22: branch is closed -> 0 slots regardless of barber
  const sun = generateWorkingSlotsForDate("2026-11-22", barberSchedule, branchHours);
  assert.equal(sun.slots.length, 0);
  assert.match(sun.closedReason || "", /fechada/i);

  // Tuesday 2026-11-17: intersects branch (09-20) and barber (10-18) -> 10:00..17:30 excluding 12:30 and 13:00
  const tue = generateWorkingSlotsForDate("2026-11-17", barberSchedule, branchHours);
  assert.equal(tue.slots[0], "10:00");
  assert.equal(tue.slots[tue.slots.length - 1], "17:30");
  assert.equal(tue.slots.includes("12:30"), false);
  assert.equal(tue.slots.includes("13:00"), false);
  assert.equal(tue.slots.includes("12:00"), true);
  assert.equal(tue.slots.includes("13:30"), true);
});

test("São Paulo date window enforces D+0..D+5 and rejects past dates", () => {
  const today = getSaoPauloNow().date;
  const yesterday = addDaysToDate(today, -1);
  const d5 = addDaysToDate(today, 5);
  const d6 = addDaysToDate(today, 6);

  assert.equal(isSlotInPast(yesterday, "23:59"), true);
  assert.equal(isDateBeyondBookingWindow(d5), false);
  assert.equal(isDateBeyondBookingWindow(d6), true);
  assert.deepEqual(getRelevantSlotsForDate(d6), []);
  assert.equal(getRelevantSlotsForDate(d5).length > 0, true);
});

test("Finance calculations handle discounts, commission snapshots and net cash balance", () => {
  assert.equal(calculateNetAppointmentTotal(45, 5), 40);
  assert.equal(calculateNetAppointmentTotal(45, 100), 0); // discount cannot go negative
  assert.equal(calculateCommissionAmount(49.9, 33.33), 16.63);

  const summary = summarizeFinancePeriod({
    collaborators: [
      { id: "b1", full_name: "Lucas", commission_pct: 50 },
      { id: "b2", full_name: "Pedro", commission_pct: 40 }
    ],
    appointments: [
      {
        collaborator_id: "b1",
        status: "CONCLUIDO",
        price_snapshot: 100,
        discount_amount: 10,
        commission_pct_snapshot: 50,
        commission_amount: 45,
        payment_method: "PIX"
      },
      {
        collaborator_id: "b2",
        status: "CONCLUIDO",
        price_snapshot: 50,
        discount_amount: 0,
        commission_pct_snapshot: null,
        commission_amount: null,
        payment_method: "DINHEIRO"
      },
      {
        collaborator_id: "b1",
        status: "CANCELADO",
        price_snapshot: 80,
        discount_amount: 0,
        commission_pct_snapshot: null,
        commission_amount: null,
        payment_method: null
      }
    ],
    sales: [{ total_price: 45, payment_method: "PIX" }],
    movements: [
      { movement_type: "ENTRADA", amount: 50, payment_method: "DINHEIRO" },
      { movement_type: "DESPESA", amount: 30, payment_method: "DINHEIRO" },
      { movement_type: "SANGRIA", amount: 20, payment_method: "DINHEIRO" },
      { movement_type: "ESTORNO", amount: 15, payment_method: "PIX" }
    ]
  });

  assert.equal(summary.completedCount, 2);
  assert.equal(summary.serviceGrossRevenue, 150);
  assert.equal(summary.serviceDiscounts, 10);
  assert.equal(summary.serviceNetRevenue, 140);
  assert.equal(summary.productRevenue, 45);
  assert.equal(summary.commissionsTotal, 65); // 45 (b1) + 20 (40% of 50 for b2)
  assert.equal(summary.netCashBalance, 105); // 140 + 45 + 50 - 65 - 30 - 20 - 15
  assert.equal(summary.paymentMethodTotals.PIX, 135); // 90 + 45
  assert.equal(summary.paymentMethodTotals.DINHEIRO, 50);
});

test("Branch slugs, device parsing and No-Show prediction work deterministically", () => {
  assert.equal(slugifyBranchName("São João — Unidade Centro!"), "sao-joao-unidade-centro");
  assert.equal(
    parseDeviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0"),
    "Windows • Chrome"
  );
  assert.equal(
    parseDeviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1"),
    "iPhone (iOS) • Safari"
  );

  const lowRisk = predictNoShowRisk({
    totalCuts: 10,
    totalNoShows: 0,
    appointmentDate: getSaoPauloNow().date,
    startTime: "18:00",
    origin: "MANUAL_CRM",
    hasReminderOptIn: true
  });
  const highRisk = predictNoShowRisk({
    totalCuts: 0,
    totalNoShows: 3,
    appointmentDate: addDaysToDate(getSaoPauloNow().date, 5),
    startTime: "10:00",
    origin: "ONLINE",
    hasReminderOptIn: false
  });
  assert.ok(lowRisk.score < highRisk.score);
  assert.equal(highRisk.level, "ALTO");
});

test("summarizeFinancePeriod handles empty period and negative discount guards safely", () => {
  const emptySummary = summarizeFinancePeriod({
    appointments: [],
    sales: [],
    movements: [],
    collaborators: []
  });
  assert.equal(emptySummary.completedCount, 0);
  assert.equal(emptySummary.netCashBalance, 0);
  assert.deepEqual(emptySummary.barberBreakdown, []);

  assert.equal(calculateNetAppointmentTotal(50, -10), 50);
  assert.equal(calculateCommissionAmount(100, 150), 100);
});

test("Telefone em formato único: o mesmo cliente é reconhecido de qualquer jeito que digitar", async () => {
  const { canonicalBrazilPhone, phoneDigits, normalizeEmail } = await import("../src/lib/phone.ts");

  const variantes = ["85988887777", "(85) 98888-7777", "+55 85 98888-7777", "55 (85) 98888 7777", " 85 9 8888-7777 "];
  for (const v of variantes) {
    assert.equal(canonicalBrazilPhone(v), "(85) 98888-7777", `variação: ${v}`);
    assert.equal(phoneDigits(v), "85988887777");
  }
  assert.equal(canonicalBrazilPhone("8533330000"), "(85) 3333-0000");
  assert.equal(canonicalBrazilPhone("12345"), "12345");
  assert.equal(normalizeEmail("  Joao.Silva@Gmail.COM "), "joao.silva@gmail.com");
});

test("Despesas: vencimento das contas fixas e dia pendente do checklist diário", async () => {
  const { dueDateFor, fixedExpenseStatus, pendingChecklistDate, refMonthOf } = await import("../src/lib/expenses.ts");

  assert.equal(refMonthOf("2026-11-19"), "2026-11-01");
  assert.equal(dueDateFor("2026-02-01", 31), "2026-02-28");
  assert.equal(dueDateFor("2026-11-01", 5), "2026-11-05");
  assert.equal(fixedExpenseStatus({ paid: false, today: "2026-11-19", dueDate: "2026-11-05" }), "VENCIDA");
  assert.equal(fixedExpenseStatus({ paid: false, today: "2026-11-19", dueDate: "2026-11-19" }), "VENCE_HOJE");
  assert.equal(fixedExpenseStatus({ paid: true, today: "2026-11-19", dueDate: "2026-11-05" }), "PAGA");

  const open = () => true;
  const base = { today: "2026-11-19", checkTime: "19:00:00", isOpenOn: open };
  // Antes do horário e sem histórico: nada pendente
  assert.equal(pendingChecklistDate({ ...base, nowTime: "18:59", answeredDates: new Set(), firstAnsweredDate: null }), null);
  // Depois do horário: hoje
  assert.equal(pendingChecklistDate({ ...base, nowTime: "19:00", answeredDates: new Set(), firstAnsweredDate: null }), "2026-11-19");
  // Ontem sem resposta (filial já usa): cobra ontem primeiro, mesmo antes do horário
  assert.equal(pendingChecklistDate({ ...base, nowTime: "09:00", answeredDates: new Set(), firstAnsweredDate: "2026-11-10" }), "2026-11-18");
  // Começou a usar hoje: não cobra ontem (antes do recurso existir)
  assert.equal(pendingChecklistDate({ ...base, nowTime: "19:30", answeredDates: new Set(["2026-11-19"]), firstAnsweredDate: "2026-11-19" }), null);
  // Ontem respondido, hoje ainda não chegou a hora
  assert.equal(pendingChecklistDate({ ...base, nowTime: "09:00", answeredDates: new Set(["2026-11-18"]), firstAnsweredDate: "2026-11-10" }), null);
  // Filial fechada ontem: não cobra
  assert.equal(
    pendingChecklistDate({ ...base, nowTime: "09:00", answeredDates: new Set(), firstAnsweredDate: "2026-11-10", isOpenOn: (d) => d !== "2026-11-18" }),
    null
  );
});

test("campanhas: cupom, público, link rastreado, legenda e resultado", async () => {
  const { normalizeCampaignCode, isValidCampaignCode, matchesAudience, campaignLink, instagramCaption, summarizeCampaign } =
    await import("../src/lib/campaigns.ts");

  // Cupom: sem acento, espaço ou símbolo, sempre maiúsculo
  assert.equal(normalizeCampaignCode("Volta às aulas 10%"), "VOLTAASAULAS10");
  assert.equal(isValidCampaignCode("AB"), false);
  assert.equal(isValidCampaignCode("VOLTA10"), true);

  // Públicos de e-mail
  const now = "2026-11-19T12:00:00.000Z";
  const base = { email: "a@b.com", last_visit_at: "2026-10-01T12:00:00.000Z", total_cuts: 1, total_no_shows: 0 };
  assert.equal(matchesAudience(base, "SEM_RETORNO_30", now), true); // 49 dias
  assert.equal(matchesAudience(base, "SEM_RETORNO_60", now), false);
  assert.equal(matchesAudience({ ...base, email: null }, "TODOS", now), false); // sem e-mail
  assert.equal(matchesAudience({ ...base, marketing_opt_out: true }, "TODOS", now), false); // pediu para sair
  assert.equal(matchesAudience(base, "NENHUM", now), false); // campanha só de Instagram
  assert.equal(matchesAudience({ ...base, total_no_shows: 1 }, "FALTOU", now), true);
  assert.equal(matchesAudience({ ...base, total_cuts: 3 }, "FIEIS", now), true);

  // Link: filial e origem
  assert.equal(
    campaignLink({ origin: "https://x.web.app/", branchSlug: "messejana", code: "VOLTA10", source: "instagram" }),
    "https://x.web.app/u/messejana?c=VOLTA10&origem=instagram"
  );
  assert.equal(campaignLink({ origin: "https://x.web.app", code: "VOLTA10", source: "email" }), "https://x.web.app/?c=VOLTA10&origem=email");

  // Legenda menciona cupom, desconto e validade
  const caption = instagramCaption({ shopName: "Peaky Blinders", headline: "Corte com desconto", message: "", code: "VOLTA10", discountPct: 10, endsOn: "2026-12-05" });
  assert.match(caption, /VOLTA10/);
  assert.match(caption, /10% de desconto/);
  assert.match(caption, /05\/12/);

  // Resultado: faturamento só de concluídos, líquido do desconto; conversão = agendamentos / visitas
  const r = summarizeCampaign(
    [{ source: "instagram" }, { source: "instagram" }, { source: "email" }, { source: "x" }],
    [
      { status: "CONCLUIDO", price_snapshot: 50, discount_amount: 5, traffic_source: "instagram" },
      { status: "CONFIRMADO", price_snapshot: 50, discount_amount: 5, traffic_source: "email" }
    ]
  );
  assert.equal(r.visits, 4);
  assert.equal(r.bookings, 2);
  assert.equal(r.revenue, 45);
  assert.equal(r.discount, 5);
  assert.equal(r.conversion, 50);
  assert.equal(r.bySource.instagram.visits, 2);
  assert.equal(r.bySource.link.visits, 1);
  assert.equal(r.bySource.email.bookings, 1);
});
