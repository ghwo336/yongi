import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import type { Species } from "@yongi/shared";
import { color, species as speciesColors } from "../../tokens";
import type { ColorToken } from "../../tokens";

/** 종별 강조색 테마 (DR-13). 켜는 곳 하나만 종을 알고, 부품은 accent, accentTint를 theme에서 받는다. */
export type YongiTheme = {
  species: Species;
  accent: string;
  accentTint: string;
};

export function makeTheme(species: Species): YongiTheme {
  const palette = speciesColors[species];
  return { species, accent: palette.accent, accentTint: palette.accentTint };
}

const DEFAULT_SPECIES: Species = "flower";
const ThemeContext = createContext<YongiTheme>(makeTheme(DEFAULT_SPECIES));

export type YongiThemeProviderProps = { species: Species; children: ReactNode };

export function YongiThemeProvider({ species, children }: YongiThemeProviderProps) {
  const value = useMemo(() => makeTheme(species), [species]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useYongiTheme(): YongiTheme {
  return useContext(ThemeContext);
}

/** 색 토큰 이름을 실제 색으로 바꾼다. accent, accentTint는 테마에서. */
export function resolveColor(token: ColorToken, theme: YongiTheme): string {
  if (token === "accent") return theme.accent;
  if (token === "accentTint") return theme.accentTint;
  return color[token];
}
