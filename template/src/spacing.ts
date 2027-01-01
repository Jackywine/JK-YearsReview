import { custom, press, jade, blueprint } from "./edition";
import { diskPoint, trackPoint, artworkArc } from "./orbit";
import { clamp, D, ellipse } from "./path";
import { shelfAddress } from "./geometry";
import { ratio } from "./records";

export function restScale(a: number, h: number) {
  const portrait = a <= 0.9;
  const budget = portrait ? 241 : h <= 520 ? 137 : 198;
  return clamp((1 - budget / h) / (portrait ? 0.69 : 0.72), 0.76, 1);
}
type Tile = {
  t: number;
  i: number;
  origin: number[];
  base: number;
  k: string;
  swivel: number;
};
type Placement = {
  origin: number[];
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  score: number;
};

// Choose radial lanes once per viewport. The angular coordinate always stays
// inside the artwork's own date. The overlap test uses the projected print
// size, title safe area, and a small reserve for the moving camera.
export function spacePrints(tiles: Tile[], a: number, h: number) {
  const portrait = a <= 0.9,
    zoom = restScale(a, h);
  const right = a * 0.487,
    top = 0.5 - (portrait ? 111 : h <= 550 ? 47 : Math.max(0.094 * h, 71)) / h;
  const bottom =
    0.5 -
    (portrait
      ? Math.max(h * 0.125 + 42, 126)
      : h <= 520
        ? 79
        : Math.max(h * 0.124 + 45, 136)) /
      h;
  const type = portrait ? Math.min(0.23 * a, 0.16) : Math.min(0.114 * a, 0.18);
  const safeW = Math.max(type * 1.157, Math.min(0.093, 0.23 * a));
  const safeH = type * 0.56 + Math.max(0.027, 15 / h);
  const labelY = portrait ? 0.016 : 0.031;
  if (custom) {
    // Keep the real date invariant while solving for space across the
    // width of the paper, the street, or the quarter shelf.
    const seen: Placement[] = [];
    const scale = Math.min(1, a / 1.38);
    const options = tiles.map((tile) => {
      const choices: Placement[] = [];
      const i = tile.i,
        ra = ratio(tile.k);
      const nominal =
        (portrait
          ? Math.min(0.088 * a, 0.072)
          : (0.088 + 0.021 * Math.cos(i * 2.4)) * scale) *
        (press ? 0.92 : jade ? 1.04 : 0.95);
      for (let lane = -14; lane <= 14; lane++) {
        const laneOffset = lane / 12;
        const o = trackPoint(a, artworkArc(i), laneOffset, 0.06);
        const corr = (zoom * D) / (D - o[2] * zoom);
        const x = o[0] * corr,
          y = o[1] * corr;
        for (const factor of [1, 0.84, 0.7, 0.56, 0.48]) {
          const size = nominal * factor,
            width = size * Math.min(1, ra ** 0.84) * (1 - o[2] / D) * corr;
          const w = width * 0.52,
            h = (width * 0.52) / ra;
          const cut = Math.max(
            0,
            Math.abs(x) + w - right,
            y + h - top,
            -y + h - bottom,
          );
          const score =
            150 * cut +
            1.14 * (1 - factor) +
            0.18 * Math.abs(laneOffset - (i % 2 ? 0.73 : -0.73));
          choices.push({ origin: o, x, y, w, h, size, score });
        }
      }
      return choices.sort((a, b) => a.score - b.score);
    });
    // Resolve in both directions so that December has the same spatial
    // priority as January. Occluding the centre costs more than trimming
    // a border. Never move a picture out of the day that owns it.
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      for (let n = 0; n < tiles.length; n++) {
        const i = pass % 2 ? tiles.length - 1 - n : n;
        let best = Infinity;
        const was = seen[i];
        for (const next of options[i]) {
          if (next.score >= best) break;
          let cost = next.score;
          for (let k = 0; k < seen.length; k++) {
            if (k === i) continue;
            const b = seen[k],
              x = Math.abs(next.x - b.x),
              y = Math.abs(next.y - b.y);
            const overlap = Math.min(
              next.w + b.w + 0.004 - x,
              next.h + b.h + 0.004 - y,
            );
            if (overlap <= 0) continue;
            cost += overlap * 95;
            const covered = Math.max(
              Math.min(next.w - x, next.h - y),
              Math.min(b.w - x, b.h - y),
            );
            if (covered > 0) cost += 12 + covered * 1000;
          }
          if (cost < best) {
            best = cost;
            seen[i] = next;
          }
        }
        if (seen[i] !== was) changed = true;
      }
      if (!changed) break;
    }
    tiles.forEach((tile, i) => {
      tile.origin = seen[i].origin;
      tile.base = seen[i].size;
    });
    return;
  }
  const choices = tiles.map(({ t, origin, base, k, i, swivel }) => {
    const positions: Placement[] = [];
    const aspect = ratio(k);
    const dz = origin[2] + 0.33 * Math.sin(t);
    const tilt = Math.abs(swivel * 0.51 + Math.cos(t) * 0.09);
    const pref = (i % 2 === 0 ? -1 : 1) * (portrait ? 0.084 : 0.119);
    for (let l = -12; l <= 12; l++) {
      const spread = l * 0.019;
      const o = ellipse(t, a, 1 + spread, 0, dz);
      const corr = (zoom * D) / (D - o[2] * zoom);
      const x = o[0] * corr,
        y = o[1] * corr;
      for (const f of [1, 0.88, 0.74, 0.62]) {
        const size = base * f;
        const w = size * Math.min(1, aspect ** 0.84) * (1 - o[2] / D) * corr;
        const rw = w * 0.5 * (1 + tilt / aspect);
        const rh = w * 0.5 * (1 / aspect + tilt);
        const cut = Math.max(
          0,
          Math.abs(x) + rw - right,
          y + rh - top,
          -y + rh - bottom,
        );
        const title = Math.max(
          0,
          Math.min(safeW + rw - Math.abs(x), safeH + rh - Math.abs(y - labelY)),
        );
        const score =
          Math.abs(spread - pref) * 0.68 +
          Math.abs(spread) * 0.25 +
          (1 - f) * 1.61 +
          cut * 110 +
          title * 95;
        positions.push({ origin: o, x, y, w: rw, h: rh, size, score });
      }
    }
    return positions;
  });
  const chosen: Placement[] = [];
  const reserve = Math.min(0.018, 0.023 * a);
  for (let pass = 0; pass < 5; pass++) {
    for (let j = 0; j < tiles.length; j++) {
      const i = pass % 2 ? tiles.length - 1 - j : j;
      let best = Infinity;
      for (const next of choices[i]) {
        let cost = next.score;
        if (cost >= best) continue;
        for (let k = 0; k < chosen.length; k++) {
          if (k === i) continue;
          const other = chosen[k];
          const dx = next.w + other.w + reserve - Math.abs(next.x - other.x);
          if (dx <= 0) continue;
          const dy = next.h + other.h + reserve - Math.abs(next.y - other.y);
          if (dy > 0) cost += Math.min(dx, dy) * 58;
        }
        if (cost < best) {
          chosen[i] = next;
          best = cost;
        }
      }
    }
  }
  chosen.forEach((place, i) => {
    tiles[i].origin = place.origin;
    tiles[i].base = place.size;
  });
}

// The date fixes the radius on the quarterly arm. Separate photos by sliding
// them across the width of that arm, never down a neighbouring season.
export function spaceGalaxy(
  tiles: (Tile & {
    gal: number[];
    galFactor: number;
    day: number;
    batch: number;
  })[],
  a: number,
  h: number,
) {
  const scale = restScale(a, h);
  const key = (day: number) => {
    const { q, col } = shelfAddress(day);
    return q * 14 + col;
  };
  const active = new Map<number, number>();
  for (const { day } of tiles) {
    const cell = key(day);
    active.set(cell, (active.get(cell) ?? 0) + 1);
  }
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const safeY = 0.5 - (a <= 0.9 ? 116 : h < 520 ? 76 : 117) / h;
  for (const tile of tiles) {
    const { i, k, base, origin } = tile;
    const aspect = ratio(k);
    // A week occupies a single column in the blueprint projection. Dense
    // weeks use smaller prints and more offsets inside the same date cell.
    const week = active.get(key(tile.day))!;
    const crowd = blueprint ? Math.max(week / 6, tile.batch) : 1;
    tile.galFactor = 0.64 / Math.sqrt(crowd);
    const width =
      base * Math.min(1, aspect ** 0.84) * (1 - origin[2] / D) * tile.galFactor;
    const levels =
      crowd <= 2
        ? [0, 1, -1, 2, -2, 3, -3]
        : Array.from({ length: 21 }, (_, i) => (i - 10) * 0.3);
    const across =
      crowd <= 2
        ? [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]
        : Array.from({ length: 17 }, (_, i) => (i - 8) * 0.47);
    let best = Infinity;
    for (const level of levels)
      for (const spread of across) {
        const pos = diskPoint(a, artworkArc(i), spread * 0.079, level * 0.035);
        const z = (scale * D) / (D - pos[2] * scale);
        const x = pos[0] * z,
          y = pos[1] * z;
        const gap = 0.003 / Math.sqrt(crowd);
        const w = width * z * 0.56 + gap,
          height = (width / aspect) * z * 0.56 + gap;
        let cost = 0.17 * Math.abs(level) + 0.09 * Math.abs(spread);
        cost +=
          Math.max(
            0,
            Math.abs(x) + w - a * 0.483,
            Math.abs(y) + height - safeY,
          ) * 150;
        cost += Math.max(0, 0.069 - Math.hypot(x, y)) * 19;
        for (let j = 0; j < i; j++) {
          const b = placed[j];
          const dx = Math.abs(x - b.x),
            dy = Math.abs(y - b.y);
          const cover = Math.max(
            Math.min(w - dx, height - dy),
            Math.min(b.w - dx, b.h - dy),
          );
          if (cover > 0) cost += 12 + cover * 1100;
          cost += Math.max(0, Math.min(w + b.w - dx, height + b.h - dy)) * 215;
        }
        if (cost < best) {
          best = cost;
          tile.gal = pos;
          placed[i] = { x, y, w, h: height };
        }
      }
  }
}
