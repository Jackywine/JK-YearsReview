// The only input to the renderer. No raw HTML from the archive is interpreted.
export interface Piece {
  date: string;
  kind: string;
  title: string;
  idea: string;
  art: string[];
}
export type Theme = "original" | "press" | "jade" | "blueprint";
export interface Review {
  year: number;
  counts: number[];
  name: string;
  theme: Theme;
  pieces: Piece[];
  ratios: Record<string, number>;
  private: boolean;
}
declare global {
  interface Window {
    __year: Review;
    __art: Record<string, string>;
    __score: string;
  }
}
export const { year: YEAR, counts: COUNTS, name: NAME } = window.__year;
export const DAY_COUNT = COUNTS.length;
export const DATES = COUNTS.map((_, d) =>
  new Date(Date.UTC(YEAR, 0, 1 + d))
    .toISOString()
    .slice(5, 10)
    .replace("-", "."),
);
export const MONTH_START = Array.from(
  { length: 13 },
  (_, m) => (Date.UTC(YEAR, m, 1) - Date.UTC(YEAR, 0, 1)) / 86400000,
);
export const TITLE = NAME + " " + YEAR + " review";
export const PUBLIC = !window.__year.private;
const query =
  new URLSearchParams(location.hash.slice(1)).get("edition") ||
  new URLSearchParams(location.search).get("edition");
export const THEME: Theme =
  query === "original" ||
  query === "press" ||
  query === "jade" ||
  query === "blueprint"
    ? query
    : window.__year.theme;
