import type { BarbershopSettings, ThemePreset } from "@/types/database";

export interface ThemePalette {
  bgPrimary: string;
  bgSecondary: string;
  bgCard: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentText: string;
  /** Cantos retos (true) ou arredondados (false). */
  sharp: boolean;
  fontDisplay: string;
  fontBody: string;
  /** Títulos em caixa alta (fontes condensadas) ou caixa normal (serifadas). */
  uppercaseDisplay: boolean;
  /** Tema claro: ajusta sombras e sobreposições do hero. */
  light: boolean;
}

/** Rótulos exibidos no CMS. A chave `executive_sharp` é mantida por compatibilidade com o banco. */
export const THEME_LABELS: Record<ThemePreset, string> = {
  executive_sharp: "BarberPro Signature (grafite + latão) — recomendado",
  classic_gold: "Clássico Dourado (Cinzel)",
  urban_dark: "Urbano Esmeralda (condensada)",
  minimal_light: "Minimalista Claro",
  custom: "Personalizado (cores do CMS)"
};

export const THEME_PALETTES: Record<ThemePreset, ThemePalette> = {
  executive_sharp: {
    bgPrimary: "#0B0D10",
    bgSecondary: "#14171D",
    bgCard: "#1A1E25",
    border: "#2B3039",
    textPrimary: "#F3EEE6",
    textSecondary: "#A19D96",
    accent: "#C9A46A",
    accentText: "#0B0D10",
    sharp: false,
    fontDisplay: "var(--font-display), Georgia, serif",
    fontBody: "var(--font-sans), system-ui, sans-serif",
    uppercaseDisplay: false,
    light: false
  },
  classic_gold: {
    bgPrimary: "#0A0B0F",
    bgSecondary: "#13151C",
    bgCard: "#181B24",
    border: "#2A2E3D",
    textPrimary: "#F3F4F6",
    textSecondary: "#9CA3AF",
    accent: "#D4AF37",
    accentText: "#0A0B0F",
    sharp: false,
    fontDisplay: "var(--font-classic), serif",
    fontBody: "var(--font-sans), sans-serif",
    uppercaseDisplay: true,
    light: false
  },
  urban_dark: {
    bgPrimary: "#090D0C",
    bgSecondary: "#101715",
    bgCard: "#16201D",
    border: "#253832",
    textPrimary: "#F1F5F9",
    textSecondary: "#94A3B8",
    accent: "#10B981",
    accentText: "#052E16",
    sharp: true,
    fontDisplay: "var(--font-bebas), sans-serif",
    fontBody: "var(--font-barlow), sans-serif",
    uppercaseDisplay: true,
    light: false
  },
  minimal_light: {
    bgPrimary: "#F6F3EE",
    bgSecondary: "#FFFFFF",
    bgCard: "#FFFFFF",
    border: "#E4DED4",
    textPrimary: "#16140F",
    textSecondary: "#6B655B",
    accent: "#1F1B16",
    accentText: "#FFFFFF",
    sharp: false,
    fontDisplay: "var(--font-display), Georgia, serif",
    fontBody: "var(--font-sans), sans-serif",
    uppercaseDisplay: false,
    light: true
  },
  custom: {
    bgPrimary: "#0B0D10",
    bgSecondary: "#14171D",
    bgCard: "#1A1E25",
    border: "#2B3039",
    textPrimary: "#F3EEE6",
    textSecondary: "#A19D96",
    accent: "#C9A46A",
    accentText: "#0B0D10",
    sharp: false,
    fontDisplay: "var(--font-display), Georgia, serif",
    fontBody: "var(--font-sans), sans-serif",
    uppercaseDisplay: false,
    light: false
  }
};

/** Escolhe texto escuro ou claro sobre a cor de acento personalizada (contraste WCAG). */
function readableTextOn(hex: string, fallback: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? "#0B0D10" : "#FFFFFF";
}

export function resolvePalette(settings: Partial<BarbershopSettings>): ThemePalette {
  const preset = settings.theme_preset || "executive_sharp";
  const base = THEME_PALETTES[preset] || THEME_PALETTES.executive_sharp;
  // O acento antigo padrão (#dfa338 / #d4af37) é substituído pelo latão da nova marca no tema Signature.
  const legacyDefaults = ["#dfa338", "#d4af37"];
  const customAccent = settings.primary_color?.trim();
  const accent =
    customAccent && !(preset === "executive_sharp" && legacyDefaults.includes(customAccent.toLowerCase()))
      ? customAccent
      : base.accent;

  return {
    ...base,
    accent,
    accentText: accent === base.accent ? base.accentText : readableTextOn(accent, base.accentText),
    bgSecondary:
      preset === "custom" && settings.secondary_color ? settings.secondary_color : base.bgSecondary
  };
}
