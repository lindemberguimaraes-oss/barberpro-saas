import { createClient } from "@/lib/supabase/server";
import type {
  BarbershopSettings,
  Branch,
  ProductItem,
  PublicBarber,
  ServiceItem
} from "@/types/database";

const FALLBACK_SETTINGS: BarbershopSettings = {
  id: "default",
  branch_id: null,
  name: "Barbearia",
  slogan: "",
  address: "",
  phone: "",
  whatsapp: "",
  whatsapp_enabled: false,
  instagram: "",
  opening_hours: "",
  cnpj: "",
  highlight_enabled: false,
  highlight_title: "",
  highlight_description: "",
  highlight_cta_text: "Agendar horário",
  theme_preset: "executive_sharp",
  primary_color: "#eabc81",
  secondary_color: "#391f2a",
  logo_url: null,
  hero_banner_url: null,
  updated_at: new Date(0).toISOString()
};

/** Uma unidade na página inicial (escolha da filial). */
export interface PublicUnit {
  id: string;
  name: string;
  slug: string;
  address: string;
  phone: string;
  opening_hours: string;
  instagram: string;
  hero_banner_url: string | null;
  logo_url: string | null;
}

export interface PublicPortalData {
  settings: BarbershopSettings;
  services: ServiceItem[];
  products: ProductItem[];
  barbers: PublicBarber[];
  branches: Branch[];
  lockedBranch: Branch | null;
  units: PublicUnit[];
  /** Endereço do cliente (/c/<brandSlug>), para o link "Outras unidades". */
  brandSlug: string | null;
}

export async function getPublicPortalData(branchSlug?: string): Promise<PublicPortalData | null> {
  let settingsRows: BarbershopSettings[] = [];
  let services: ServiceItem[] = [];
  let products: ProductItem[] = [];
  let barbers: PublicBarber[] = [];
  let branches: Branch[] = [];

  const isConfigured =
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");

  if (isConfigured) {
    try {
      const supabase = await createClient();
      const [sRes, svRes, pRes, bRes, brRes] = await Promise.all([
        supabase.from("barbershop_settings").select("*"),
        supabase
          .from("services")
          .select("*")
          .eq("active", true)
          .order("created_at", { ascending: true }),
        supabase
          .from("products")
          .select("*")
          .eq("active", true)
          .order("created_at", { ascending: true }),
        supabase
          .from("barber_profiles_public")
          .select("id, full_name, avatar_url, specialty, chair_number, branch_id, work_schedule")
          .eq("active", true)
          .order("chair_number", { ascending: true }),
        supabase
          .from("branches")
          .select("*")
          .eq("active", true)
          .order("is_matrix", { ascending: false })
          .order("created_at", { ascending: true })
      ]);

      if (sRes.data) settingsRows = sRes.data as BarbershopSettings[];
      if (svRes.data) services = svRes.data as ServiceItem[];
      if (pRes.data) products = pRes.data as ProductItem[];
      if (bRes.data) barbers = bRes.data as PublicBarber[];
      if (brRes.data) branches = brRes.data as Branch[];
    } catch {
      // Fallback safely if database hasn't been initialized yet
    }
  }

  const globalSettings =
    settingsRows.find((r) => !r.branch_id) || settingsRows[0] || FALLBACK_SETTINGS;

  let settings: BarbershopSettings = globalSettings;
  let lockedBranch: Branch | null = null;

  if (branchSlug) {
    const cleanSlug = branchSlug.toLowerCase();
    lockedBranch = branches.find((b) => b.slug?.toLowerCase() === cleanSlug) || null;
    if (!lockedBranch) return null;

    const branchCustomSettings = settingsRows.find((r) => r.branch_id === lockedBranch!.id);
    if (branchCustomSettings) {
      settings = {
        ...branchCustomSettings,
        address: branchCustomSettings.address || lockedBranch.address || globalSettings.address,
        phone: branchCustomSettings.phone || lockedBranch.phone || globalSettings.phone,
        opening_hours:
          branchCustomSettings.opening_hours ||
          lockedBranch.opening_hours ||
          globalSettings.opening_hours,
        cnpj: branchCustomSettings.cnpj || lockedBranch.cnpj || globalSettings.cnpj
      };
    } else {
      settings = {
        ...globalSettings,
        name: lockedBranch.name || globalSettings.name,
        address: lockedBranch.address || globalSettings.address,
        phone: lockedBranch.phone || globalSettings.phone,
        opening_hours: lockedBranch.opening_hours || globalSettings.opening_hours,
        cnpj: lockedBranch.cnpj || globalSettings.cnpj
      };
    }

    // Cada unidade é um site separado: só os serviços e a equipe dela.
    services = services.filter((s) => !s.branch_id || s.branch_id === lockedBranch!.id);
    barbers = barbers.filter((b) => b.branch_id === lockedBranch!.id);
  }

  const units: PublicUnit[] = branches
    .filter((b) => b.slug && !b.is_test)
    .map((b) => {
      const custom = settingsRows.find((r) => r.branch_id === b.id);
      return {
        id: b.id,
        name: custom?.name || b.name,
        slug: b.slug as string,
        address: custom?.address || b.address || "",
        phone: custom?.phone || b.phone || "",
        opening_hours: custom?.opening_hours || b.opening_hours || "",
        instagram: custom?.instagram || "",
        hero_banner_url: custom?.hero_banner_url || globalSettings.hero_banner_url || null,
        logo_url: custom?.logo_url || globalSettings.logo_url || null
      };
    });

  return { settings, services, products, barbers, branches, lockedBranch, units, brandSlug: globalSettings.brand_slug ?? null };
}
