import type { Appointment, CashMovement, ProductSale, UserProfile } from "@/types/database";

/**
 * Computes net received amount for a service appointment after discount, clamped >= 0 and rounded to 2 decimals.
 */
export function calculateNetAppointmentTotal(price: number, discount = 0): number {
  const safePrice = Math.max(0, Number(price) || 0);
  const safeDiscount = Math.min(safePrice, Math.max(0, Number(discount) || 0));
  return Math.round((safePrice - safeDiscount) * 100) / 100;
}

/**
 * Computes rounded monetary commission from a net service total and percentage [0..100].
 */
export function calculateCommissionAmount(netTotal: number, commissionPct: number): number {
  const pct = Math.min(100, Math.max(0, Number(commissionPct) || 0));
  return Math.round(Math.max(0, netTotal) * (pct / 100) * 100) / 100;
}

export interface BarberCommissionRow {
  collaboratorId: string;
  name: string;
  commissionPct: number;
  completedCount: number;
  grossRevenue: number;
  discountsTotal: number;
  netRevenue: number;
  commissionTotal: number;
  houseShare: number;
}

export interface FinancePeriodSummary {
  completedCount: number;
  serviceGrossRevenue: number;
  serviceDiscounts: number;
  serviceNetRevenue: number;
  productRevenue: number;
  manualInflows: number;
  expensesTotal: number;
  withdrawalsTotal: number;
  refundsTotal: number;
  commissionsTotal: number;
  netCashBalance: number;
  barberBreakdown: BarberCommissionRow[];
  paymentMethodTotals: Record<string, number>;
}

/**
 * Aggregates concluded service revenue, PDV sales, cash movements and barber commissions
 * cleanly separating gross sold vs discounts vs net cash vs barber payouts.
 */
export function summarizeFinancePeriod(params: {
  appointments: Pick<
    Appointment,
    | "collaborator_id"
    | "status"
    | "price_snapshot"
    | "discount_amount"
    | "commission_pct_snapshot"
    | "commission_amount"
    | "payment_method"
  >[];
  sales: Pick<ProductSale, "total_price" | "payment_method">[];
  movements: Pick<CashMovement, "movement_type" | "amount" | "payment_method">[];
  collaborators: Pick<UserProfile, "id" | "full_name" | "commission_pct">[];
}): FinancePeriodSummary {
  const collabMap = new Map(params.collaborators.map((c) => [c.id, c]));
  const barberAgg = new Map<string, BarberCommissionRow>();
  const paymentMethodTotals: Record<string, number> = {};

  let completedCount = 0;
  let serviceGrossRevenue = 0;
  let serviceDiscounts = 0;
  let serviceNetRevenue = 0;
  let commissionsTotal = 0;

  for (const app of params.appointments) {
    if (app.status !== "CONCLUIDO") continue;
    completedCount += 1;

    const gross = Math.max(0, Number(app.price_snapshot) || 0);
    const discount = Math.min(gross, Math.max(0, Number(app.discount_amount) || 0));
    const net = calculateNetAppointmentTotal(gross, discount);

    const collab = collabMap.get(app.collaborator_id);
    const pct =
      app.commission_pct_snapshot !== null && app.commission_pct_snapshot !== undefined
        ? Number(app.commission_pct_snapshot)
        : Number(collab?.commission_pct ?? 50);

    const commission =
      app.commission_amount !== null && app.commission_amount !== undefined
        ? Math.round(Number(app.commission_amount) * 100) / 100
        : calculateCommissionAmount(net, pct);

    serviceGrossRevenue += gross;
    serviceDiscounts += discount;
    serviceNetRevenue += net;
    commissionsTotal += commission;

    const payKey = app.payment_method || "NAO_INFORMADO";
    paymentMethodTotals[payKey] = Math.round(((paymentMethodTotals[payKey] || 0) + net) * 100) / 100;

    const row = barberAgg.get(app.collaborator_id) || {
      collaboratorId: app.collaborator_id,
      name: collab?.full_name || "Profissional",
      commissionPct: pct,
      completedCount: 0,
      grossRevenue: 0,
      discountsTotal: 0,
      netRevenue: 0,
      commissionTotal: 0,
      houseShare: 0
    };

    row.completedCount += 1;
    row.grossRevenue = Math.round((row.grossRevenue + gross) * 100) / 100;
    row.discountsTotal = Math.round((row.discountsTotal + discount) * 100) / 100;
    row.netRevenue = Math.round((row.netRevenue + net) * 100) / 100;
    row.commissionTotal = Math.round((row.commissionTotal + commission) * 100) / 100;
    row.houseShare = Math.round((row.netRevenue - row.commissionTotal) * 100) / 100;
    barberAgg.set(app.collaborator_id, row);
  }

  let productRevenue = 0;
  for (const s of params.sales) {
    const val = Math.max(0, Number(s.total_price) || 0);
    productRevenue += val;
    const payKey = s.payment_method || "NAO_INFORMADO";
    paymentMethodTotals[payKey] = Math.round(((paymentMethodTotals[payKey] || 0) + val) * 100) / 100;
  }

  let manualInflows = 0;
  let expensesTotal = 0;
  let withdrawalsTotal = 0;
  let refundsTotal = 0;

  for (const m of params.movements) {
    const amt = Math.max(0, Number(m.amount) || 0);
    if (m.movement_type === "ENTRADA") {
      manualInflows += amt;
    } else if (m.movement_type === "DESPESA") {
      expensesTotal += amt;
    } else if (m.movement_type === "SANGRIA") {
      withdrawalsTotal += amt;
    } else if (m.movement_type === "ESTORNO") {
      refundsTotal += amt;
    }
  }

  const netCashBalance =
    Math.round(
      (serviceNetRevenue +
        productRevenue +
        manualInflows -
        commissionsTotal -
        expensesTotal -
        withdrawalsTotal -
        refundsTotal) *
        100
    ) / 100;

  return {
    completedCount,
    serviceGrossRevenue: Math.round(serviceGrossRevenue * 100) / 100,
    serviceDiscounts: Math.round(serviceDiscounts * 100) / 100,
    serviceNetRevenue: Math.round(serviceNetRevenue * 100) / 100,
    productRevenue: Math.round(productRevenue * 100) / 100,
    manualInflows: Math.round(manualInflows * 100) / 100,
    expensesTotal: Math.round(expensesTotal * 100) / 100,
    withdrawalsTotal: Math.round(withdrawalsTotal * 100) / 100,
    refundsTotal: Math.round(refundsTotal * 100) / 100,
    commissionsTotal: Math.round(commissionsTotal * 100) / 100,
    netCashBalance,
    barberBreakdown: Array.from(barberAgg.values()).sort((a, b) => b.netRevenue - a.netRevenue),
    paymentMethodTotals
  };
}
