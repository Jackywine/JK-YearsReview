import { press, jade, blueprint } from "./edition";
import * as T from "three";
import { D, TAU, clamp, ease, ellipse, fov, mix } from "./path";
import { markPath } from "./Mark";
import { notes } from "./notes";

// Each 600ms beat sweeps across the sky once. 32 separate launch paths,
// one for each part of the annual orbit, shared by the prints and notes.
const muzzle = new T.Vector3(0, -1.28, 1.02);
const keyFrames = [
  // time, eye x y z, gaze x y z, bank in radians, horizontal-field-independent vertical FOV
  [0, -0.085, -1.106, 2.14, 0, -0.965, 1.02, 0, 56],
  [0.64, -0.036, -1.13, 2.03, 0, -0.968, 1.02, -0.018, 56],
  [1.27, 0.093, -1.127, 1.95, 0, -0.975, 1.02, 0.021, 59],
  [1.8, 0.133, -1.134, 1.83, 0, -0.987, 1.02, 0.047, 63],
  [2.02, 0.103, -1.117, 1.68, 0.0, -0.916, 0.996, 0.0, 66],
  [2.32, -0.08, -0.985, 1.218, 0.012, -0.345, 0.62, -0.256, 75],
  [2.57, -0.328, -0.66, 0.824, 0.082, -0.103, 0.214, -0.525, 71],
  [2.84, -0.48, -0.182, 0.73, 0.08, 0.013, 0.045, -0.365, 60],
  [3.1, -0.286, 0.047, 1.102, 0.028, 0.025, 0.01, -0.115, 46],
  [3.45, -0.016, 0.009, 1.555, 0, 0.001, 0, -0.003, 35.56],
  [3.65, 0, 0, D, 0, 0, 0, 0, fov],
];
export const endLift = keyFrames.at(-1)![0];
const target = new T.Vector3();
function sample(t: number, k: number, channel: number) {
  const a = keyFrames[Math.max(0, k - 1)],
    b = keyFrames[k],
    c = keyFrames[k + 1],
    d = keyFrames[Math.min(k + 2, keyFrames.length - 1)];
  const span = c[0] - b[0],
    u = clamp((t - b[0]) / span);
  const left = (span * (c[channel] - a[channel])) / (c[0] - a[0]),
    right = c === d ? 0 : (span * (d[channel] - b[channel])) / (d[0] - b[0]);
  return (
    mix(b[channel], c[channel], ease(u)) +
    u * (1 - u) * ((1 - u) * left - u * right)
  );
}
export function fly(camera: T.Camera, t: number, a: number) {
  const lens = camera as T.PerspectiveCamera;
  if (t >= endLift) {
    if (lens.fov === fov && lens.position.z === D && lens.quaternion.w === 1)
      return;
    camera.position.set(0, 0, D);
    camera.quaternion.identity();
    lens.fov = fov;
  } else {
    let k = 0;
    while (keyFrames[k + 1][0] < t) k++;
    const get = (n: number) => sample(t, k, n);
    const span = Math.min(1, a * 1.28);
    camera.position.set(get(1) * span, get(2), get(3));
    target.set(get(4) * span, get(5), get(6));
    camera.lookAt(target);
    camera.rotateZ(
      get(7) *
        (press ? -0.41 : blueprint ? 1.38 : jade ? 0.49 : 1) *
        (a < 0.9 ? 0.68 : 1),
    );
    lens.fov = get(8);
  }
  lens.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
const orders = [
  [3, 5, 0, 7, 2, 6, 1, 4],
  [0, 1, 2, 3, 4, 5, 6, 7],
  [7, 6, 5, 4, 3, 2, 1, 0],
  [4, 2, 6, 0, 7, 1, 5, 3],
];
const spreads = [
  [-0.99, -0.72, -0.51, -0.18, 0.05, 0.35, 0.71, 1.03],
  [-1.06, -0.77, -0.45, -0.25, 0.15, 0.47, 0.69, 0.98],
  [-0.96, -0.71, -0.38, -0.08, 0.24, 0.56, 0.8, 1.05],
  [-1.05, -0.8, -0.49, -0.22, 0.015, 0.25, 0.57, 0.93],
];
const palette = press
  ? ["#e23212", "#211e18", "#e23212", "#211e18"]
  : jade
    ? ["#ffaf49", "#47ffc6", "#ff562b", "#ffda81"]
    : blueprint
      ? ["#4296ff", "#adefff", "#575bfd", "#bdff5d"]
      : ["#3de3ff", "#ff9236", "#8b8aff", "#72e8fb"];
export function lanes(a: number) {
  const sequence = Array.from({ length: 32 }, (_, i) => i).sort(
    (i, j) =>
      Math.cos((0.5 - (i + 0.24) / 32) * TAU) -
      Math.cos((0.5 - (j + 0.24) / 32) * TAU),
  );
  const order = [0, 2, 3, 1];
  const sorted = sequence.map((id, index) => {
    const group = Math.floor(index / 4),
      wave = order[index % 4];
    const fan = spreads[wave][group];
    const shot = orders[wave][group];
    const start = wave * 0.6 + 0.038 * shot;
    const forward = 0.31 + (0.5 + 0.5 * Math.cos(2.61 * id + 0.7)) * 0.74;
    const side = fan * (0.53 + forward * 0.31) * Math.min(2.35, a);
    const up = 1.27 - 0.61 * Math.abs(fan) + 0.18 * Math.sin(1.45 * id);
    const shade = new T.Color(palette[wave]).convertLinearToSRGB();
    if (shot === 0 || shot === 5) shade.lerp(new T.Color(1, 0.86, 0.65), 0.42);
    const dest = ellipse((0.5 - (id + 0.24) / 32) * TAU, a, 1);
    const count = notes.filter((n) => Math.floor(n.u * 32) === id).length;
    return {
      id,
      fan,
      wave,
      shot,
      start,
      side,
      up,
      forward,
      shade,
      count,
      width:
        (shot === 0 ? 1.32 : 0.94 + 0.22 * Math.sin(id * 2.31)) *
        Math.min(1, Math.sqrt(a)),
      end: 2.53 + 0.186 * wave + 0.13 * Math.sin(id * 4.8) + 0.06 * shot,
      dest: new T.Vector3(dest[0], dest[1], dest[2]),
      bow: Math.sin(3.8 * id + 2) * 0.082,
    };
  });
  return sorted.sort((p, q) => p.id - q.id);
}
type Beam = ReturnType<typeof lanes>[number];
export function course(s: Beam, t: number, out: T.Vector3) {
  const age = Math.max(0, t - s.start);
  const span = 1.14 * (1 - Math.exp(-2.58 * age));
  const settle = ease((age - 0.42) / (s.end - s.start - 0.42));
  const dx = s.side * span + s.bow * span * span;
  const dy = s.up * span - 0.125 * span * span;
  const dz = -s.forward * span;
  out.set(muzzle.x + dx, muzzle.y + dy, muzzle.z + dz).lerp(s.dest, settle);
  const curve = settle * (1 - settle);
  out.y += curve * (0.48 + s.fan * 0.31);
  out.x += curve * (s.fan * 0.38 + 4 * s.bow);
  out.z -= curve * 0.72;
  return out;
}
const add = {
  transparent: true,
  blending: press ? T.NormalBlending : T.AdditiveBlending,
  depthTest: false,
  depthWrite: false,
};
const tailVertex = `
attribute vec3 direction;
attribute vec3 hue;
attribute vec2 velocity;
varying vec2 coord;
varying vec3 col;
varying float life;
void main(){
 vec4 mv=modelViewMatrix*vec4(position,1.);
 vec3 dir=mat3(modelViewMatrix)*direction;
 vec2 axis=normalize(dir.xy*(-mv.z)+dir.z*mv.xy+vec2(1.e-8));
 float width=velocity.x;
 mv.xy+=vec2(-axis.y,axis.x)*uv.x*width;
 gl_Position=projectionMatrix*mv;
 coord=uv; col=hue; life=velocity.y;
}`;
const tailFragment = `
varying vec2 coord;
varying vec3 col;
varying float life;
void main(){
 float u=coord.y;
 float d=abs(coord.x);
 float filament=exp(-d*d*1450.)+.5*exp(-d*d*160.);
 float aura=.265*exp(-d*d*13.)+.043*exp(-d*d*4.);
 float thread=abs(d-.21*u*(.76+.24*sin(31.*u)));
 float whisker=.75*exp(-thread*thread*4800.)*u;
 float fade=pow(max(0.,1.-u),.72)*life;
 ${press ? "gl_FragColor=vec4(col,(1.-smoothstep(.025,.042,d))*fade);" : blueprint ? "gl_FragColor=vec4(col*(.45+.55*step(.12,fract(u*12.))),fade*(.5*filament+1.-smoothstep(.035,.053,d)));" : "gl_FragColor=vec4(col*(filament+aura+whisker)+vec3(.46*filament),fade);"}
}`;
const coreVertex = `
attribute vec3 hue;
attribute vec2 size;
varying vec2 coord;
varying vec3 col;
varying float life;
void main(){
 vec4 mv=modelViewMatrix*vec4(position,1.);
 mv.xy+=uv*size.x;
 gl_Position=projectionMatrix*mv;
 coord=uv; col=hue; life=size.y;
}`;
const coreFragment = `
varying vec2 coord;
varying vec3 col;
varying float life;
void main(){
 vec2 q=coord;
 float r=length(q);
 float d=r/.116;
 float edge=smoothstep(.72,1.0,d)*(1.-smoothstep(.96,1.13,d));
 float nucleus=1.-smoothstep(.06,.78,d);
 float glass=edge*.96+.45*exp(-d*d*.88)+.21*exp(-d*1.9);
 float halo=.5*exp(-abs(r-.156)*175.)+.19*exp(-abs(r-.19)*155.);
 float star=exp(-abs(q.y)*130.-abs(q.x)*4.)*.72+exp(-abs(q.x)*124.-abs(q.y)*7.)*.36;
 float haze=.24*exp(-5.*r)+.28*exp(-r*r*24.);
 vec3 c=col*(glass+star+haze+halo)+vec3(nucleus+edge*.35);
 ${press ? "gl_FragColor=vec4(col,life*(edge+1.-smoothstep(.52,.69,d)));" : blueprint ? "gl_FragColor=vec4(col*(.5+glass+star),life*(1.-smoothstep(.12,.155,max(abs(q.x),abs(q.y)))));" : "gl_FragColor=vec4(c,life*(1.-smoothstep(.78,1.,r)));"}
}`;
const planeVertex =
  "varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";
const baseFragment = `
varying vec2 v;
uniform float time,opacity;
uniform vec3 light;
uniform sampler2D icon;
void main(){
 float p=length(v);
 float angle=atan(v.y,v.x);
 float cycle=fract(time/.6);
 float pulse=exp(-cycle*5.);
 float arc=angle*4.+time*2.;
 float radiance=.26*exp(-p*3.3)+pulse*.35*exp(-p*2.);
 float dial=smoothstep(.57,.59,p)*(1.-smoothstep(.74,.89,p))*step(.956,sin(48.*angle))*.23;
 float echo=exp(-abs(p-(.28+cycle*.66))*165.)*(1.-cycle)*.76;
 float flash=exp(-abs(p-.303)*47.)*(.32+pulse);
 float web=.07*step(.68,sin(angle*8.+1.57))*exp(-abs(p-.34)*9.);
 float perimeter=(.8+.2*sin(arc))*exp(-abs(p-.275)*150.);
 float ripple=exp(-abs(p-(.29+.63*(1.-exp(-cycle*1.9))))*250.)*(1.-cycle)*.53;
 float ring=.24*exp(-abs(p-.55)*200.)+.25*exp(-abs(p-.396)*190.);
 float ticks=step(.76,cos(96.*angle))*(1.-smoothstep(.006,.021,abs(p-.476)));
 float stroke=exp(-abs(p-.44)*230.)*step(.25,sin(arc));
 float logo=texture2D(icon,.5+v*2.82).a*(1.-smoothstep(.2,.245,p));
 vec3 c=light;
 ${press ? "gl_FragColor=vec4(mix(light,vec3(.089),logo),opacity*(logo+ticks+echo+stroke+perimeter));" : ""}
 ${press ? "" : `gl_FragColor=vec4(c*(radiance+dial+echo+flash+web+perimeter+ring+.48*ticks+.82*stroke+ripple)+vec3(1.16*logo),opacity*(1.-smoothstep(.82,1.,p)));`}
}`;
// Transparent radial strips taper in view space, but their centreline and
// tangent are evaluated on the same world-space path as each note.
function layer(
  count: number,
  strips: number,
  attrs: Record<string, number>,
  vertexShader: string,
  fragmentShader: string,
) {
  const geometry = new T.BufferGeometry();
  for (const [name, n] of Object.entries({
    position: 3,
    uv: 2,
    hue: 3,
    ...attrs,
  })) {
    geometry.setAttribute(
      name,
      new T.BufferAttribute(
        new Float32Array(count * (strips + 1) * 2 * n),
        n,
      ).setUsage(T.DynamicDrawUsage),
    );
  }
  const index = [];
  for (let i = 0; i < count; i++)
    for (let j = 0; j < strips; j++) {
      const v = (i * (strips + 1) + j) * 2;
      index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
    }
  geometry.setIndex(index);
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      ...add,
      vertexShader,
      fragmentShader,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}
const steps = 32;
export function makeLaunch(a: number) {
  const streams = lanes(a),
    group = new T.Group();
  const trails = layer(
    32,
    steps,
    { direction: 3, velocity: 2 },
    tailVertex,
    tailFragment,
  );
  const heads = layer(32, 1, { size: 2 }, coreVertex, coreFragment);
  const pad = document.createElement("canvas");
  pad.width = pad.height = 256;
  const ctx = pad.getContext("2d")!,
    path = new Path2D(markPath);
  ctx.fillStyle = "white";
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      ctx.setTransform(
        i * 0.557,
        0,
        0,
        j * 0.557,
        128 - 511.857 * i * 0.557,
        128 - 510.654 * j * 0.557,
      );
      ctx.fill(path);
    }
  const icon = new T.CanvasTexture(pad);
  const colors = palette.map((v) => new T.Color(v).convertLinearToSRGB());
  const light = colors[0].clone();
  const ring = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      ...add,
      uniforms: {
        icon: { value: icon },
        time: { value: 0 },
        opacity: { value: 1 },
        light: { value: light },
      },
      vertexShader: planeVertex,
      fragmentShader: baseFragment,
    }),
  );
  ring.scale.setScalar(0.464 * Math.min(1, a * 1.48));
  ring.position.copy(muzzle);
  ring.renderOrder = -3;
  heads.renderOrder = -1;
  trails.renderOrder = -2;
  group.add(trails, heads, ring);
  const scratch = new T.Vector3(),
    tangent = new T.Vector3();
  const vertices = trails.geometry.attributes,
    bulbs = heads.geometry.attributes;
  for (const s of streams) {
    const col = s.shade;
    for (let i = 0; i < 2 * (steps + 1); i++) {
      const idx = s.id * (steps + 1) * 2 + i;
      vertices.hue.setXYZ(idx, col.r, col.g, col.b);
      vertices.uv.setXY(idx, (i % 2) * 2 - 1, Math.floor(i / 2) / steps);
    }
    for (let j = 0; j < 4; j++) {
      const idx = s.id * 4 + j;
      bulbs.hue.setXYZ(idx, col.r, col.g, col.b);
      bulbs.uv.setXY(idx, (j % 2) * 2 - 1, j < 2 ? -1 : 1);
    }
  }
  function update(t: number, camera: T.Camera) {
    group.visible = t < 3.55;
    if (!group.visible) return;
    ring.quaternion.copy(camera.quaternion);
    const wave = Math.min(3, Math.floor(t / 0.6));
    light
      .copy(colors[Math.max(0, wave - 1)])
      .lerp(colors[wave], ease((t - 0.6 * wave) / 0.1));
    ring.material.uniforms.time.value = t;
    ring.material.uniforms.opacity.value = 1 - ease((t - 1.91) / 0.26);
    for (const s of streams) {
      const age = t - s.start;
      const life = ease(age / 0.062) * (1 - ease((t - s.end + 0.62) / 0.58));
      const head = course(s, t, scratch);
      const radius =
        s.width *
        (0.112 + 0.02 * Math.sin(s.id * 1.22)) *
        (1 + 0.32 * Math.exp(-Math.max(0, age) * 5));
      for (let i = 0; i < 4; i++) {
        const idx = 4 * s.id + i;
        bulbs.position.setXYZ(idx, head.x, head.y, head.z);
        bulbs.size.setXY(idx, life > 0 ? radius : 0, life);
      }
      const length = Math.max(
        0.001,
        Math.min(age, 0.52 + 0.34 * ease((age - 0.25) / 0.6)),
      );
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        const when = t - u * length;
        course(s, when, scratch);
        course(s, when + 0.004, tangent).sub(scratch);
        const width = 0.052 * s.width * (1 - 0.45 * u);
        const idx = (s.id * (steps + 1) + j) * 2;
        for (let i = idx; i <= idx + 1; i++) {
          vertices.position.setXYZ(i, scratch.x, scratch.y, scratch.z);
          vertices.direction.setXYZ(i, tangent.x, tangent.y, tangent.z);
          vertices.velocity.setXY(i, life > 0 ? width : 0, life);
        }
      }
    }
    for (const attr of [
      vertices.position,
      vertices.direction,
      vertices.velocity,
      bulbs.position,
      bulbs.size,
    ])
      attr.needsUpdate = true;
  }
  function dispose() {
    for (const o of [heads, trails, ring]) {
      o.material.dispose();
      o.geometry.dispose();
    }
    icon.dispose();
  }
  return { streams, group, update, dispose };
}
