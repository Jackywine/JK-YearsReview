import { COUNTS, MONTH_START, type Piece } from "./data";
import { dayPrint } from "./dayPrint";
export const months = Array.from("一二三四五六七八九十")
  .concat("十一", "十二")
  .map((x) => x + "月");
export const volumes = months.map((_, i) =>
  COUNTS.slice(MONTH_START[i], MONTH_START[i + 1]).reduce((a, b) => a + b, 0),
);
export const pad = (n: number) => String(n).padStart(2, "0");
export const isIllustration = (k: string) => k.startsWith("t");
export type Entry = Piece & {
  id: number;
  month: number;
  isPrint: boolean;
  event: readonly [string, string, string] | null;
};
export const records: Entry[] = window.__year.pieces.map((piece, id) => ({
  ...piece,
  id,
  month: Number(piece.date.slice(0, 2)) - 1,
  event: null,
  isPrint: isIllustration(piece.art[0]),
}));
export const FPS = 30,
  DURATION = 12 + Math.min(96, Math.max(6, records.length * 4));
export const leads = months.map((_, m) => {
  const group = records.filter((r) => r.month === m);
  return (group.find((r) => !r.isPrint) || group[0])?.id ?? -1;
});
export const source = (k: string) => k;
export const ratio = (k: string) => window.__year.ratios[k] || 1.4;
export const asset = (k: string) => {
  if (!window.__art[k] && isIllustration(k)) {
    const piece = records.find((r) => r.art.includes(k));
    if (piece) window.__art[k] = dayPrint(piece);
  }
  return window.__art[k] || "";
};
