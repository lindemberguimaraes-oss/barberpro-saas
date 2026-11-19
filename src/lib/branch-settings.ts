import type { SupabaseClient } from "@supabase/supabase-js";
import type { BarbershopSettings } from "@/types/database";

/**
 * Resolves effective barbershop settings for a given branchId by combining:
 * 1) Custom `barbershop_settings` row for `branchId` (or global `branch_id IS NULL`), and
 * 2) Official `branches` fields (`name`, `address`, `phone`, `cnpj`) so receipts & confirmation
 *    emails always display the exact unit where the appointment happens.
 */
export async function resolveEffectiveBranchSettings(
  db: SupabaseClient,
  branchId: string | null | undefined
): Promise<BarbershopSettings | null> {
  const [{ data: globalRow }, { data: customRow }, { data: branchRow }] = await Promise.all([
    db.from("barbershop_settings").select("*").is("branch_id", null).limit(1).maybeSingle(),
    branchId
      ? db.from("barbershop_settings").select("*").eq("branch_id", branchId).maybeSingle()
      : Promise.resolve({ data: null }),
    branchId
      ? db
          .from("branches")
          .select("name, address, phone, opening_hours, cnpj")
          .eq("id", branchId)
          .maybeSingle()
      : Promise.resolve({ data: null })
  ]);

  const base = (customRow || globalRow) as BarbershopSettings | null;
  if (!base) return null;
  if (!branchRow) return base;

  return {
    ...base,
    name: customRow?.name || branchRow.name || base.name,
    address: customRow?.address || branchRow.address || base.address,
    phone: customRow?.phone || branchRow.phone || base.phone,
    opening_hours: customRow?.opening_hours || branchRow.opening_hours || base.opening_hours,
    cnpj: customRow?.cnpj || branchRow.cnpj || base.cnpj
  };
}
