import { NextRequest, NextResponse } from "next/server";
import { getPublicPortalData } from "@/lib/public-portal-data";

export const dynamic = "force-dynamic";

/** Dados do portal público (/ e /u/[slug]) para o front estático. */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim() || undefined;
  const data = await getPublicPortalData(slug);

  if (!data || (slug && !data.lockedBranch)) {
    return NextResponse.json({ error: "Unidade não encontrada." }, { status: 404 });
  }

  return NextResponse.json(data, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
