import { edition } from "./edition";
import { COUNTS, MONTH_START } from "./data";

// All dates use a zero-based day index, including the day after December 31.
export const counts = COUNTS;
export const peak = Math.max(1, ...counts);
export const quarterStart = [0, 3, 6, 9, 12].map((m) => MONTH_START[m]);

// Use the same month inks in the histogram and in both 3D projections.
const original = [
  "237,168,108",
  "231,198,138",
  "164,191,166",
  "125,197,181",
  "119,177,199",
  "126,160,211",
  "155,154,198",
  "191,157,179",
  "218,161,141",
  "210,153,128",
  "227,179,145",
  "236,202,150",
];
const inks = {
  original,
  press: ["32,30,28", "175,54,36", "65,60,56", "128,52,36"],
  blueprint: ["114,185,213", "198,228,232", "166,183,211", "202,222,154"],
  jade: ["224,160,97", "133,203,176", "227,140,101", "181,218,197"],
};
export const hues = original.map(
  (_, i) => inks[edition][i % inks[edition].length],
);
