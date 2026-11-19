import { randomInt } from "node:crypto";

// Sem caracteres ambíguos (0/O, 1/I/L) para facilitar a digitação do cliente.
const PROTOCOL_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function randomChunk(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += PROTOCOL_ALPHABET[randomInt(PROTOCOL_ALPHABET.length)];
  }
  return out;
}

/**
 * Gera protocolo no formato AG-XXXX-XXX (31^7 ≈ 27 bilhões de combinações),
 * usando gerador criptográfico em vez de Math.random + relógio.
 */
export function generateProtocolCode(): string {
  return `AG-${randomChunk(4)}-${randomChunk(3)}`;
}

export const MAX_PROTOCOL_ATTEMPTS = 3;

/**
 * Diferencia colisão do UNIQUE de protocol_code (deve gerar novo código e tentar de novo)
 * do conflito de horário levantado pelo trigger anti double-booking (também código 23505).
 */
export function isProtocolCollision(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === "23505" && Boolean(err.message?.includes("protocol_code"));
}

export function isSlotConflict(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.message?.includes("HORARIO_INDISPONIVEL")) return true;
  return err.code === "23505" && !isProtocolCollision(err);
}
