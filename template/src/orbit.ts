import * as T from "three";
import { counts, peak, hues, quarterStart } from "./calendar";
import { dates } from "./notes";
import { blueprint, custom, press } from "./edition";
import { trail, shelf, constellation, voxel } from "./geometry";
import { TAU, mix } from "./path";
import { records } from "./records";

const days = counts.length;
const mass = [0];
for (const count of counts) {
  // An empty day still has a span. Compress the busiest days gently.
  mass.push(mass[mass.length - 1] + 1 + 0.48 * Math.sqrt(count));
}
const year = mass[days];
const byDate = dates.map((date) => records.filter((r) => r.date === date));
const anchors = records.map((record) => {
  const d = dates.indexOf(record.date);
  const group = byDate[d];
  return mix(
    mass[d],
    mass[d + 1],
    (group.indexOf(record) + 0.5) / group.length,
  );
});

// Fit the circle once, including the interval across New Year's Eve. For
// each pair of prints, combine a minimum footprint with the calendar mass
// between them. Solve for the single scale that closes the last interval.
const intervals = anchors.map(
  (x, i) => (anchors[i + 1] ?? year + anchors[0]) - x,
);
const footprint = Math.min(0.0186, 0.95 / anchors.length);
const span = (gap: number, scale: number) => Math.hypot(footprint, gap * scale);
let lo = 0;
let hi = 1 / year;
for (let i = 0; i < 52; i++) {
  const mid = (lo + hi) / 2;
  if (intervals.reduce((sum, gap) => sum + span(gap, mid), 0) > 1) hi = mid;
  else lo = mid;
}
const seam = intervals[intervals.length - 1];
const positions = [(anchors[0] / seam) * span(seam, lo)];
for (let i = 1; i < anchors.length; i++) {
  positions.push(positions[i - 1] + span(intervals[i - 1], lo));
}
const knots = [0, ...anchors, year];
const angles = [0, ...positions, 1];

/** Monotone visual time, with the same interpolation for stars and ruler. */
export function arc(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const day = u * days;
  const d = Math.floor(day);
  const x = mix(mass[d], mass[d + 1], day - d);
  let left = 0;
  let right = knots.length - 1;
  while (right - left > 1) {
    const mid = (left + right) >>> 1;
    if (x < knots[mid]) right = mid;
    else left = mid;
  }
  return mix(
    angles[left],
    angles[right],
    (x - knots[left]) / (knots[right] - knots[left]),
  );
}

export function artworkArc(i: number): number {
  return positions[i];
}

const vertexShader = `
  uniform float month, day;
  attribute vec3 tint;
  attribute vec4 mark;
  varying vec3 light;
  void main() {
    float highlightDay = 1. - step(.5, abs(day - mark.y));
    float highlightMonth = 1. - step(.5, abs(month - mark.x));
    float filtering = step(-.5, max(month, day));
    float tick = mark.w;
    vec3 steel = vec3(.59, .72, .92);
    vec3 color = mix(steel, tint, .32 + .44 * tick);
    color = mix(color, tint, .70 * highlightMonth);
    float strength = mark.z * mix(1., .29 + 1.62 * highlightMonth, filtering);
    light = mix(color * strength, mix(tint, vec3(1.), .68), highlightDay);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

/** Two engraved scales, twelve month breaks and one tick at each midnight. */
export function timeRuler(a: number) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const marks: number[] = [];
  const palette = hues.map((h) => h.split(",").map((v) => Number(v) / 255));
  const inner = 0.775;
  const outer = a < 0.9 ? 1.186 : 1.207;
  const point = (u: number, r: number) => trackPoint(a, u, (r - 1) / 0.22);
  for (let d = 0; d < days; d++) {
    const date = dates[d];
    const month = Number(date.slice(0, 2)) - 1;
    const first = date.endsWith(".01");
    const last = d + 1 === days || dates[d + 1].endsWith(".01");
    const start = arc(d / days);
    const end = arc((d + 1) / days);
    const stop = end - (last ? Math.min(0.00165, (end - start) * 0.64) : 0);
    const tick = (
      p: number[],
      q: number[],
      strength: number,
      accent: number,
    ) => {
      vertices.push(...p, ...q);
      colors.push(...palette[month], ...palette[month]);
      marks.push(month, d, strength, accent, month, d, strength, accent);
    };
    // Long dates carrying several prints need more subdivisions. Ordinary
    // ticks and the two adjacent arcs share their endpoint exactly.
    const steps = Math.ceil((stop - start) * 640);
    for (const r of [inner, outer]) {
      let p = point(start, r);
      for (let j = 1; j <= steps; j++) {
        const q = point(mix(start, stop, j / steps), r);
        tick(p, q, r === outer ? 0.225 : 0.129, 0);
        p = q;
      }
    }
    const activity = Math.sqrt(counts[d] / peak);
    const length = first ? 0.047 : 0.009 + activity * 0.022;
    tick(
      point(start, outer),
      point(start, outer + length),
      first ? 0.78 : 0.19 + 0.34 * activity,
      first ? 1 : 0.55,
    );
    if (first) tick(point(start, inner), point(start, inner - 0.022), 0.49, 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("tint", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("mark", new T.Float32BufferAttribute(marks, 4));
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: press ? T.NormalBlending : T.AdditiveBlending,
    uniforms: { alpha: { value: 1 }, month: { value: -1 }, day: { value: -1 } },
    vertexShader,
    fragmentShader: `
      uniform float alpha;
      varying vec3 light;
      void main() { gl_FragColor = ${press ? "vec4(.083,.075,.068,alpha*min(1.,length(light)*1.86))" : "vec4(light, alpha)"}; }
    `,
  });
  const ruler = new T.LineSegments(geometry, material);
  ruler.renderOrder = -5;
  return ruler;
}

// Four quarters, four arms. On each arm the same variable-width date scale
// runs outwards, including the New Year boundary and days with no pictures.
const quarters = quarterStart.map((d) => arc(d / days));
export function quarterAt(position: number) {
  let quarter = 0;
  while (quarter < 3 && position >= quarters[quarter + 1]) quarter++;
  const u =
    (position - quarters[quarter]) /
    (quarters[quarter + 1] - quarters[quarter]);
  const radius = 0.038 + 0.699 * u;
  return { quarter, radius, angle: (TAU * quarter) / 4 + 6.8 * radius };
}

export function trackPoint(a: number, u: number, lane = 0, depth = 0) {
  if (!blueprint) return trail(a, u, lane, depth);
  const { quarter, radius } = quarterAt(u);
  return shelf(a, quarter, (radius - 0.038) / 0.699, lane, depth);
}
export function diskScales(a: number) {
  return { width: Math.min(a * 0.598, 1.03), height: Math.min(1, a + 0.35) };
}

const midnights = Array.from({ length: days + 1 }, (_, d) => arc(d / days));
export function diskPoint(a: number, position: number, offset = 0, lift = 0) {
  const { radius, angle, quarter } = quarterAt(position);
  if (blueprint) {
    let left = 0,
      right = days;
    while (right - left > 1) {
      const mid = (left + right) >>> 1;
      if (midnights[mid] > position) right = mid;
      else left = mid;
    }
    return voxel(
      a,
      left,
      (position - midnights[left]) / (midnights[right] - midnights[left]),
      offset,
      lift,
    );
  }
  if (custom)
    return constellation(a, quarter, (radius - 0.038) / 0.699, offset, lift);
  const { width, height } = diskScales(a);
  const x = radius * Math.cos(angle + offset),
    y = radius * Math.sin(angle + offset);
  return [
    x * width,
    (0.378 * y + 0.128 * x + lift) * height + 0.026,
    -y * width * 0.45,
  ];
}
