/**
 * Campanhas: públicos, link rastreado, legenda do Instagram e resultado.
 * Funções puras (sem banco) para poderem ser testadas e usadas no cliente e no servidor.
 */

export const CAMPAIGN_AUDIENCES = ["NENHUM", "TODOS", "SEM_RETORNO_30", "SEM_RETORNO_60", "FALTOU", "FIEIS"] as const;
export type CampaignAudience = (typeof CAMPAIGN_AUDIENCES)[number];

export const AUDIENCE_LABELS: Record<CampaignAudience, { label: string; hint: string }> = {
  NENHUM: { label: "Só Instagram", hint: "Não envia e-mail; a campanha vive no link e no cupom." },
  TODOS: { label: "Todos os clientes", hint: "Todos que têm e-mail e não pediram para sair." },
  SEM_RETORNO_30: { label: "Sem voltar há 30 dias", hint: "Última visita há mais de 30 dias." },
  SEM_RETORNO_60: { label: "Sem voltar há 60 dias", hint: "Clientes quase perdidos: mais de 60 dias." },
  FALTOU: { label: "Já faltaram", hint: "Têm ao menos uma falta registrada." },
  FIEIS: { label: "Clientes fiéis", hint: "3 cortes ou mais." }
};

export const TRAFFIC_SOURCES = ["instagram", "email", "link"] as const;
export type TrafficSource = (typeof TRAFFIC_SOURCES)[number];

export interface AudienceCustomer {
  email: string | null;
  last_visit_at: string | null;
  total_cuts: number;
  total_no_shows: number;
  marketing_opt_out?: boolean | null;
}

/** Cupom: só letras e números, maiúsculo, 3 a 20 caracteres. */
export function normalizeCampaignCode(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 20);
}

export function isValidCampaignCode(code: string): boolean {
  return /^[A-Z0-9]{3,20}$/.test(code);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

/** O cliente entra no público da campanha (para e-mail)? */
export function matchesAudience(c: AudienceCustomer, audience: CampaignAudience, nowIso: string): boolean {
  if (audience === "NENHUM") return false;
  if (!c.email || c.marketing_opt_out) return false;
  switch (audience) {
    case "TODOS":
      return true;
    case "SEM_RETORNO_30":
      return Boolean(c.last_visit_at) && daysBetween(c.last_visit_at as string, nowIso) > 30;
    case "SEM_RETORNO_60":
      return Boolean(c.last_visit_at) && daysBetween(c.last_visit_at as string, nowIso) > 60;
    case "FALTOU":
      return (c.total_no_shows || 0) > 0;
    case "FIEIS":
      return (c.total_cuts || 0) >= 3;
  }
}

/** Link de agendamento com o cupom e a origem (instagram, email...). */
export function campaignLink(opts: { origin: string; branchSlug?: string | null; code: string; source: TrafficSource }): string {
  const base = opts.origin.replace(/\/+$/, "");
  const path = opts.branchSlug ? `/u/${encodeURIComponent(opts.branchSlug)}` : "/";
  const params = new URLSearchParams({ c: opts.code, origem: opts.source });
  return `${base}${path}?${params.toString()}`;
}

export function formatPct(pct: number): string {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1).replace(".", ",")}%`;
}

function formatDayMonth(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/** Legenda pronta para o post/Story. */
export function instagramCaption(c: {
  shopName: string;
  headline: string;
  message: string;
  code: string;
  discountPct: number;
  endsOn: string;
}): string {
  const lines = [c.headline.trim()];
  if (c.message.trim()) lines.push("", c.message.trim());
  lines.push("");
  if (c.discountPct > 0) {
    lines.push(`🎟️ Use o cupom ${c.code} e ganhe ${formatPct(c.discountPct)} de desconto.`);
  }
  lines.push(`📅 Válido até ${formatDayMonth(c.endsOn)}.`);
  lines.push("👉 Agende pelo link da bio — leva menos de 1 minuto.");
  const tag = c.shopName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");
  lines.push("", `#barbearia #barber #${tag || "barbearia"}`);
  return lines.join("\n");
}

export interface CampaignBooking {
  status: string;
  price_snapshot: number;
  discount_amount: number | null;
  traffic_source: string | null;
}

/** Resultado da campanha: visitas, agendamentos, faturamento (só concluídos) e desconto dado. */
export function summarizeCampaign(visits: { source: string }[], bookings: CampaignBooking[]) {
  const bySource: Record<TrafficSource, { visits: number; bookings: number }> = {
    instagram: { visits: 0, bookings: 0 },
    email: { visits: 0, bookings: 0 },
    link: { visits: 0, bookings: 0 }
  };
  for (const v of visits) {
    const s = (TRAFFIC_SOURCES as readonly string[]).includes(v.source) ? (v.source as TrafficSource) : "link";
    bySource[s].visits += 1;
  }
  let revenue = 0;
  let discount = 0;
  let completed = 0;
  let cancelled = 0;
  for (const b of bookings) {
    const s = (TRAFFIC_SOURCES as readonly string[]).includes(b.traffic_source || "")
      ? (b.traffic_source as TrafficSource)
      : "link";
    bySource[s].bookings += 1;
    if (b.status === "CONCLUIDO") {
      completed += 1;
      const d = Math.min(Number(b.price_snapshot) || 0, Math.max(0, Number(b.discount_amount) || 0));
      revenue += (Number(b.price_snapshot) || 0) - d;
      discount += d;
    }
    if (b.status === "CANCELADO" || b.status === "NO_SHOW") cancelled += 1;
  }
  const totalVisits = visits.length;
  const totalBookings = bookings.length;
  return {
    visits: totalVisits,
    bookings: totalBookings,
    completed,
    cancelled,
    revenue: Math.round(revenue * 100) / 100,
    discount: Math.round(discount * 100) / 100,
    conversion: totalVisits > 0 ? Math.round((totalBookings / totalVisits) * 1000) / 10 : 0,
    bySource
  };
}
