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
  name: "BarberPro Studio",
  slogan: "Estilo, precisão e atendimento personalizado. Agende seu horário em segundos.",
  address: "Av. Principal, 1200 - Centro",
  phone: "(85) 3333-0000",
  whatsapp: "5585999999999",
  instagram: "@barberprostudio",
  opening_hours: "Seg a Sáb: 09h às 21h",
  cnpj: "",
  highlight_enabled: true,
  highlight_title: "EXPERIÊNCIA COMPLETA DE BARBEARIA",
  highlight_description:
    "Agende online em segundos, escolha seu barbeiro favorito e receba confirmação e recibo por e-mail.",
  highlight_cta_text: "Agendar Horário",
  theme_preset: "executive_sharp",
  primary_color: "#dfa338",
  secondary_color: "#0d141e",
  logo_url: null,
  hero_banner_url:
    "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=1400&q=80",
  updated_at: new Date().toISOString()
};

export interface PublicPortalData {
  settings: BarbershopSettings;
  services: ServiceItem[];
  products: ProductItem[];
  barbers: PublicBarber[];
  branches: Branch[];
  lockedBranch: Branch | null;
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

    services = services.filter((s) => !s.branch_id || s.branch_id === lockedBranch!.id);
  }

  return { settings, services, products, barbers, branches, lockedBranch };
}
