export type ThemeId =
  | "ember"
  | "sage"
  | "ocean"
  | "saffron"
  | "rose"
  | "midnight"
  | "mono";

export type RestaurantTheme = {
  id: ThemeId;
  name: string;
  description: string;
  brand: string;
  brandMuted: string;
  surface: string;
  text: string;
  dark: boolean;
};

export const THEMES: RestaurantTheme[] = [
  {
    id: "ember",
    name: "Ember",
    description: "Warm terracotta — the Tabled classic.",
    brand: "#c15627",
    brandMuted: "#fdf1ea",
    surface: "#ffffff",
    text: "#1c1917",
    dark: false,
  },
  {
    id: "sage",
    name: "Sage",
    description: "Calm olive green for farm-to-table kitchens.",
    brand: "#4f7a4a",
    brandMuted: "#eef5ec",
    surface: "#ffffff",
    text: "#1b241b",
    dark: false,
  },
  {
    id: "ocean",
    name: "Ocean",
    description: "Deep blue, crisp and modern.",
    brand: "#1f5f8b",
    brandMuted: "#eaf3fa",
    surface: "#ffffff",
    text: "#111c24",
    dark: false,
  },
  {
    id: "saffron",
    name: "Saffron",
    description: "Golden spice market energy.",
    brand: "#a9711a",
    brandMuted: "#fdf6e6",
    surface: "#fffdf8",
    text: "#241d10",
    dark: false,
  },
  {
    id: "rose",
    name: "Rose",
    description: "Soft blush for cafés and bakeries.",
    brand: "#a83f5c",
    brandMuted: "#fdeff3",
    surface: "#fffdfd",
    text: "#241418",
    dark: false,
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Dark canvas with gold accents. Great at night.",
    brand: "#d7a94b",
    brandMuted: "#2a2418",
    surface: "#151412",
    text: "#f6f1e7",
    dark: true,
  },
  {
    id: "mono",
    name: "Mono",
    description: "Black and white, quietly confident.",
    brand: "#1c1917",
    brandMuted: "#f4f4f4",
    surface: "#ffffff",
    text: "#0a0a0a",
    dark: false,
  },
];

export const DEFAULT_THEME: ThemeId = "ember";

export function getTheme(id: string | null | undefined): RestaurantTheme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

export function isThemeId(value: string): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}
