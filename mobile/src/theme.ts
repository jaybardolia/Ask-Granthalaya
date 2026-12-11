import type { FontSizeChoice, ReadingFont, ThemeChoice } from "./types";

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 40 } as const;
export const radii = { small: 12, card: 16, composer: 24, pill: 999 } as const;
export const touchTarget = 48;
export const iconSizes = { small: 16, medium: 20, large: 24 } as const;
export const motion = { short: 160, standard: 210, drawer: 230 } as const;
export const fontFamilies = {
  sans: { latin: "NotoSans", devanagari: "NotoSansDevanagari" },
  serif: { latin: "NotoSerif", devanagari: "NotoSerifDevanagari" },
  ui: "NotoSans",
} as const;

export const palettes = {
  light: {
    background: "#FAF9F5",
    surface: "#FFFFFF",
    surfaceMuted: "#F1EFE8",
    border: "#E6E3DA",
    text: "#1F1E1D",
    textSecondary: "#6B6860",
    accent: "#A9472C",
    accentSoft: "#F3E3DB",
    danger: "#B42318",
    overlay: "rgba(31, 30, 29, 0.34)",
  },
  dark: {
    background: "#1F1E1D",
    surface: "#2A2926",
    surfaceMuted: "#33312D",
    border: "#3D3A35",
    text: "#F2F0EA",
    textSecondary: "#A8A49A",
    accent: "#E08A68",
    accentSoft: "#3A2A23",
    danger: "#F18B82",
    overlay: "rgba(0, 0, 0, 0.55)",
  },
} as const;

export type Palette = (typeof palettes)[keyof typeof palettes];

export function resolveTheme(choice: ThemeChoice, system: "light" | "dark" | null | undefined): Palette {
  const resolved = choice === "system" ? system ?? "light" : choice;
  return palettes[resolved];
}

export const answerSize: Record<FontSizeChoice, number> = {
  small: 14,
  medium: 16,
  large: 18,
  extraLarge: 20,
};

export function readingFamily(font: ReadingFont, devanagari: boolean, bold = false, italic = false): string {
  if (devanagari) {
    if (font === "serif") return bold ? "NotoSerifDevanagariBold" : "NotoSerifDevanagari";
    return bold ? "NotoSansDevanagariBold" : "NotoSansDevanagari";
  }
  if (font === "serif") {
    if (bold) return "NotoSerifBold";
    if (italic) return "NotoSerifItalic";
    return "NotoSerif";
  }
  if (bold) return "NotoSansBold";
  if (italic) return "NotoSansItalic";
  return "NotoSans";
}
