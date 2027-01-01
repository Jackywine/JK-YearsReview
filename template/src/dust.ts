import * as T from "three";
import { course, lanes } from "./launch";
import { press, blueprint, jade, custom } from "./edition";
import { arc, diskPoint, trackPoint } from "./orbit";
import { hues } from "./calendar";
import { notes, noteTotal } from "./notes";
import { markPositions } from "./Mark";
import { TAU, ellipse, mix, clamp, ease, Pose, type Flight } from "./path";
export function random(seed: number) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}
const color = (c: string) => new T.Color(c).convertLinearToSRGB();
const byMonth = hues.map((c) => color("rgb(" + c + ")"));
// A single point sprite per memo. Its size and exposure depend on the
// density of the corresponding part of the year, even on very sparse days.
const vshader = `
attribute vec3 tint;
attribute vec4 param;
attribute vec4 shot;
attribute float dayOffset, exposure;
uniform float selectedDay,scan;
uniform float phase,galaxy,grid,dpi,zoom,focus,month,seal,launch,ar;
varying vec4 paint;
varying vec3 lens;
void main(){
 gl_Position=vec4(position,1.);
 float reading=1.-step(.25,abs(dayOffset-selectedDay));
 float r=param.x;
 float e=launch-param.y;
 float settled=smoothstep(shot.x-.56,shot.x+.14,launch);
 float dim=mix(shot.y,1.,smoothstep(.02,.74,e));
 float flight=1.-settled;
 float born=smoothstep(.003,.065,e);
 float peak=born*(1.-smoothstep(.03,1.45,e));
 float flicker=.94+.06*sin(phase*(1.+r)+139.5*r);
 float compact=smoothstep(.44,1.6,ar);
 float light=flicker*born*mix(1.,dim,flight);
 light*=mix(mix(.88,1.,compact),.43,focus)*mix(1.,.045,grid);
 if(month>=0.)light*=abs(month-param.w)<.5?1.24:.10;
 light*=mix(1.,exposure,(.64+.36*galaxy)*(1.-seal));
 light=mix(light, mix(.115,1.12,reading),scan);
 float crowded=1.-smoothstep(.25,1.,exposure);
 float intensity=mix(.64,1.,compact)*mix(1.,.63,crowded);
 float core=(1.65+pow(r,3.)*2.8+peak*.25)*min(1.6,exposure+.35)*mix(intensity,.86,galaxy);
 core=mix(core,6.8,reading*scan);
 core=mix(core,1.38+1.2*r,seal);
 float bloom=mix(.84*intensity,.68,galaxy)+peak*.11;
 float z=clamp(zoom,.68,1.8);
 float size=(43.+26.*param.z)*dpi*z*mix(intensity,1.,galaxy);
 gl_PointSize=max(12.,size);
 lens=vec3(core*dpi*sqrt(z)/size,bloom,seal);
 vec3 solar=mix(vec3(1.,.68,.35),vec3(.36,.62,1.),smoothstep(.04,.69,length(position.xy*vec2(ar,1.))));
 vec3 c=mix(mix(tint,solar,galaxy*(month>=0.?.05:.63)),vec3(.96,.98,1.),seal);
 c=mix(c,tint,scan*reading);
 c=mix(c,vec3(shot.z,shot.w,shot.z>.96?.30:1.),flight*.89);
 ${
   custom
     ? `c=mix(tint,vec3(${press ? ".98,.19,.035" : blueprint ? ".79,1.,.12" : "1.,.85,.48"}),reading*scan);
  light=born*mix(.96,light,.31)*mix(1.,.025,grid)*mix(1.,.22,focus);
  if(month>=0.) light*=abs(month-param.w)<.5?1.28:.128;
  light=mix(light, mix(.075,1.15,reading),scan);`
     : ""
 }
 paint=vec4(c,light*(1.-.94*smoothstep(.91,1.,seal)));
}`;
const fshader = `
varying vec4 paint;
varying vec3 lens;
void main(){
 vec2 p=gl_PointCoord*2.-1.;
 float d=length(p);
 if(d>1.)discard;
 float f=d/lens.x;
 float center=exp(-f*f*1.03);
 float halo=exp(-f*1.12)*.46+.073*exp(-f*.31);
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
 float haze=.017*exp(-d*d*5.)*(.25+grain*1.48);
 float star=max(0.,lens.x-.053)*2.6*exp(-min(abs(p.x),abs(p.y))*270.-f*.36);
 float a=1.72*center+halo+lens.y*(haze+star)*(1.-.86*lens.z);
 gl_FragColor=vec4(paint.rgb+center*.077,paint.a*a*(1.-smoothstep(.7,1.,d)));
}`;
const inkPixel = `
varying vec4 paint;
varying vec3 lens;
void main(){
 vec2 p=gl_PointCoord*2.-1.;
 float d=length(p)/max(.035,lens.x);
 gl_FragColor=vec4(paint.rgb,paint.a*(1.-smoothstep(.78,1.16,d)));
}`;
const voxel = `
varying vec4 paint;
varying vec3 lens;
void main(){
 vec2 p=abs(gl_PointCoord*2.-1.);
 float f=max(p.x,p.y)/max(.031,lens.x);
 gl_FragColor=vec4(paint.rgb,paint.a*(1.-smoothstep(.63,1.,f)+.3*exp(-f*.8)));
}`;
const lantern = `
varying vec4 paint;
varying vec3 lens;
void main(){
 vec2 p=gl_PointCoord*2.-1.;
 float r=length(p)/lens.x;
 float lensFlare=exp(-abs(p.y)*212.-abs(p.x)*7.);
 float rain=exp(-abs(p.x)*190.-abs(p.y)*23.);
 gl_FragColor=vec4(paint.rgb,paint.a*(1.23*exp(-r*r)+.17*exp(-r*.61)+.055*lensFlare+.096*rain));
}`;
const transform =
  "attribute vec3 tint;varying vec3 rgb;void main(){rgb=tint;gl_Position=vec4(position,1.);}";
const glow =
  "varying vec3 rgb;void main(){gl_FragColor=vec4(rgb,step(.001,dot(rgb,vec3(1.))));}";
const dynamic = (n: number) =>
  new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
const settings = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: press ? T.NormalBlending : T.AdditiveBlending,
};
export function makeDust(a: number, streams: ReturnType<typeof lanes>) {
  const rng = random(9767);
  const norm = () => rng() + rng() + rng() + rng() - 2;
  const shape = markPositions();
  const shot: number[] = [];
  const colors: number[] = [],
    params: number[] = [];
  const coordinates = notes.map((n) => arc(n.u));
  const laneFor = (u: number) =>
    Math.min(streams.length - 1, Math.floor(u * streams.length));
  const population = Array(streams.length).fill(0);
  for (const u of coordinates) population[laneFor(u)]++;
  const fields = notes.map(({ date, count, index: ordinal }, i) => {
    const t = TAU * (0.5 - coordinates[i]);
    const amp = 0.035 + 0.176 * Math.pow(rng(), 2);
    const scatter = norm() * amp,
      band = Math.floor(rng() * 16) * 0.32 + Math.sin(2 * t) * 1.2;
    const rad = 1 + 0.069 * Math.cos(band * 2.4 + 2 * t) + scatter * 1.28;
    const h =
      0.014 * Math.sin(4 * t + 1) +
      0.034 * Math.sin(3 * t + band * 1.35) +
      0.46 * scatter +
      0.16 * norm() * amp;
    const z = 0.09 * Math.sin(band + 3 * t) + 0.83 * norm() * amp;
    const origin = custom
      ? trackPoint(
          a,
          coordinates[i],
          clamp((rad - 1 + h * 0.53) * 4.35, -1, 1),
          z,
        )
      : ellipse(t, a, clamp(rad + h * 0.53, 0.75, 1.255), 0, z);
    const centre = custom
      ? trackPoint(a, coordinates[i], 0, z)
      : ellipse(t, a, 0, 0, z);
    const far = diskPoint(a, coordinates[i], 0.215 * norm(), 0.043 * norm());
    const flat = [(rng() - 0.5) * a * 1.5, (rng() - 0.5) * 1.5, -0.12 - rng()];
    const cc = byMonth[Number(date.slice(0, 2)) - 1]
      .clone()
      .multiplyScalar(custom ? 1 : 0.88 + 0.15 * rng());
    colors.push(cc.r, cc.g, cc.b);
    const index = 2 * Math.floor((rng() * shape.length) / 2);
    const fx = (i % 2 === 0 ? -1 : 1) * shape[index],
      fy = (i % 4 < 2 ? -1 : 1) * shape[index + 1];
    const r = rng(),
      phase = rng() * TAU,
      lane = laneFor(coordinates[i]),
      beam = streams[lane];
    const lag = 0.026 + 0.41 * r * r + 0.03 * Math.cos(phase) * r;
    const emitted = beam.start + lag;
    shot.push(
      beam.end,
      Math.min(0.71, 7 / population[lane]),
      beam.shade.r,
      beam.shade.g,
    );
    params.push(r, emitted, rng(), Number(date.slice(0, 2)) - 1);
    return {
      origin,
      centre,
      clock: (TAU * ordinal) / count,
      read: 0,
      far,
      flat,
      phase,
      fx,
      fy,
      r,
      lag,
      emitted,
      beam,
      t,
      cc,
      dx: Math.cos(phase),
      dy: Math.sin(phase),
    };
  });
  const geo = new T.BufferGeometry(),
    centres = dynamic(noteTotal);
  geo.setAttribute("position", centres);
  // Tame overlapping bloom where many notes were written on the same day.
  // Keep every point and the full intensity when inspecting the date.
  geo.setAttribute(
    "exposure",
    new T.Float32BufferAttribute(
      notes.map((n, i) => {
        const neighbours = population[laneFor(coordinates[i])];
        const density = Math.max(neighbours / 67, n.count / 27);
        return clamp(1.15 / Math.sqrt(0.65 + density), 0.23, 1.27);
      }),
      1,
    ),
  );
  geo.setAttribute(
    "dayOffset",
    new T.Float32BufferAttribute(
      notes.map((n) => n.day),
      1,
    ),
  );
  geo.setAttribute("tint", new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute("shot", new T.Float32BufferAttribute(shot, 4));
  geo.setAttribute("param", new T.Float32BufferAttribute(params, 4));
  const uniforms = {
    ar: { value: a },
    phase: { value: 0 },
    grid: { value: 0 },
    galaxy: { value: 0 },
    zoom: { value: 1 },
    dpi: { value: 1 },
    focus: { value: 0 },
    month: { value: -1 },
    selectedDay: { value: -1 },
    scan: { value: 0 },
    seal: { value: 0 },
    launch: { value: 6 },
  };
  const mat = new T.ShaderMaterial({
    ...settings,
    vertexShader: vshader,
    fragmentShader: press
      ? inkPixel
      : blueprint
        ? voxel
        : jade
          ? lantern
          : fshader,
    uniforms,
  });
  const points = new T.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = -3;
  const paths = new T.BufferGeometry(),
    segments = dynamic(noteTotal * 2),
    inks = dynamic(noteTotal * 2);
  paths.setAttribute("position", segments);
  paths.setAttribute("tint", inks);
  const filaments = new T.LineSegments(
    paths,
    new T.ShaderMaterial({
      ...settings,
      vertexShader: transform,
      fragmentShader: glow,
    }),
  );
  filaments.frustumCulled = false;
  filaments.renderOrder = -4;
  filaments.visible = false;
  paths.setDrawRange(0, 0);
  const matrix = new T.Matrix4(),
    world = new T.Vector3(),
    dart = new T.Vector3(),
    prev = new T.Vector3();
  const sealScale = Math.min(0.49, 0.71 * a);
  function update(p: Pose, camera: T.Camera, sky: T.Group, incoming?: Flight) {
    const { galaxy, grid, seal, launch, focus } = p,
      ts = p.lowMotion ? 0 : p.time;
    uniforms.seal.value = seal;
    uniforms.launch.value = launch;
    uniforms.month.value = p.month;
    uniforms.scan.value = p.scan;
    uniforms.selectedDay.value = p.day;
    sky.updateMatrix();
    matrix
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(sky.matrix);
    const spin = 0.05 * Math.sin(ts * 0.23),
      sn = Math.sin(spin),
      cs = Math.cos(spin);
    let vertices = 0;
    for (let i = 0; i < noteTotal; i++) {
      const {
        origin,
        far,
        flat,
        phase,
        fx,
        fy,
        r,
        lag,
        emitted,
        beam,
        t,
        cc,
        dx,
        dy,
      } = fields[i];
      // Subtle radial breathing leaves the angular date unchanged. Depth
      // remains available to the camera whenever the viewer rotates.
      const breathing =
        (custom ? 0.006 : 0.016) * Math.sin(ts * 0.64 + t * 5 + phase);
      const h = (origin[1] - fields[i].centre[1]) * breathing;
      world.set(
        mix(
          mix(origin[0] * (1 + breathing), far[0] * cs - far[1] * sn, galaxy),
          flat[0],
          grid,
        ),
        mix(
          mix(origin[1] + h, far[1] * cs + far[0] * sn, galaxy),
          flat[1],
          grid,
        ),
        mix(mix(origin[2], far[2], galaxy), flat[2], grid),
      );
      const age = launch - emitted;
      const settled = ease((launch - beam.end + 0.65 - 0.28 * r) / 0.82);
      let tail = 0;
      if (age >= 0 && settled < 1) {
        prev.copy(world);
        const travel = launch - lag;
        course(beam, travel, dart);
        const scatter = ease(age / 0.86) * (0.014 + r * 0.15);
        dart.x += dx * scatter * Math.min(1, a);
        dart.y += dy * scatter;
        dart.z += scatter * Math.cos(phase + 3 * r);
        world.lerp(dart, 1 - settled);
        // A segment links only two times on this memo's own launch path.
        const dt = Math.min(age, 0.026);
        const before = ease((launch - dt - beam.end + 0.65 - 0.28 * r) / 0.82);
        course(beam, travel - dt, dart);
        const spread = ease((age - dt) / 0.86) * (0.014 + r * 0.15);
        dart.x += dx * spread * Math.min(1, a);
        dart.y += dy * spread;
        dart.z += spread * Math.cos(phase + 3 * r);
        prev.lerp(dart, 1 - before);
        tail = (1 - settled) * clamp(age / 0.06);
        prev.applyMatrix4(matrix);
        if (prev.z > 1 || prev.z < 0) tail = 0;
      }
      world.applyMatrix4(matrix);
      if (age < 0 || world.z > 1 || world.z < 0) {
        centres.setXYZ(i, 3, 3, 2);
        continue;
      }
      let x = world.x,
        y = world.y;
      const delta = (x - p.mx) * a,
        d = y - p.my;
      const repel =
        (i === p.follow ? 0 : 1) *
        p.heat *
        Math.exp(-(delta * delta + d * d) * 24) *
        (1 - focus) *
        (1 - grid) *
        settled;
      x += ((delta * 0.63 - d * 0.34) * repel) / a;
      y += (d * 0.63 + delta * 0.34) * repel;
      const g = ease((seal - 0.12 * r) / 0.88);
      x =
        mix(x, (fx * sealScale) / a, g) +
        (0.1 * dx * Math.sin(Math.PI * g)) / a;
      y = mix(y, fy * sealScale, g) + 0.1 * dy * Math.sin(Math.PI * g);
      if (incoming) {
        const v = incoming.stars;
        const u = ease((incoming.progress - 0.17 * notes[i].u) / 0.83);
        const x0 = v[3 * i],
          y0 = v[3 * i + 1];
        if (Number.isFinite(x0)) {
          x = mix(x0, x, u) + 0.23 * u * (1 - u) * dy;
          y = mix(y0, y, u) + 0.69 * u * (1 - u) * dx;
        } else if (u < 0.02) {
          centres.setXYZ(i, 3, 3, 2);
          continue;
        } else {
          x *= 1 + (1 - u) * 1.42;
          y *= 1 + (1 - u) * 1.42;
        }
      }
      // The daily dial moves these exact points, in chronological order.
      // Never emit a second sprite for an item that is being inspected.
      const field = fields[i];
      const lit = notes[i].day === p.day;
      if (lit || field.read > 0) {
        field.read = mix(
          field.read,
          Number(lit),
          lit ? p.step : Math.min(1, p.step * 1.7),
        );
        if (field.read < 0.001) field.read = 0;
        const radius = Math.min(0.276, a * 0.35);
        const depth = 0.173 + 0.011 * Math.sin(field.clock * 2 + ts * 0.74);
        const theta = field.clock + 0.045 * Math.sin(ts * 0.82);
        const blend = ease(field.read);
        x = mix(x, (Math.sin(theta) * 2 * radius) / a, blend);
        y = mix(y, 0.07 + Math.cos(theta) * 2 * depth, blend);
      }
      centres.setXYZ(i, x, y, world.z);
      if (tail <= 0 || incoming) continue;
      const speed =
        (1 - grid) * (1 - seal) * (1 - 0.86 * focus) * (p.month < 0 ? 1 : 0.32);
      const strength = 0.436 * tail * clamp(age * 5) * speed;
      if (strength <= 0) continue;
      segments.setXYZ(vertices, x, y, world.z);
      segments.setXYZ(vertices + 1, prev.x, prev.y, prev.z);
      inks.setXYZ(vertices, cc.r * strength, cc.g * strength, cc.b * strength);
      inks.setXYZ(vertices + 1, 0, 0, 0);
      vertices += 2;
    }
    centres.needsUpdate = true;
    paths.setDrawRange(0, vertices);
    filaments.visible = vertices > 0;
    if (vertices > 0) {
      segments.needsUpdate = true;
      inks.needsUpdate = true;
    }
  }
  const nearest = (
    x: number,
    y: number,
    tolerance: number,
    exposed: (cx: number, cy: number) => boolean,
  ) => {
    let best = -1,
      dist = tolerance * tolerance;
    for (let i = 0; i < noteTotal; i++) {
      const d = ((centres.getX(i) - x) * a) ** 2 + (centres.getY(i) - y) ** 2;
      if (
        centres.getZ(i) < 1 &&
        d < dist &&
        exposed(centres.getX(i), centres.getY(i))
      ) {
        dist = d;
        best = i;
      }
    }
    return best;
  };
  return { uniforms, points, filaments, update, nearest, centres };
}
