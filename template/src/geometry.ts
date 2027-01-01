import { quarterStart } from "./calendar";
import { jade, press } from "./edition";
import { clamp, D, TAU, ellipse, fit } from "./path";

// Work in the camera's front elevation, but retain true distances. The
// corresponding WebGL objects can be inspected obliquely and from behind.
export function project(x: number, y: number, z: number) {
  return [(x * (D - z)) / D, (y * (D - z)) / D, z];
}
// Each ribbon's transverse coordinate is a layout lane. Only distance ALONG
// the ribbon encodes time. All three use the same continuous annual clock.
export function trail(a: number, u: number, lane = 0, depth = 0) {
  const mobile = a <= 0.9,
    w = fit(a);
  if (press) {
    // A standing roll. The spine advances vertically as each turn completes.
    const t = TAU * (2.706 * u + 0.455);
    const radius = 1 + lane * 0.105;
    const x =
      w *
      ((mobile ? 0 : 0.15) + (mobile ? 0.375 : 0.254) * Math.cos(t) * radius);
    const y =
      (mobile ? -0.047 : 0.037) +
      (mobile ? 0.395 : 0.535) * (0.5 - u) +
      0.054 * radius * Math.sin(t) +
      lane * 0.037;
    return project(x, y, -0.232 * Math.sin(t) + depth * 0.47);
  }
  if (jade) {
    // A film path in deep perspective. Near the bookends, the viewer
    // stands at street level. The middle of the year recedes into the city.
    const v = (u - 0.5) * 2,
      r = Math.abs(v);
    const x = w * (mobile ? 0.386 : 0.429) * v;
    const y =
      0.055 -
      0.101 * r +
      0.041 * Math.cos(2.4 * Math.PI * v) +
      lane * (mobile ? 0.155 : 0.126) * (0.76 + r * 0.27);
    return project(x, y, 0.74 * r - 0.475 + depth * 0.74 + lane * 0.026);
  }
  return ellipse((0.5 - u) * TAU, a, 1 + 0.22 * lane, 0, depth);
}
// Oblique section through one quarter of the archive. q=0 is the back shelf.
// The short axis is used for clearance, never for data from another quarter.
export function shelf(
  a: number,
  q: number,
  f: number,
  lane: number,
  depth = 0,
) {
  const m = a <= 0.9;
  const row = q - 1.5;
  const x =
    (m ? 0.025 : 0.034) +
    row * (m ? 0.035 : 0.09) +
    (m ? 0.64 : 0.456) * (f - 0.5) +
    (m ? 0.076 : 0.052) * lane;
  const y =
    0.04 -
    row * (m ? 0.136 : 0.129) +
    (m ? 0.104 : 0.173) * (f - 0.5) -
    lane * (m ? 0.027 : 0.036);
  return project(
    x * fit(a),
    y,
    0.104 * row + 0.11 * lane - 0.235 * (f - 0.5) + depth * 0.26,
  );
}
export function constellation(
  a: number,
  q: number,
  f: number,
  offset: number,
  lift: number,
) {
  const w = fit(a);
  if (press) {
    // Four nested orbits on the printed planisphere. Noon is day one
    // of each quarter. The date changes clockwise within that band.
    const angle = TAU * (0.02 + f * 0.96);
    const radius =
      0.293 + 0.218 * q + clamp(offset * 0.247 + lift * 1.25, -0.15, 0.15);
    return project(
      Math.sin(angle) * radius * w * 0.423,
      0.035 + 0.308 * radius * Math.cos(angle),
      (q - 1.5) * 0.088 + lift,
    );
  }
  if (jade) {
    // Four illuminated streets. A season advances left to right. The
    // whole bank recedes from winter in the foreground to spring behind.
    const t = TAU * (f + 0.106 * q);
    const x = w * ((f - 0.5) * 0.812 + offset * 0.061 + (q - 1.5) * 0.017);
    const y =
      0.038 -
      (q - 1.5) * 0.142 +
      0.048 * Math.sin(t * 1.26) +
      0.018 * Math.sin(t * 3.4) +
      lift * 1.32;
    return project(x, y, (q - 1.5) * 0.208 + Math.cos(t) * 0.065 + lift);
  }
  throw Error("Unknown projection");
}

// Calendar address inside a 13/14 by 7 shelf, with four quarters stacked.
// Spread separates entries within a date and never changes which cell owns it.
export function shelfAddress(day: number) {
  let q = 0;
  while (q < 3 && day >= quarterStart[q + 1]) q++;
  const id = day - quarterStart[q];
  return { q, col: Math.floor(id / 7), row: id % 7 };
}

export function voxel(
  a: number,
  day: number,
  fraction: number,
  offset: number,
  lift: number,
) {
  const { q, col, row } = shelfAddress(day);
  const x = (col - 6) * 0.043 + clamp(offset * 0.059, -0.018, 0.018);
  const z = (row - 3) * 0.041 + (fraction - 0.5) * 0.038;
  const y = (1.5 - q) * 0.116 + clamp(lift * 0.57, -0.042, 0.042);
  return project(
    fit(a) * (0.043 + x - z * 0.733),
    0.036 + y + x * 0.347 + z * 0.5,
    z - x * 0.414 + y * 0.185,
  );
}
