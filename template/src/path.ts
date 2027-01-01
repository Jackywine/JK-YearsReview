import { interpolate, Easing } from "remotion";
import { records, leads, DURATION } from "./records";

export const TAU = Math.PI * 2;
export const clamp = (v: number, l = 0, h = 1) => Math.min(h, Math.max(l, v));
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
export const basePose = () => ({
  cinema: false,
  plates: 1,
  launch: 6,
  seal: 0,
  time: 0,
  turn: 0,
  pitch: 0,
  zoom: 1,
  galaxy: 0,
  grid: 0,
  focus: 0,
  item: 0,
  slide: 0,
  from: -1,
  blend: 1,
  travel: 0,
  mx: 5,
  my: 5,
  heat: 0,
  over: -1,
  lift: 0,
  month: -1,
  day: -1,
  scan: 0,
  step: 1,
  follow: -1,
  lowMotion: false,
});
// Normalized screen coordinates are the shared boundary between the two cameras.
// Positions stay keyed by memo and piece id even when the viewport rotates.
export type FrameMap = {
  stars: Float32Array;
  art: { x: number; y: number; w: number }[];
};
export type Flight = FrameMap & { progress: number };
export type Pose = ReturnType<typeof basePose>;
const motion = (s: number, a: number, b: number) =>
  interpolate(s, [a, b], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.55, 0.02, 0.38, 0.99),
  });
// The continuous shot visits the archive in chronological order, easing past each print.
export const stations = records.map((x) => x.id);
const stationTime = (DURATION - 12) / stations.length;
const arrival = 5.4;
export const take = (t: number) => {
  const p = basePose();
  p.cinema = true;
  p.launch = t;
  const u = (t - arrival) / stationTime;
  const remaining = DURATION - t;
  const n = Math.floor(clamp(u, 0, stations.length - 1));
  const f = n === stations.length - 1 ? 0 : u - n;
  const next = Math.min(n + 1, stations.length - 1);
  const blend = motion(f, 0.53, 1);
  const current = blend < 0.5 ? n : next;
  const enter = motion(t, 4.0, 5.5),
    exit = motion(-remaining, -5.9, -2.75);
  p.item = mix(stations[n], stations[next], blend);
  p.time = t;
  p.travel = Math.sin(Math.PI * blend);
  p.focus = enter * (1 - exit) * (1 - 0.36 * p.travel);
  p.turn = -0.085 * Math.sin(t * 0.4) * enter + exit * 0.9;
  p.pitch = 0.055 * Math.sin(t * 0.52) * enter;
  p.zoom = 1 + Math.sin(t * 0.32) * 0.065;
  p.galaxy = motion(-remaining, -5.9, -2.74);
  p.seal = motion(-remaining, -3, -0.9);
  p.month = -1;
  const title = motion(t, 3.04, 3.61) * (1 - motion(t, 4.08, 4.83));
  const alpha =
    enter * (1 - exit) * (1 - motion(f, 0.47, 0.69) + motion(f, 0.88, 1));
  return {
    p,
    id: stations[current],
    title,
    alpha,
    end: motion(-remaining, -3, -1.3),
  };
};
export const seekMonth = (i: number) => {
  const index = stations.indexOf(leads[i]);
  if (index < 0) {
    const next = records.findIndex((r) => r.month > i);
    return next < 0 ? DURATION - 6.6 : arrival + next * stationTime;
  }
  return arrival + index * stationTime + 0.45;
};
export const D = 1.58;
export const fov = (2 * Math.atan(0.5 / D) * 180) / Math.PI;
export const fit = (a: number) => Math.min(1.88, a);
export const aspectFlags = (a: number) => ({
  mobile: a <= 0.9,
  span: fit(a),
  density: clamp(a / 0.82, 0.55, 1),
});
// One set of layout measurements drives both the projected contact sheet
// and the accessible buttons above it. Reserve the controls at either end.
export function sheetLayout(a: number, h: number) {
  const { mobile, span } = aspectFlags(a);
  const landscape = a >= 1 && h <= 520;
  const cols = Math.min(records.length, mobile ? 4 : 8);
  const rows = Math.ceil(records.length / cols);
  const top = mobile ? 109 : landscape ? 46 : 80;
  const controls = mobile
    ? Math.max(h * 0.107, 78)
    : landscape
      ? 43
      : h <= 720
        ? 85
        : Math.max(94, h * 0.124);
  const bottom = h - controls - 53;
  const height = Math.min(
    mobile ? 0.66 : 0.68,
    Math.max(0.32, (bottom - top) / h),
  );
  const middle = clamp(0.485, top / h + height / 2, bottom / h - height / 2);
  const width = (span / a) * (mobile ? 0.9 : 0.86);
  return {
    cols,
    rows,
    height,
    middle,
    width,
    dy: height / rows,
    dx: (a * width) / cols,
  };
}
// Path is projected into an ellipse even on narrow screens. z remains independent for parallax.
export function ellipse(t: number, a: number, rad = 1, dy = 0, dz = 0) {
  const c = Math.cos(t),
    s = Math.sin(t),
    compact = a < 0.9;
  const z = -0.33 * s + dz;
  const distance = (D - z) / D;
  return [
    c * fit(a) * (compact ? 0.382 : 0.353) * rad * distance,
    ((compact ? 0.262 : 0.248) * s * rad +
      (compact ? 0.059 : 0.112) * c * rad +
      dy +
      0.011 * Math.sin(3 * t + 0.55) +
      (compact ? 0.015 : 0.026)) *
      distance,
    z,
  ];
}
