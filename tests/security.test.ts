import test from "node:test";
import assert from "node:assert/strict";
import { predictNoShowRisk } from "../src/lib/ai-noshow.ts";
import { canProfileAccessBranch, resolveScopedBranchId } from "../src/lib/branch-access.ts";
import { addDaysToDate, getSaoPauloNow } from "../src/lib/time-slots.ts";

test("AI No-Show usa fuso São Paulo (não UTC do servidor) e diferencia curto prazo vs +48h", () => {
  const nowSP = getSaoPauloNow();
  const farFutureSP = addDaysToDate(nowSP.date, 3);

  const sameDaySoon = predictNoShowRisk({
    totalCuts: 1,
    totalNoShows: 0,
    appointmentDate: nowSP.date,
    startTime: nowSP.time,
    origin: "ONLINE",
    hasReminderOptIn: false
  });

  const farFuture = predictNoShowRisk({
    totalCuts: 1,
    totalNoShows: 0,
    appointmentDate: farFutureSP,
    startTime: "10:00",
    origin: "ONLINE",
    hasReminderOptIn: false
  });

  assert.ok(
    sameDaySoon.score < farFuture.score,
    `Mesmo dia/curto prazo (${sameDaySoon.score}) deve ter risco menor que +48h (${farFuture.score})`
  );
  assert.ok(
    farFuture.reasons.some((r) => r.includes("48h")),
    "Agendamento D+3 deve registrar justificativa de antecedência > 48h"
  );
});

test("Isolamento multi-filial bloqueia escrita/acesso cross-filial para Gerente e Colaborador", () => {
  const branchA = "11111111-1111-1111-1111-111111111111";
  const branchB = "22222222-2222-2222-2222-222222222222";

  const master = { role: "MASTER" as const, branch_id: null };
  const adminA = { role: "ADMIN" as const, branch_id: branchA };
  const barberA = { role: "COLABORADOR" as const, branch_id: branchA };

  assert.equal(canProfileAccessBranch(master, branchA), true);
  assert.equal(canProfileAccessBranch(master, branchB), true);
  assert.equal(canProfileAccessBranch(adminA, branchA), true);
  assert.equal(canProfileAccessBranch(adminA, branchB), false);
  assert.equal(canProfileAccessBranch(barberA, branchB), false);

  assert.deepEqual(resolveScopedBranchId(adminA, branchB), { allowed: false });
  assert.deepEqual(resolveScopedBranchId(adminA, branchA), { allowed: true, branchId: branchA });
  assert.deepEqual(resolveScopedBranchId(master, branchB), { allowed: true, branchId: branchB });
});

test("Protocolo usa gerador criptográfico e colisão de UNIQUE não é confundida com conflito de horário", async () => {
  const { generateProtocolCode, isProtocolCollision, isSlotConflict } = await import("../src/lib/protocol.ts");

  const codes = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const code = generateProtocolCode();
    assert.match(code, /^AG-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{3}$/);
    codes.add(code);
  }
  assert.ok(codes.size > 1990, "códigos devem ser praticamente únicos");

  const protocolDup = {
    code: "23505",
    message: 'duplicate key value violates unique constraint "appointments_protocol_code_key"'
  };
  const slotTaken = {
    code: "23505",
    message: "HORARIO_INDISPONIVEL: Já existe um agendamento neste intervalo para o profissional."
  };
  assert.equal(isProtocolCollision(protocolDup), true);
  assert.equal(isSlotConflict(protocolDup), false);
  assert.equal(isProtocolCollision(slotTaken), false);
  assert.equal(isSlotConflict(slotTaken), true);
  assert.equal(isSlotConflict(null), false);
});

test("Termo de busca não consegue injetar condições no filtro .or() do PostgREST", async () => {
  const { sanitizeSearchTerm } = await import("../src/lib/search.ts");

  assert.equal(sanitizeSearchTerm("  joao  silva "), "joao silva");
  assert.equal(sanitizeSearchTerm("joao@mail.com"), "joao@mail.com");
  const injected = sanitizeSearchTerm("x%,id.neq.0),or(email.not.is.null");
  assert.ok(!/[,()%]/.test(injected), `não deve conter , ( ) %: ${injected}`);
  assert.equal(sanitizeSearchTerm(null), "");
  assert.equal(sanitizeSearchTerm("a".repeat(200)).length, 80);
});
