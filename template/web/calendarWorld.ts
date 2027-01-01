import { YEAR } from "../src/data";
import { blueprint, jade, press } from "../src/edition";
import { Euler, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { counts, hues as palette } from "../src/calendar";
import type { FrameMap } from "../src/path";
import { dates, notes } from "../src/notes";
import { asset, pad, records, source, ratio as printAspect } from "../src/records";

export type Plate = { id: number; slide: number; name: string };
export type Cell = {
  day: number;
  month: number;
  date: string;
  ordinal: number;
  week: number;
  stars: number[];
  art: Plate[];
};
const mondayOffset = (new Date(Date.UTC(YEAR, 0, 1)).getUTCDay() + 6) % 7;
export const days: Cell[] = dates.map((date, day) => ({
  day,
  date,
  month: Number(date.slice(0, 2)) - 1,
  ordinal: Number(date.slice(3)) - 1,
  week: (day + mondayOffset) % 7,
  stars: [],
  art: [],
}));
for (let id = notes.length - 1; id >= 0; id--) days[notes[id].day].stars.push(id);
records.forEach((r) => {
  const cell = days.find((c) => c.date === r.date)!;
  r.art.forEach((name, slide) => cell.art.push({ id: r.id, slide, name }));
});
export type Hit = {
  cell: Cell;
  note?: number;
  art?: Plate;
  month?: number;
  x: number;
  y: number;
  w: number;
  h: number;
};
type Point = { x: number; y: number; scale: number };
type Tile = {
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  opacity: number;
  detail: number;
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const tau = Math.PI * 2;
const cols = ["一", "二", "三", "四", "五", "六", "日"];
const numFont = '"Geist Mono Variable", monospace';
const sansFont = '"Geist Variable", "PingFang SC", sans-serif';
const artCache = new Map<string, HTMLImageElement>();
const artImage = (name: string, rerender: () => void) => {
  const id = source(name);
  let img = artCache.get(id);
  if (!img) {
    img = new Image();
    img.decoding = "async";

    img.src = asset(name);
    artCache.set(id, img);
  }
  if (!img.complete) {
    img.onload = () => {
      img.onload = img.onerror = null;
      rerender();
    };
    img.onerror = () => {
      img.onload = img.onerror = null;
      artCache.delete(id);
    };
  }
  return img;
};
const maxDensity = Math.log1p(Math.max(1, ...counts));
const ramp = (n: number) => Math.log1p(n) / maxDensity;

// Calendar coordinates are in world space. A single perspective matrix projects
// the glass faces, nodes and billboard anchors, also on browsers without WebGL.
export class CalendarWorld {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  camera = new PerspectiveCamera();
  matrix = new Matrix4();
  rotation = new Matrix4();
  vec = new Vector3();
  width = 0;
  height = 0;
  cx = 0;
  cy = 0;
  viewW = 0;
  viewH = 0;
  focal = 0;
  portrait = false;
  angle = 0;
  tilt = 0;
  zoom = 1;
  panX = 0;
  panY = 0;
  offsetX = 0;
  offsetY = 0;
  yaw = 0;
  pitch = 0.64;
  magnification = 1;
  month = -1;
  day = -1;
  hovered: Hit | null = null;
  selected = -1;
  invalidate?: () => void;
  private changing = true;
  private pending = true;
  get dirty() {
    return this.pending;
  }
  set dirty(value: boolean) {
    this.pending = value;
    if (value) this.invalidate?.();
  }
  get moving() {
    return this.changing;
  }
  set moving(value: boolean) {
    this.changing = value;
    if (value) this.invalidate?.();
  }
  tiles: Tile[] = [];
  goal: Tile[] = [];
  hits: Hit[] = [];
  last = 0;
  detail = 0;
  atlas = 1;
  colors: HTMLCanvasElement[];
  projection: FrameMap = { stars: new Float32Array(notes.length * 3), art: [] };
  from?: FrameMap;
  arrive = 1;
  start = 0;
  begin(from: FrameMap, now: number) {
    this.from = from;
    this.start = now;
    this.arrive = 0;
    this.pitch = 1.04;
    this.yaw = 0.22;
  }
  amber: HTMLCanvasElement;
  origins?: Record<string, number>;
  constructor(canvas: HTMLCanvasElement, origins?: Record<string, number>) {
    this.origins = origins;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.colors = palette.map((c) => this.bloom(c));
    this.amber = this.bloom("255,157,66");
    this.resize();
  }
  bloom(rgb: string) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    const fill = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    [0.72, 0.25, 0.08, 0.013, 0].forEach((v, i) =>
      fill.addColorStop([0, 0.085, 0.24, 0.6, 1][i], "rgba(" + rgb + "," + v + ")"),
    );
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 96, 96);
    return canvas;
  }
  resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(2.25, window.devicePixelRatio || 1, Math.sqrt(5500000 / (w * h)));
    const pixelsW = Math.round(w * ratio);
    const pixelsH = Math.round(h * ratio);
    // The observer's first callback often repeats the constructor's measurement.
    // Clearing the canvas here would also snap an incoming focus to its final tile.
    if (
      this.width === w &&
      this.height === h &&
      this.canvas.width === pixelsW &&
      this.canvas.height === pixelsH
    )
      return;
    const sx = w / (this.width || w),
      sy = h / (this.height || h);
    this.canvas.width = pixelsW;
    this.canvas.height = pixelsH;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.width = w;
    this.height = h;
    this.portrait = w / h <= 0.92;
    this.cx = w * 0.5;
    this.focal = Math.max(w, h) * 1.67;
    this.camera.aspect = w / h;
    this.camera.fov = (Math.atan(h / (this.focal * 2)) * 360) / Math.PI;
    this.camera.near = 0.1;
    this.camera.far = this.focal * 5;
    this.camera.position.z = this.focal;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.layout();
    this.pan(this.panX * sx, this.panY * sy);
    this.offsetX *= sx;
    this.offsetY *= sy;
    this.tiles = this.goal.map((t) => ({ ...t }));
  }
  // Twelve calendar blocks on a single typeset sheet. Use the
  // weekday column and local week for a date, including six-week months.
  private folio(cell: Cell) {
    const across = this.portrait ? 3 : 4;
    const acrossRows = 12 / across;
    const blockW = this.viewW / across,
      blockH = this.viewH / acrossRows;
    const cx = ((cell.month % across) - (across - 1) / 2) * blockW;
    const cy = ((acrossRows - 1) / 2 - Math.floor(cell.month / across)) * blockH;
    const dx = blockW / 7.9,
      dy = blockH / 7.8;
    const row = Math.floor((cell.ordinal + ((cell.week - (cell.ordinal % 7) + 7) % 7)) / 7);
    return {
      x: cx + (cell.week - 3) * dx,
      y: cy + (1.86 - row) * dy,
      w: dx * 0.93,
      h: dy * 0.93,
      z: dy * (0.018 + 0.15 * ramp(cell.stars.length)),
      opacity: 1,
      detail: 0,
    };
  }
  layout() {
    const w = this.width,
      h = this.height,
      p = this.portrait,
      m = this.month,
      d = this.day;
    const top = p ? 109 : h <= 550 ? 50 : Math.max(h * 0.105, 74);
    const bottom = p ? Math.max(h * 0.18 + 24, 148) : h <= 550 ? 84 : Math.max(h * 0.181, 138);
    const extra = m === -1 ? 0 : Math.min(55, h * 0.075);
    this.cy = (top + extra + h - bottom) * 0.5;
    this.viewH = Math.max(100, h - bottom - top - extra);
    this.viewW = w * (m < 0 ? (p ? 0.865 : w / h < 1.25 ? 0.84 : 0.9) : p ? 0.94 : 0.9);
    const tw = this.viewW,
      th = this.viewH;
    const xStep = p ? tw / 13.6 : tw / 33.5;
    const yStep = p ? th / 30.8 : th / 11.85;
    const targetMonth = days.find((c) => c.month === m);
    const monthRows = targetMonth
      ? Math.ceil((targetMonth.week + days.filter((c) => c.month === m).length) / 7)
      : 5;
    const rowH = Math.min(th / (monthRows + 0.9), tw * (p ? 0.221 : 0.175));
    const colW = Math.min(tw / 7.3, rowH * 1.56);
    this.goal = days.map((c) => {
      const r = ramp(counts[c.day]);
      const inMonth = c.month === m;
      if (press && m < 0) return this.folio(c);
      if (d === c.day) {
        const width = Math.min(tw * 0.94, th * 1.87);
        return {
          x: 0,
          y: 0,
          w: width,
          h: Math.min(th * 0.9, width * 1.5),
          z: 15,
          opacity: 1,
          detail: 1,
        };
      }
      if (inMonth && d < 0) {
        const row = Math.floor((c.ordinal + targetMonth!.week) / 7);
        return {
          x: (c.week - 3) * colW,
          y: ((monthRows - 1) * 0.5 - row - 0.32) * rowH,
          w: colW * 0.947,
          h: rowH * 0.935,
          z: (0.015 + 0.1 * r) * rowH,
          opacity: 1,
          detail: 0,
        };
      }
      return {
        x: ((p ? c.month - 5.5 : c.ordinal - 15) + 0.32) * xStep * (m < 0 ? 1 : 1.28),
        y: ((p ? 15 - c.ordinal : 5.5 - c.month) - 0.34) * yStep * (m < 0 ? 1 : 1.32),
        w: xStep * 0.929,
        h: yStep * 0.892,
        z: (0.01 + 0.07 * r) * yStep,
        opacity: m < 0 ? 1 : 0,
        detail: 0,
      };
    });
    this.moving = true;
    this.dirty = true;
  }
  focus(month: number, day = -1) {
    this.month = month;
    this.day = day;
    this.angle = 0;
    this.tilt = 0;
    this.zoom = 1;
    this.panX = this.panY = 0;
    this.hovered = null;
    this.hits.length = 0;
    this.layout();
  }
  drag(dx: number, dy: number) {
    if (this.zoom > 1) {
      this.pan(this.panX + dx, this.panY + dy);
      return;
    }
    this.angle = clamp(this.angle + dx * 0.003, -0.61, 0.61);
    this.tilt = clamp(this.tilt + dy * 0.003, -0.38, 0.42);
    this.moving = true;
  }
  private pan(x: number, y: number) {
    // Work in unzoomed CSS pixels. A rotated year can project past the
    // screen edge, whereas a sparse day may only occupy a small central area.
    const extra = Math.abs(this.zoom - 1);
    const halfW = this.width / 2,
      halfH = this.viewH / 2;
    let left = 0,
      right = 0,
      top = 0,
      bottom = 0;
    for (const hit of this.hits) {
      const px = hit.x - this.offsetX - this.cx;
      const py = hit.y - this.offsetY - this.cy;
      left = Math.max(left, hit.w / 2 - px);
      right = Math.max(right, hit.w / 2 + px);
      top = Math.max(top, hit.h / 2 - py);
      bottom = Math.max(bottom, hit.h / 2 + py);
    }
    const limit = (extent: number, half: number) => {
      const reach = this.hits.length ? extent / this.magnification : half;
      const overflow = Math.max(0, reach - half + 12);
      // A small gutter lets a pinch pull an edge target away from the bezel.
      return (
        (reach + Math.min(reach, half) * 0.15) * extra + overflow * clamp((this.zoom - 1) * 5, 0, 1)
      );
    };
    this.panX = clamp(x, -limit(right, halfW), limit(left, halfW));
    this.panY = clamp(y, -limit(bottom, halfH), limit(top, halfH));
    // For a sparse, tilted day the nearest horizontal and vertical edges can
    // belong to different items. Leave a reachable target in the viewport.
    if (this.day >= 0 && this.zoom > 1 && this.hits.length) {
      const k = this.zoom / this.magnification;
      const edgeX = Math.max(0, halfW - 22),
        edgeY = Math.max(0, halfH - 22);
      let best = Infinity,
        shiftX = 0,
        shiftY = 0;
      for (const hit of this.hits) {
        const px = (hit.x - this.offsetX - this.cx) * k + this.panX;
        const py = (hit.y - this.offsetY - this.cy) * k + this.panY;
        const dx = clamp(px, -edgeX, edgeX) - px;
        const dy = clamp(py, -edgeY, edgeY) - py;
        const dist = dx * dx + dy * dy;
        if (dist < best) {
          best = dist;
          shiftX = dx;
          shiftY = dy;
          if (!dist) break;
        }
      }
      this.panX += shiftX;
      this.panY += shiftY;
    }
    this.moving = true;
  }
  changeZoom(amount: number, x = this.cx, y = this.cy, dx = 0, dy = 0) {
    const next = clamp(this.zoom * Math.exp(amount), 0.7, 1.95);
    const ratio = next / this.zoom;
    this.zoom = next;
    // Transform around the previous midpoint, then translate to its current
    // location. Compose pointer events here even if no frame separated them.
    this.pan(
      this.panX * ratio + (x - this.cx) * (1 - ratio) + dx,
      this.panY * ratio + (y - this.cy) * (1 - ratio) + dy,
    );
  }
  point(x: number, y: number, z: number): Point {
    const v = this.vec.set(x, y, z).applyMatrix4(this.matrix);
    // Lens zoom after perspective keeps near and far points locked to the
    // same screen coordinate. All drawing and picking use this projection.
    return {
      x: this.cx + this.offsetX + v.x * this.width * 0.5 * this.magnification,
      y: this.cy + this.offsetY - v.y * this.height * 0.5 * this.magnification,
      scale: (this.magnification * this.focal) / (this.focal - vZ(this.rotation, x, y, z)),
    };
  }
  polygon(vertices: Point[], fill: string, stroke?: string) {
    const ctx = this.ctx;
    ctx.beginPath();
    vertices.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
  }
  line(a: Point, b: Point, color: string, width = 0.7) {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  text(value: string, x: number, y: number, size: number, color: string, mono = true) {
    const ctx = this.ctx;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "500 " + size + "px " + (mono ? numFont : sansFont);
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }
  draw(now: number, reduced: boolean) {
    if (!this.width || !this.tiles.length) return;
    if (this.from) {
      this.arrive = reduced ? 1 : clamp((now - this.start) / 940, 0, 1);
      if (this.arrive === 1) this.from = undefined;
      this.dirty = true;
    }
    const dt = Math.min(64, now - this.last || 16);
    if (!this.moving && !this.dirty && (this.month >= 0 || reduced || dt < 33)) return;
    this.last = now;
    this.dirty = false;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 0.012);
    let error = 0;
    const mix = (v: number, t: number) => {
      const delta = t - v;
      error = Math.max(error, Math.abs(delta));
      return Math.abs(delta) < 0.0001 || reduced ? t : v + delta * k;
    };
    const p = this.portrait,
      m = this.month,
      d = this.day;
    this.pitch = mix(
      this.pitch,
      clamp(
        (m < 0 ? (press ? 0.188 : p ? 0.47 : 0.67) : d < 0 ? 0.33 : 0.1) + this.tilt,
        0.05,
        1.09,
      ),
    );
    this.yaw = mix(this.yaw, (m < 0 ? (press ? -0.031 : p ? -0.075 : -0.125) : 0) + this.angle);
    this.magnification = mix(this.magnification, this.zoom);
    this.offsetX = mix(this.offsetX, this.panX);
    this.offsetY = mix(this.offsetY, this.panY);
    this.atlas = mix(this.atlas, m < 0 ? 1 : 0);
    this.detail = mix(this.detail, d >= 0 ? 1 : 0);
    this.tiles.forEach((t, i) => {
      const g = this.goal[i];
      t.x = mix(t.x, g.x);
      t.y = mix(t.y, g.y);
      t.z = mix(t.z, g.z);
      t.w = mix(t.w, g.w);
      t.h = mix(t.h, g.h);
      t.opacity = mix(t.opacity, g.opacity);
      t.detail = mix(t.detail, g.detail);
    });
    this.moving = !reduced && error > 0.0001;
    const drift = reduced ? 0 : Math.sin(now * 0.00029) * 0.012 * this.atlas;
    this.rotation.makeRotationFromEuler(new Euler(-this.pitch, this.yaw + drift, 0, "YXZ"));
    this.matrix
      .multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
      .multiply(this.rotation);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.globalAlpha = 1;
    this.hits.length = 0;
    this.projection.stars.fill(NaN);
    this.projection.art.length = 0;
    const list = days.filter((c) => this.tiles[c.day].opacity > 0.01);
    list.sort((a, b) => {
      const x = this.tiles[a.day],
        y = this.tiles[b.day];
      return vZ(this.rotation, x.x, x.y, 0) - vZ(this.rotation, y.x, y.y, 0);
    });
    for (const c of list) this.slab(c, this.tiles[c.day]);
    for (const c of list) if (c.art.length) this.pictures(c, this.tiles[c.day]);
    ctx.globalAlpha = 1;
    this.axes();
    ctx.globalAlpha = 1;
  }
  // Read a day clockwise from noon, starting at the outer ring.
  private dayLens(c: Cell, w: number, h: number) {
    const side = c.art.length > 0;
    const x = side && !this.portrait ? -0.295 * w : 0;
    const y = side && this.portrait ? -0.292 * h : 0;
    const width = side && !this.portrait ? 0.352 * w : 0.84 * w;
    const height = side && this.portrait ? 0.372 * h : 0.86 * h;
    const radius = Math.min(width, height) * 0.44;
    return { x, y, radius };
  }
  // Each note belongs to a date. Calendar position does not imply a relationship.
  slab(c: Cell, t: Tile) {
    const { x, y, z, w, h, opacity } = t;
    const ctx = this.ctx;
    const hot = this.hovered?.cell === c;
    const year = this.atlas;
    const day = t.detail;
    const color = palette[c.month];
    const n = c.stars.length;
    const top = this.point(x, y, z);
    const floor = this.point(x, y, 0);
    const a = this.point(x - w / 2, y + h / 2, 0);
    const b = this.point(x + w / 2, y + h / 2, 0);
    const v = this.point(x + w / 2, y - h / 2, 0);
    const u = this.point(x - w / 2, y - h / 2, 0);
    const accent = c.art.length
      ? press
        ? "214,50,15"
        : blueprint
          ? "194,253,47"
          : "255,188,118"
      : color;
    ctx.globalAlpha = opacity * this.arrive ** 3;
    if (day < 0.85) {
      const outline = hot
        ? 0.85
        : c.art.length
          ? 0.5
          : (press ? 0.17 : blueprint ? 0.21 : 0.085) + 0.14 * (1 - year);
      const paperFill = press
        ? 0.006 + ramp(n) * 0.064
        : blueprint
          ? 0.036 + ramp(n) * 0.15
          : jade
            ? 0.016 + ramp(n) * 0.08
            : 0.007;
      this.polygon(
        [a, b, v, u],
        "rgba(" + accent + "," + (hot ? 0.2 : c.art.length ? paperFill + 0.029 : paperFill) + ")",
        "rgba(" + accent + "," + outline + ")",
      );
      if (c.art.length || hot) this.line(u, v, "rgba(" + accent + ",.82)", 1.3);
      this.hits.push({
        cell: c,
        x: floor.x,
        y: floor.y,
        w: Math.abs(b.x - a.x) * 1.07,
        h: Math.abs(u.y - a.y) * 1.08,
      });
    }
    if (year < 0.98 && day < 0.95) {
      const at = this.point(x - w * 0.335, y + h * 0.321, 0);
      ctx.globalAlpha = (1 - year) * opacity * (1 - day);
      this.text(
        pad(c.ordinal + 1),
        at.x,
        at.y,
        clamp(w * 0.128, this.portrait ? 10.8 : 10, 15) * at.scale,
        press
          ? c.art.length
            ? "#bf3109"
            : "#171714"
          : blueprint
            ? c.art.length
              ? "#ccff44"
              : "#e3faff"
            : jade
              ? c.art.length
                ? "#ffba65"
                : "#d4f1db"
              : c.art.length
                ? "#ffd69a"
                : "#d4e4fc",
      );
    }
    ctx.globalAlpha = opacity;
    if (!n) {
      if (day > 0.93 && !c.art.length)
        this.text("这一天没有笔记", top.x, top.y, 14, press ? "#56514a" : "#93abc5", false);
      return;
    }
    const panel = c.art.length > 0 ? day * (this.portrait ? 0.47 : 0.52) : 0;
    const usableW = w * (1 - panel * (this.portrait ? 0 : 1));
    const usableH = h * (1 - panel * (this.portrait ? 1 : 0));
    const span = Math.min(usableW, usableH);
    const gx = x - (w - usableW) * 0.5;
    const gy =
      y - (h - usableH) * 0.5 - h * (c.art.length ? 0.242 : 0.103 * (1 - year)) * (1 - day);
    const phase = c.day * 1.131;
    const halo = this.colors[c.month];
    const pitch = span / Math.sqrt(n);
    const face = this.dayLens(c, w, h);
    // Busy days need more than a single circumference on a phone. Reserve
    // the centre for the count and balance the notes between concentric rings.
    const rings = Math.max(1, Math.ceil(Math.sqrt(n / Math.max(20, (face.radius * tau) / 18))));
    const perRing = Math.ceil(n / rings);
    const selected =
      this.hovered?.note ??
      (this.hovered?.art ? this.origins?.[this.hovered.art.name] : undefined) ??
      (this.selected >= 0 ? this.selected : undefined);
    if (day > 0.5) {
      const center = this.point(x + face.x, y + face.y, z);
      const measure = face.radius * center.scale;
      const digits = Math.max(2, String(n).length);
      const font = clamp(measure * Math.min(0.74, 1.55 / digits) * (rings > 1 ? 0.76 : 1), 12, 132);
      const label = clamp(measure * 0.157, 10, 17);
      const serial =
        selected !== undefined && notes[selected].day === c.day ? notes[selected].index + 1 : 0;
      ctx.globalAlpha = opacity * this.arrive * clamp(2 * day - 1, 0, 1);
      ctx.fillStyle = press ? "#191815" : blueprint ? "#ccff55" : jade ? "#fff0d1" : "#f0f4ff";
      ctx.font = (press ? "845 " : blueprint ? "670 " : "310 ") + font + "px " + sansFont;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pad(serial || n), center.x, center.y - label * 0.55);
      this.text(
        serial ? "/ " + pad(n) : "条笔记",
        center.x,
        center.y + font * 0.48,
        label,
        "rgb(" + color + ")",
        !!serial,
      );
    }
    c.stars.forEach((id, i) => {
      const dist = n === 1 ? 0 : Math.sqrt((i + 0.52) / n);
      const angle = phase * 0.65 + i * 2.399963;
      // A compact, chronological type case. Columns and rows are
      // functions of the actual count; a single entry is always centered.
      const columns = Math.ceil(Math.sqrt(n * 1.39));
      const rows = Math.ceil(n / columns);
      const line = Math.floor(i / columns);
      const used = Math.min(columns, n - line * columns);
      const dx =
        press || blueprint
          ? (2 * ((i % columns) - (used - 1) * 0.5)) / columns
          : Math.cos(angle) * dist;
      const dy =
        press || blueprint ? (2 * ((rows - 1) * 0.5 - line)) / rows : Math.sin(angle) * dist;

      const ring = Math.floor(i / perRing);
      const slots = Math.min(n - ring * perRing, perRing);
      const bearing = (tau * (i % perRing)) / slots;
      const radius = face.radius * (1 - (0.43 * ring) / Math.max(1, rings - 1));
      const dstX = face.x + Math.sin(bearing) * radius;
      const dstY = face.y + Math.cos(bearing) * radius;
      const node = this.point(
        (gx + dx * usableW * 0.365) * (1 - day) + (x + dstX) * day,
        (gy + dy * usableH * (c.art.length ? 0.172 : 0.312)) * (1 - day) + (y + dstY) * day,
        z,
      );
      if (this.from) {
        const src = this.from.stars;
        const u = clamp((this.arrive - 0.2 * notes[id].u) / 0.8, 0, 1);
        const v = u * u * (3 - 2 * u);
        const x0 = (1 + src[3 * id]) * this.width * 0.5;
        const y0 = (1 - src[3 * id + 1]) * this.height * 0.5;
        node.x = x0 + (node.x - x0) * v + Math.cos(phase + i) * 0.16 * this.width * v * (1 - v);
        node.y = y0 + (node.y - y0) * v - Math.sin(phase + i) * 0.38 * this.height * v * (1 - v);
      }
      this.projection.stars[3 * id] = (node.x / this.width) * 2 - 1;
      this.projection.stars[3 * id + 1] = 1 - (2 * node.y) / this.height;
      const active = day > 0.95 ? selected === id : this.hovered?.note === id;
      const room = Math.min(
        (radius * tau) / slots,
        rings > 1 ? (face.radius * 0.48) / (rings - 1) : Infinity,
      );
      const r =
        (clamp(pitch * 0.151, 0.92 - year * 0.45, 2.25) * (1 - day) +
          clamp(room * 0.158, 0.74, 5.1) * day) *
        node.scale *
        (active ? 1.75 : 1.12);
      const size = r * (active ? 16 : 10);
      ctx.globalAlpha = opacity * (active ? 1 : 0.78);
      if (!press && !blueprint)
        ctx.drawImage(halo, node.x - size * 0.5, node.y - size * 0.5, size, size);
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      if (blueprint && day < 0.5) ctx.rect(node.x - r, node.y - r, r * 2, r * 2);
      else ctx.arc(node.x, node.y, r, 0, tau);
      ctx.fillStyle = active ? (press ? "#e23412" : "#fff") : "rgb(" + color + ")";
      ctx.fill();
      if (active) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(" + color + ",.9)";
        ctx.beginPath();
        ctx.arc(node.x, node.y, clamp(pitch * 0.2, 9, 18) * node.scale, 0, tau);
        ctx.stroke();
      }
      if (this.month < 0) return;
      const target = day > 0.5 ? clamp(pitch * 0.66, 23, 52) * node.scale : Math.max(6, r * 3.8);
      this.hits.push({
        cell: c,
        note: id,
        x: node.x,
        y: node.y,
        w: target,
        h: target,
      });
    });
  }
  pictures(c: Cell, t: Tile) {
    const { x, y, z, w, h, detail, opacity } = t;
    const ctx = this.ctx,
      n = c.art.length;
    const isHot = this.hovered?.cell === c;
    // Fit the complete row of originals using their intrinsic aspect
    // ratios. Tall images, in particular, no longer pay for a square slot.
    const panelW = w * (this.portrait ? 0.94 : 0.55);
    const panelH = h * (this.portrait ? 0.54 : 0.88);
    let columns = 1;
    let step = 0;
    const aspectRatios = c.art.map((pic) => printAspect(pic.name));
    const lineWidth = (first: number, count: number) =>
      aspectRatios.slice(first, first + count).reduce((s, a) => s + a + 0.075, 0);
    for (let k = 1; k <= n; k++) {
      let longest = 0;
      for (let i = 0; i < n; i += k) longest = Math.max(longest, lineWidth(i, k));
      const fit = Math.min(panelW / longest, panelH / (Math.ceil(n / k) * 1.08));
      if (fit > step) {
        step = fit;
        columns = k;
      }
    }
    const rows = Math.ceil(n / columns);
    const year = this.atlas;
    // Keep the stack and the notes inside separate bands of the date tile.
    const anchor = this.point(x + w * 0.18 * (1 - year), y + h * (0.214 - 0.06 * year), z);
    const base =
      Math.min(w * (0.414 + 0.342 * year), h * (0.48 + 0.036 * year)) *
      anchor.scale *
      (n > 1 ? 0.86 : 1);
    const lift = anchor.y;
    const targets = c.art.map((_, i) => {
      const row = Math.floor(i / columns);
      const first = row * columns;
      const left = lineWidth(first, i - first) - 0.5 * lineWidth(first, columns);
      return this.point(
        x + (this.portrait ? 0 : w * 0.204) + (left + 0.5 * (aspectRatios[i] + 0.075)) * step,
        y + (this.portrait ? h * 0.2 : 0) + ((rows - 1) * 0.5 - row) * step * 1.08,
        z + 1,
      );
    });
    // A real memo ID, available only in the private reader, enables paired highlighting.
    c.art.forEach((art, i) => {
      const img = artImage(art.name, () => {
        this.dirty = true;
      });
      const item = targets[i];
      const active =
        this.hovered?.art === art ||
        (detail > 0.95 &&
          this.hovered?.note !== undefined &&
          this.origins?.[art.name] === this.hovered.note);
      const s = n > 1 ? i / (n - 1) - 0.5 : 0;
      let px = (anchor.x + s * base * 0.31) * (1 - detail) + item.x * detail;
      let py = (lift - s * base * 0.17) * (1 - detail) + item.y * detail;
      let width =
        (base * (1 - detail) + step * item.scale * Math.max(1, aspectRatios[i]) * 0.968 * detail) *
        (active ? 1.055 : 1);
      const src = this.from?.art[art.id];
      let reveal = 1;
      if (src) {
        const u = clamp((this.arrive - 0.005 * art.id) / 0.845, 0, 1);
        const v = u * u * (3 - 2 * u);
        reveal = v;
        px = px * v + (src.x + 1) * this.width * 0.5 * (1 - v);
        py = py * v + (1 - src.y) * this.height * 0.5 * (1 - v) - 0.3 * this.height * v * (1 - v);
        width = width * v + src.w * this.width * (1 - v);
      }
      // Use the entire photo when the day opens, including tall and panoramic originals.
      const aspect = printAspect(art.name);
      const opened = detail * reveal;
      const height = width * ((1 - opened) * 0.78 + opened * Math.min(1, 1 / aspect));
      width *= 1 - opened + opened * Math.min(1, aspect);
      if (art.slide === 0)
        this.projection.art[art.id] = {
          x: (px / this.width) * 2 - 1,
          y: 1 - (2 * py) / this.height,
          w: width / this.width,
        };
      const ox = px - width * 0.5,
        oy = py - height * 0.5;
      ctx.globalAlpha = opacity * (art.slide === 0 ? 1 : this.arrive ** 4);
      if (i === 0 || detail > 0.9)
        ctx.drawImage(this.amber, px - width, py - width * 0.93, width * 2, width * 2);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((1 - detail) * (s * 0.2 + Math.sin(c.day) * 0.052));
      ctx.fillStyle = "#080d19";
      ctx.fillRect(-width / 2 - 1, -height / 2 - 1, width + 2, height + 2);
      if (img.complete && img.naturalWidth) {
        const sw = img.naturalWidth,
          sh = img.naturalHeight;
        const ratio = Math.min(sw / width, sh / height);
        ctx.drawImage(
          img,
          (sw - width * ratio) / 2,
          (sh - height * ratio) / 2,
          width * ratio,
          height * ratio,
          -width / 2,
          -height / 2,
          width,
          height,
        );
      }
      ctx.strokeStyle = press
        ? isHot || active
          ? "#ed2d0b"
          : "#4a4943"
        : blueprint
          ? isHot || active
            ? "#deff2e"
            : "#9affff"
          : active
            ? "#ffffff"
            : isHot
              ? "#ffce90"
              : "#ffd8a5ab";
      ctx.lineWidth = active ? 1.8 : 0.9;
      ctx.strokeRect(-width / 2, -height / 2, width, height);
      ctx.restore();
      this.hits.push({
        cell: c,
        art,
        x: ox + width / 2,
        y: oy + height / 2,
        w: width,
        h: height,
      });
    });
    if (n > 1 && detail < 0.1 && this.arrive > 0.8 && (year < 0.5 || base >= 16)) {
      const badge = clamp(base * 0.29, 6, 9);
      const px = anchor.x + base * 0.41,
        py = lift + base * 0.205;
      ctx.fillStyle = press ? "#1a1917" : blueprint ? "#001363" : "#261b11";
      ctx.beginPath();
      ctx.arc(px, py, badge, 0, tau);
      ctx.fill();
      this.text(
        String(n),
        px,
        py,
        clamp(badge * 1.25, 8, 10),
        press ? "#fff9e8" : blueprint ? "#d9ff65" : "#ffdaa5",
      );
    }
  }
  axes() {
    const p = this.portrait,
      ctx = this.ctx;
    if (this.month < 0) {
      ctx.globalAlpha = this.atlas * this.arrive ** 3;
      for (let i = 0; i < 12; i++) {
        const c = days.find((cell) => cell.month === i)!;
        const t = this.tiles[c.day];
        if (press) {
          const hot = this.hovered?.cell.month === i;
          const header = this.point(t.x + ((3 - c.week) * t.w) / 0.93, t.y + t.h * 1.31, 0);
          const size = clamp(t.h * 0.68, 9, 18);
          this.text(pad(i + 1), header.x, header.y, size, hot ? "#e53814" : "#181713");
          this.hits.push({
            cell: c,
            month: i,
            x: header.x,
            y: header.y,
            w: 6.8 * t.w,
            h: Math.max(10, t.h),
          });
          continue;
        }
        const a = this.point(t.x - (p ? 0 : t.w * 1.37), t.y + (p ? t.h * 1.65 : 0), 0);
        if (p) a.y -= Math.min(25, this.viewH * 0.052);
        else a.x = Math.max(17, a.x - 7);
        const hot = this.hovered?.cell.month === i;
        this.text(
          pad(i + 1),
          a.x,
          a.y,
          clamp(t.w * 0.48, 10, 17),
          hot ? (press ? "#ce3613" : "#fff1d5") : "rgb(" + palette[i] + ")",
        );
        this.hits.push({
          cell: c,
          month: i,
          x: a.x,
          y: a.y,
          w: p ? t.w : 36,
          h: p ? 31 : t.h * 0.9,
        });
      }
      if (press) return;
      // Measure the projected row pitch at the far and near edges. Short
      // screens and steep camera angles need a coarser ruler, not smaller type.
      const first = this.tiles[0];
      const last = this.tiles[30];
      const spacing = (t: Tile) => {
        const start = this.point(t.x, t.y, 0);
        const end = this.point(t.x + (p ? 0 : t.w), t.y - (p ? t.h : 0), 0);
        return p ? Math.abs(end.y - start.y) : Math.abs(end.x - start.x);
      };
      const pitch = Math.min(spacing(first), spacing(last));
      const interval = pitch < (p ? 6 : 10) ? 5 : pitch < (p ? 10 : 17) ? 2 : 1;
      const focus = this.hovered?.month === undefined ? this.hovered?.cell.ordinal : undefined;
      for (let i = 0; i < 31; i++) {
        const t = this.tiles[i];
        const a = this.point(t.x - (p ? t.w * 1.1 : 0), t.y + (p ? 0 : t.h * 1.55), 0);
        if (p) a.x = Math.max(18, a.x);
        else a.y -= Math.min(22, this.viewH * 0.036);
        const hot = focus === i;
        if (hot || (i % interval === 0 && (focus === undefined || Math.abs(focus - i) >= interval)))
          this.text(
            pad(i + 1),
            a.x,
            a.y,
            clamp(t.w * 0.32, 9, 12),
            press ? (hot ? "#d72f12" : "#403b35") : hot ? "#ffffff" : "#a2b6cc",
          );
      }
    } else if (this.day < 0) {
      const c = days.find((cell) => cell.month === this.month)!;
      const t = this.tiles[c.day];
      ctx.globalAlpha = 1 - this.atlas;
      cols.forEach((weekday, i) => {
        const a = this.point(t.x + ((i - c.week) * t.w) / 0.947, t.y + t.h * 1.13, 0);
        this.text(
          weekday,
          a.x,
          a.y,
          12,
          press
            ? i >= 5
              ? "#d43713"
              : "#35322c"
            : blueprint
              ? i >= 5
                ? "#cbff72"
                : "#e7f7ff"
              : i >= 5
                ? "#ffcc99"
                : "#a8c0da",
          false,
        );
      });
    }
  }
  pick(x: number, y: number): Hit | null {
    if (this.arrive < 0.64) return null;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const hit = this.hits[i];
      if (
        (this.month >= 0 && this.month !== hit.cell.month) ||
        (this.day >= 0 && this.day !== hit.cell.day) ||
        this.tiles[hit.cell.day].opacity < 0.56
      )
        continue;
      if (Math.abs(x - hit.x) <= hit.w / 2 && Math.abs(y - hit.y) <= hit.h / 2) {
        if (hit.note === undefined) return hit;
        let closest = hit,
          best = Math.hypot(x - hit.x, y - hit.y);
        for (let j = i - 1; j >= 0; j--) {
          const next = this.hits[j];
          if (next.cell !== hit.cell || next.note === undefined) break;
          const distance = Math.hypot(x - next.x, y - next.y);
          if (distance < best) {
            closest = next;
            best = distance;
          }
        }
        return closest;
      }
    }
    return null;
  }
}
function vZ(mat: Matrix4, x: number, y: number, z: number) {
  const e = mat.elements;
  return e[2] * x + e[6] * y + e[10] * z;
}
