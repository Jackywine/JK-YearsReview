import { dateSurface } from "./strips";
import { emulsion, surface } from "./surface";
import { custom, press, blueprint, jade } from "./edition";
import * as T from "three";
import { artworkArc, timeRuler, trackPoint } from "./orbit";
import { spaceGalaxy, spacePrints } from "./spacing";
import { dates, notes } from "./notes";
import { nebula } from "./nebula";
import { makeLaunch, fly, course } from "./launch";
import { makeDust, random } from "./dust";
import {
  clamp,
  mix,
  D,
  TAU,
  ellipse,
  Pose,
  type Flight,
  aspectFlags,
  ease,
  sheetLayout,
} from "./path";
import { source, ratio, records, isIllustration } from "./records";

const artVS = `
varying vec2 tex;
void main(){
 tex=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const artFS = `
uniform sampler2D art;
uniform float strength,border,alpha,highlight;
varying vec2 tex;
void main(){
 vec2 cen=abs(tex-.5);
 float edge=max(cen.x,cen.y);
 vec3 c=texture2D(art,tex).rgb;
 float mono=dot(c,vec3(.28,.55,.17));
 ${emulsion}
 gl_FragColor=vec4(c,alpha);
}`;
type Picture = ReturnType<typeof frame>;
function frame(tex: T.Texture, k: string) {
  const uniforms = {
    art: { value: tex },
    strength: { value: 1 },
    alpha: { value: 1 },
    highlight: { value: 0 },
    border: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    uniforms,
    vertexShader: artVS,
    fragmentShader: artFS,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
  return { mesh, k, uniforms };
}
export type Loader = (s: string) => string;
export type Label = {
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
};
export function createWorld(
  a: number,
  asset: Loader,
  done: () => void,
  preloadFilm = false,
  viewportHeight = 1080,
  sequence = records,
  invalidate?: () => void,
) {
  const { mobile, span, density } = aspectFlags(a);
  const list = sequence;
  const sheet = sheetLayout(a, viewportHeight);
  const root = new T.Group(),
    sky = new T.Group(),
    plates = new T.Group();
  const ground = surface(a, () => {
    if (!disposed) invalidate?.();
  });
  root.add(ground, sky, plates);
  const launch = makeLaunch(a);
  root.add(launch.group);
  if (custom) {
    for (const stream of launch.streams) {
      stream.dest.fromArray(
        trackPoint(a, (stream.id + 0.5) / launch.streams.length),
      );
    }
  }
  const dust = makeDust(a, launch.streams);
  const { uniforms, points, filaments } = dust;
  const lines = timeRuler(a);
  const mist = nebula(a);
  sky.add(points, lines, filaments, mist);
  const strip = custom ? dateSurface(a, false) : null;
  const rings = press ? dateSurface(a, true) : null;
  if (strip) sky.add(strip);
  if (rings) sky.add(rings);
  const rng = random(1197),
    textures = new Map<string, T.Texture>();
  const loader = new T.TextureLoader();
  const covers = list.flatMap((x) => (preloadFilm ? x.art : [x.art[0]]));
  const names = Array.from(new Set(covers.map(source)));
  let disposed = false,
    todo = names.length;
  // The film readiness barrier only counts initial assets. In the browser,
  // every texture can wake a still frame, including lazily requested prints.
  function load(name: string, anisotropy: number, initial = false) {
    const settled = () => {
      if (disposed) return;
      invalidate?.();
      if (initial && !--todo) done();
    };
    const tex = loader.load(asset(name), settled, undefined, settled);
    tex.anisotropy = anisotropy;
    textures.set(name, tex);
    return tex;
  }
  names.forEach((name) => load(name, 4, true));
  const maps = list.map((record, i) => {
    const k = record.art[0],
      item = frame(textures.get(source(k))!, k);
    plates.add(item.mesh);
    const u = artworkArc(i),
      t = (0.5 - u) * TAU;
    const lane = Math.min(
      launch.streams.length - 1,
      Math.floor(u * launch.streams.length),
    );
    const day = dates.indexOf(record.date);
    const batch = list.filter((r) => r.date === record.date);
    const dailyIndex = batch.indexOf(record) - (batch.length - 1) / 2;
    // A cover's size depends on usable space, its actual neighbours
    // and whether it's a photograph. No hardcoded image IDs or dates.
    const large = !isIllustration(k);
    const size =
      (large ? 0.108 : 0.094) *
      (mobile ? 0.78 : Math.min(1, span / 1.42)) *
      density *
      (1 + 0.35 * Math.max(0, 1 - list.length / 24));
    const offset = (i % 2 === 0 ? -0.122 : 0.136) * (mobile ? 0.66 : 1);
    const origin = ellipse(
      t,
      a,
      1 + offset,
      Math.sin(t) * offset * 0.17,
      0.07 * rng() - 0.025,
    );
    const gal = origin.slice();
    const { cols, rows, dx, dy } = sheet;
    const flat = [
      dx * ((i % cols) - (cols - 1) / 2),
      0.5 - sheet.middle - dy * (Math.floor(i / cols) - (rows - 1) / 2),
      0,
    ];
    const gridW = Math.min(
      dx * 0.895,
      dy * (mobile && viewportHeight > 650 ? 0.607 : 0.7) * ratio(k),
    );
    const swivel = rng() - 0.5;
    const p = new T.Vector3(),
      label: Label = { x: 0, y: 0, w: 0, h: 0, visible: false };
    return {
      ...item,
      i,
      t,
      lane,
      origin,
      centre: ellipse(t, a, 0, 0, origin[2] + 0.33 * Math.sin(t)),
      gal,
      galFactor: 0.64,
      flat,
      gridW,
      included: true,
      p,
      swivel,
      day,
      dailyIndex,
      batch: batch.length,
      read: 0,
      base: size,
      large,
      label,
    };
  });
  spacePrints(maps, a, viewportHeight);
  spaceGalaxy(maps, a, viewportHeight);
  // Companion prints from the same day's attachment group fly into shot with
  // the central photograph. All their positions are evaluated at frame time.
  const companions = list.flatMap(({ id, art }) =>
    art.slice(1).map((name, j) => {
      const tile = frame(
        textures.get(name) ?? textures.get(source(art[0]))!,
        name,
      );
      tile.mesh.visible = false;
      plates.add(tile.mesh);
      const side = j % 2 === 0 ? -1 : 1;
      const n = Math.floor((art.length - 1 + (j % 2 === 0 ? 1 : 0)) / 2);
      return { ...tile, side, n, id, j, ra: ratio(name), seed: rng() };
    }),
  );
  const ray = new T.Raycaster(),
    V = new T.Vector3(),
    rot = new T.Euler(0, 0, 0, "YXZ");
  const cards = maps.map((b) => b.mesh);
  const home = new T.Vector3(),
    lookup = new Map(cards.map((c, i) => [c, i]));
  const pick = (x: number, y: number, camera: T.Camera) => {
    ray.setFromCamera(new T.Vector2(x, y), camera);
    return (
      ray
        .intersectObjects(cards, false)
        .map((k) => lookup.get(k.object as Picture["mesh"])!)
        .find((i) => maps[i].uniforms.alpha.value > 0.09) ?? -1
    );
  };
  // A pointer just outside a print must not lock onto a note hidden under
  // its edge. The middle of every hover target has to remain clickable.
  const pickNote = (x: number, y: number, radius: number, camera: T.Camera) =>
    dust.nearest(x, y, radius, (cx, cy) => {
      if (Math.abs(cx) > 1 || Math.abs(cy) > 1 || pick(cx, cy, camera) >= 0)
        return false;
      // Check the nearest CSS pixel too, for integer pointer coordinates.
      const w = viewportHeight * a;
      const px = Math.round(((cx + 1) * w) / 2);
      const py = Math.round(((1 - cy) * viewportHeight) / 2);
      return pick((px * 2) / w - 1, 1 - (py * 2) / viewportHeight, camera) < 0;
    });
  function update(p: Pose, dpi: number, camera: T.Camera, incoming?: Flight) {
    const { time, grid, galaxy, turn, pitch, zoom, focus, item, over } = p;
    fly(camera, p.launch, a);
    launch.update(p.launch, camera);
    const f = focus;
    ground.material.uniforms.scene.value =
      (1 - 0.83 * grid) *
      (1 - 0.8 * f) *
      (1 - 0.7 * p.scan) *
      (1 - 0.56 * galaxy) *
      ease((p.launch - 1.53) / 1.86) *
      (1 - p.seal);
    const animated = p.lowMotion ? 0 : time;
    const drift = animated * (press ? 0.12 : jade ? 0.23 : 0.38);
    uniforms.phase.value = animated;
    uniforms.seal.value = p.seal;
    uniforms.focus.value = focus;

    uniforms.galaxy.value = galaxy;
    uniforms.grid.value = grid;
    uniforms.dpi.value = dpi;

    lines.material.uniforms.month.value = p.month;
    lines.material.uniforms.day.value =
      p.day >= 0
        ? p.day
        : p.follow >= 0
          ? notes[p.follow].day
          : (maps[p.over]?.day ?? -1);
    lines.material.uniforms.alpha.value =
      (1 - grid) *
      (1 - galaxy) *
      (1.07 - 0.55 * f) *
      (1 - 0.77 * p.scan) *
      ease((p.launch - 1.99) / 1.34);
    const ty = turn * (1 - grid) + 0.033 * Math.sin(drift * 0.33) * (1 - grid);
    const tx = pitch * (1 - grid) + 0.018 * Math.sin(drift * 0.45) * (1 - grid);
    rot.set(tx, ty, 0.018 * Math.sin(drift * 0.35) * (1 - grid));
    sky.rotation.copy(rot);
    const opacity =
      (custom ? 1 : 0.68) *
      galaxy *
      (1 - p.scan * 0.87) *
      (1 - grid) *
      (1 - p.seal) *
      (1 - 0.9 * f);
    mist.visible = !custom && opacity > 0.004;

    mist.material.uniforms.alpha.value = opacity * (p.month >= 0 ? 0.33 : 1);
    mist.material.uniforms.phase.value = animated;
    mist.rotation.z = 0.05 * Math.sin(animated * 0.23);
    const sn = Math.sin(mist.rotation.z),
      cs = Math.cos(mist.rotation.z);
    const scale = (1 + (zoom - 1) * (1 - f)) * (1 + f * 0.83);
    sky.scale.setScalar(scale);
    uniforms.zoom.value = scale;
    for (const node of maps) {
      const { p: pos, origin, gal, flat, i } = node;
      pos.set(...(origin as [number, number, number]));
      const breath = (custom ? 0.002 : 0.005) * Math.sin(drift + i);
      pos.x *= 1 + breath;
      pos.y += (origin[1] - node.centre[1]) * breath;
      pos
        .lerp(
          V.set(gal[0] * cs - gal[1] * sn, gal[0] * sn + gal[1] * cs, gal[2]),
          galaxy,
        )
        .lerp(V.fromArray(flat), grid)
        .applyEuler(rot)
        .multiplyScalar(scale);
    }
    const start = p.from >= 0 ? p.from : Math.floor(item),
      end = Math.ceil(item);
    const tween = p.from >= 0 ? ease(p.blend) : item % 1;
    home.copy(maps[start].p).lerp(maps[end].p, tween).multiplyScalar(-f);
    home.y += 0.048 * f;
    sky.position.copy(home);
    dust.update(p, camera, sky, incoming);
    if (incoming) {
      const land = ease((incoming.progress - 0.21) / 0.77);
      lines.material.uniforms.alpha.value *= land;
      mist.material.uniforms.alpha.value *= land;
    }
    if (strip) {
      strip.material.uniforms.alpha.value =
        lines.material.uniforms.alpha.value *
        (1 - f * 0.92) *
        (1 - p.scan * 0.83) *
        0.77;
      strip.material.uniforms.month.value = p.month;
      strip.visible = strip.material.uniforms.alpha.value > 0.001;
      if (jade) lines.material.uniforms.alpha.value *= 0.25;
    }
    if (rings) {
      rings.material.uniforms.alpha.value =
        mist.material.uniforms.alpha.value * 0.81;
      rings.material.uniforms.month.value = p.month;
      rings.rotation.copy(mist.rotation);
      rings.visible = rings.material.uniforms.alpha.value > 0.001;
    }
    for (const node of maps) {
      const {
        p: pos,
        i,
        mesh,
        swivel,
        large,
        base,
        uniforms: u,
        t,
        gridW,
      } = node;
      const k = (i === item ? list[i].art[p.slide] : null) || node.k;
      const key = source(k);
      u.art.value = textures.get(key) ?? load(key, 4);
      const weight =
        start === end
          ? Number(i === start)
          : i === start
            ? 1 - tween
            : i === end
              ? tween
              : 0;
      const selected = f * weight;
      const hover = over === i ? p.lift * (1 - 0.83 * grid) : 0;
      const l = 1 - grid;
      const ra = ratio(k);
      const goal = Math.min(
        (mobile ? 0.84 : 0.62) * a,
        ra * (mobile ? 0.44 : 0.535),
      );
      const x = pos.x + home.x,
        y = pos.y + home.y,
        z = pos.z + home.z;
      const zfactor = Math.max(0.05, (D - z) / D);
      const rest = mix(
        base *
          Math.min(1, Math.pow(ra, 0.84)) *
          (1 - node.origin[2] / D) *
          mix(1, node.galFactor, galaxy),
        gridW,
        grid,
      );
      const width = mix(
        rest * scale * (1 + hover * 0.65),
        goal *
          clamp(zfactor, 0.6, 1.4) *
          (1 + 0.018 * Math.sin(animated * 1.14) * l),
        selected,
      );
      const track = launch.streams[node.lane];
      const reveal = ease((p.launch - Math.max(2.02, track.end - 0.58)) / 0.68);
      mesh.position.set(x, y, z + 0.025 * hover);
      if (reveal < 1) {
        course(track, p.launch, V);
        mesh.position.lerp(V, 1 - reveal);
      }
      mesh.visible = reveal > 0.0001;
      let footprint = width;
      if (incoming) {
        const from = incoming.art[i];
        const u = ease((incoming.progress - i * 0.005) / 0.84);
        if (from) {
          mesh.position.x = mix(from.x * zfactor * a * 0.5, mesh.position.x, u);
          mesh.position.y = mix(from.y * zfactor * 0.5, mesh.position.y, u);
          mesh.position.z += u * (1 - u) * 0.52;
          footprint = mix(from.w * zfactor * a, width, u);
        } else footprint *= u;
      }
      mesh.scale.set(footprint, footprint / ra, 1);
      const flatness = l * (1 - selected) * (1 - 0.9 * hover);
      mesh.rotation.set(
        (swivel * 0.32 + 0.08 * Math.sin(t) + tx) * flatness +
          0.015 * Math.sin(drift * 2.7) * selected * l,
        (-0.64 * Math.cos(t) +
          swivel * 0.42 +
          Math.sin(drift + i) * 0.06 +
          ty * 0.18) *
          flatness +
          0.042 * Math.cos(drift * 2.32) * selected * l,
        (swivel * 0.51 + Math.cos(t) * 0.09 + 0.025 * Math.sin(drift + i)) *
          flatness,
      );
      if (custom) {
        const bank = (galaxy * 0.48 + 1 - galaxy) * flatness;
        if (press)
          mesh.rotation.set(
            0.12 * tx * bank,
            0.23 * ty * bank,
            -0.054 * Math.cos(t * 2.706) * bank,
          );
        else if (jade)
          mesh.rotation.set(
            0.05 * swivel * bank,
            (-t * 0.187 + ty * 0.29) * bank,
            0.033 * swivel * bank,
          );
        else if (blueprint)
          mesh.rotation.set(0.068 * bank, 0.57 * bank, 0.194 * bank);
      }
      // Give every reel its own approach and exit without altering the
      // first/last frame of a stop or the reader's target position.
      if (custom && p.cinema && p.travel > 0 && weight > 0) {
        const approach = p.travel * (i === start ? 1 : -1);
        if (press) {
          mesh.rotateY(approach * 1.24);
          mesh.position.x -= approach * 0.13 * span;
        } else if (blueprint) {
          mesh.rotateX(approach * 0.75);
          mesh.position.y += approach * 0.31;
          mesh.position.z -= p.travel * 0.09;
        } else {
          mesh.position.z += approach * 0.22;
          mesh.position.x -= approach * 0.072 * span;
        }
      }
      if (grid > 0.002 && p.heat > 0 && !p.lowMotion) {
        const dx = p.mx * a * 0.5 - x,
          dy = p.my * 0.5 - y;
        const reach =
          grid *
          (1 - f) *
          p.heat *
          Math.exp(-(dx * dx + dy * dy) / (mobile ? 0.014 : 0.051));
        mesh.rotateY(dx * reach * 1.8);
        mesh.rotateX(-dy * reach * 2.1);
        mesh.position.z += reach * 0.024;
      }
      if (reveal < 1) {
        mesh.rotateY((1 - reveal) * (1.16 + swivel));
        mesh.rotateX((1 - reveal) * 0.66);
      }
      mesh.scale.multiplyScalar(0.055 + 0.945 * reveal);
      const lit = p.day >= 0 && node.day === p.day;
      if (lit || node.read > 0) {
        node.read = mix(
          node.read,
          Number(lit),
          lit ? p.step : Math.min(1, p.step * 1.7),
        );
        if (node.read < 0.001) node.read = 0;
        const e = ease(node.read);
        const slot = Math.min(0.28, 0.49 * a) / node.batch;
        // A small contact sheet of the day's actual cover meshes.
        const w = Math.min(slot * (node.batch > 1 ? 0.93 : 1), 0.141 * ra);
        mesh.position.lerp(V.set(slot * node.dailyIndex, 0.085, 0), e);
        mesh.rotation.x *= 1 - e;
        mesh.rotation.y *= 1 - e;
        mesh.rotation.z *= 1 - e;
        mesh.scale.lerp(V.set(w, w / ra, 1), e);
        footprint = mix(footprint, w * zfactor, e);
      }
      mesh.renderOrder = 1 + z + selected * 4 + hover * 3 + node.read * 4;
      u.highlight.value = Math.max(
        hover,
        selected,
        grid,
        custom ? node.read : 0,
      );
      const dim = p.month >= 0 && list[i].month !== p.month;
      const light = mix(
        (large ? 0.94 : 0.62) + 0.08 * z,
        1,
        Math.max(hover, selected, grid),
      );
      u.alpha.value =
        clamp(1 - f * (1 - weight) * 1.07) *
        mix(dim ? 0.25 : 1, lit ? 1 : 0.155, p.scan) *
        (1 - 0.12 * p.travel) *
        (1 - p.seal) *
        (node.included ? 1 : 1 - grid * (1 - selected)) *
        p.plates *
        reveal;
      u.strength.value = mix(light, 1, node.read);
      u.border.value = 0.4 * (1 - selected) + hover * 0.53;
      const label = node.label;
      V.copy(mesh.position).project(camera);
      label.x = V.x;
      label.y = V.y;
      label.w = footprint / zfactor / a;
      label.h = width / zfactor / ra;
      label.visible =
        V.z < 1 && V.z > 0 && Math.abs(V.x) < 1 && Math.abs(V.y) < 1;
    }
    for (const c of companions) {
      const { mesh, id, j, side, n, ra, k, seed } = c;
      mesh.visible = false;
      if (!p.cinema && grid > 0.08 && f < 0.88 && j < 3) {
        const cover = maps[id].mesh;
        const key = source(k);
        const tex = textures.get(key) ?? load(key, 1);
        if (!tex.image) continue;
        const size = ease((grid - 0.08) / 0.87) * (1 - ease(f / 0.88));
        const pop = Number(over === id) * p.lift;
        const flip = cover.position.x > 0 ? -1 : 1;
        const depth = (j + 1) * size;
        const scale = Math.min(cover.scale.x, cover.scale.y * ra) * 0.94;
        mesh.scale.set(scale, scale / ra, 1);
        mesh.rotation.copy(cover.rotation);
        mesh.position.copy(cover.position);
        const lift = (1 + 0.15 * pop) * Math.min(mesh.scale.x, mesh.scale.y);
        mesh.position.y += lift * depth * 0.037;
        mesh.position.x += lift * depth * flip * (0.041 + pop * 0.042);
        mesh.position.z -= depth * 0.003;
        mesh.rotateZ(-flip * depth * (0.03 + pop * 0.068));
        mesh.renderOrder = cover.renderOrder - 0.13 * (j + 1);
        mesh.visible = true;
        c.uniforms.art.value = tex;
        c.uniforms.alpha.value = maps[id].uniforms.alpha.value * size;
        c.uniforms.strength.value = 0.65 + 0.22 * pop;
        c.uniforms.border.value = 0.48;
        continue;
      }
      if (!p.cinema || Math.abs(item - id) > 0.7) continue;
      const key = source(k);
      const tex = textures.get(key) ?? load(key, 2);
      const visible =
        ease((f - 0.58) / 0.42) * (1 - ease(Math.abs(item - id) * 2.1));
      if (visible < 0.001 || !tex.image) continue;
      mesh.visible = true;
      c.uniforms.art.value = tex;
      const row = Math.floor(j / 2) - (n - 1) / 2;
      const z = -0.16 - 0.18 * seed - (1 - visible) * 0.32;
      const correction = 1 - z / D;
      const right = mobile ? 0 : side;
      const v = mobile
        ? 0.145 * Math.min(1, a / 0.62)
        : Math.min(0.22, 0.57 / n);
      const y = mobile
        ? 0.048 - side * 0.238
        : 0.048 + row * v + 0.012 * Math.sin(time * 1.4 + seed * 10);
      const w = mobile
        ? Math.min((a * 0.8) / n, v * ra * 0.72)
        : Math.min(0.19 * ra, v * 0.864 * ra, a * 0.144);
      const gap =
        Math.min(0.31 * a, 0.268 * ratio(list[id].art[0])) + w * 0.6 + 0.036;
      const x = mobile ? (row * a * 0.78) / n : right * gap;
      mesh.position.set(x * correction * visible, y * correction * visible, z);
      mesh.rotation.set(
        0.085 * Math.sin(time + seed * 6),
        -0.32 * right + 0.054 * Math.cos(time),
        0.17 * (seed - 0.5),
      );
      mesh.scale.set(w * correction, (w / ra) * correction, 1);
      mesh.renderOrder = 2;
      c.uniforms.alpha.value = visible * 0.9;
      c.uniforms.strength.value = 0.74 + 0.11 * Math.sin(time + j);
      c.uniforms.border.value = 0.34;
    }
    root.updateMatrixWorld();
  }
  // Reposition the very same meshes for source filtering and the smaller two-page index.
  // No image data is reloaded and hit regions share the exact same row/column count.
  let currentLayout = "";
  function arrange(ids: number[], cols: number, rows: number) {
    if (cols < 1 || rows < 1) return;
    const key = cols + ":" + rows + ":" + ids.join(",");
    if (key === currentLayout) return;
    currentLayout = key;
    const dx = (sheet.width * a) / cols,
      dy = sheet.height / rows;
    const labelRoom = Math.min(
      0.28,
      (mobile ? 16 : 18) / (dy * viewportHeight),
    );
    for (const node of maps) {
      const slot = ids.indexOf(node.i);
      node.included = slot !== -1;
      if (slot === -1) continue;
      node.flat[0] = dx * ((slot % cols) - (cols - 1) * 0.5);
      node.flat[1] =
        0.5 -
        sheet.middle -
        dy * (Math.floor(slot / cols) - (rows - 1) * 0.5) +
        dy * labelRoom * 0.36;
      node.gridW = Math.min(
        dx * 0.86,
        dy * (0.805 - labelRoom) * ratio(node.k),
      );
      if (press && !mobile && viewportHeight >= 640) {
        // Baseline information occupies the left column of each print cell.
        node.flat[0] += dx * 0.135;
        node.flat[1] -= dy * labelRoom * 0.36;
        node.gridW = Math.min(dx * 0.55, dy * 0.74 * ratio(node.k));
      }
    }
  }
  function dispose() {
    disposed = true;
    launch.dispose();
    ground.material.uniforms.image.value?.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    [...maps, ...companions].forEach((p) => {
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    });
    textures.forEach((t) => t.dispose());
    for (const layer of [strip, rings]) {
      layer?.material.dispose();
      layer?.geometry.dispose();
    }
    mist.geometry.dispose();
    mist.material.dispose();

    filaments.geometry.dispose();
    filaments.material.dispose();
    lines.material.dispose();
    lines.geometry.dispose();
    points.material.dispose();
    points.geometry.dispose();
  }
  return {
    root,
    arrange,
    update,
    pick,
    pickNote,
    dispose,
    dust,
    labels: maps.map((m) => m.label),
    sheet,
  };
}
