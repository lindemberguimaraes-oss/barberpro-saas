import { NextResponse } from "next/server";
import { getPublicPortalData } from "@/lib/public-portal-data";

export const dynamic = "force-dynamic";

/**
 * Barbearias clientes do BarberPro (aba "Barbearias" da vitrine), cada uma com as suas unidades.
 * Hoje o banco tem um cliente; a resposta já é uma lista para quando houver outros.
 */
export async function GET() {
  const data = await getPublicPortalData();
  const clients =
    data && data.brandSlug && data.units.length > 0
      ? [
          {
            slug: data.brandSlug,
            name: data.settings.name,
            slogan: data.settings.slogan || "",
            logoUrl: data.settings.logo_url,
            accent: data.settings.primary_color || "#eabc81",
            background: data.settings.secondary_color || "#391f2a",
            units: data.units.map((u) => ({
              id: u.id,
              name: u.name,
              slug: u.slug,
              address: u.address,
              openingHours: u.opening_hours,
              heroUrl: u.hero_banner_url
            }))
          }
        ]
      : [];

  return NextResponse.json({ clients }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
