import * as T from "three";
import { counts, peak } from "./calendar";
import { dates } from "./notes";
import { press, blueprint, jade } from "./edition";
import { arc, trackPoint, quarterAt } from "./orbit";
import { mix } from "./path";
import { constellation } from "./geometry";

// One addressable panel for each day. Its seams are midnight,
// subdivisions are actual days and the sidewall follows the record count.
// There are no inferred connections between any two notes.
export function dateSurface(a: number, map: boolean) {
  const vertices: number[] = [],
    details: number[] = [],
    coordinates: number[] = [];
  for (let i = 0; i < counts.length; i++) {
    const start = arc(i / counts.length),
      last = i === counts.length - 1 || dates[i + 1].endsWith(".01");
    const end = arc((i + 1) / counts.length) - 0.000000001;
    const first = dates[i].endsWith(".01"),
      strength = Math.sqrt(counts[i] / peak);
    const month = Number(dates[i].slice(0, 2)) - 1;
    const steps = map
      ? Math.max(3, Math.ceil((end - start) * 1900))
      : Math.ceil((end - start) * 640);
    const put = (u: number, v: number, z: number, side: number) => {
      const t = mix(start, end, u);
      let position: number[];
      if (map) {
        const { quarter, radius } = quarterAt(t);
        position = constellation(
          a,
          quarter,
          (radius - 0.038) / 0.699,
          (v - 0.5) * 0.58,
          0,
        );
      } else {
        position = trackPoint(a, t, (v - 0.5) * (blueprint ? 2.22 : 1.985), 0);
      }
      position[1] -= z;
      vertices.push(...position);
      details.push(month, strength, Number(first), Number(last));
      coordinates.push(u, v, side);
    };
    for (let k = 0; k < steps; k++) {
      const x = k / steps,
        y = (k + 1) / steps;
      put(x, 0, 0, 0);
      put(x, 1, 0, 0);
      put(y, 1, 0, 0);
      put(y, 1, 0, 0);
      put(y, 0, 0, 0);
      put(x, 0, 0, 0);
      if (blueprint) {
        const h = 0.005 + strength * 0.025;
        put(x, 1, h, 1);
        put(x, 1, 0, 1);
        put(y, 1, 0, 1);
        put(y, 1, 0, 1);
        put(y, 1, h, 1);
        put(x, 1, h, 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  for (const [name, array, n] of [
    ["position", vertices, 3],
    ["detail", details, 4],
    ["localUV", coordinates, 3],
  ] as const)
    geometry.setAttribute(name, new T.Float32BufferAttribute(array, n));
  const uniforms = { alpha: { value: 0 }, month: { value: -1 } };
  const material = new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: false,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec3 localUV;
      attribute vec4 detail;
      varying vec3 coord;
      varying vec4 mark;
      void main(){
        coord=localUV;
        mark=detail;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 coord;
      varying vec4 mark;
      uniform float alpha,month;
      void main(){
        float x=coord.x, y=coord.y;
        float power=mark.y;
        float full=month<0.||abs(month-mark.x)<.5?1.:.16;
        float edge=1.-smoothstep(.0,.018,min(y,1.-y));
        float shift=mark.z*(1.-smoothstep(.0,.76,x));
        float divider=mark.w*step(.42,x);
        float day=step(.12,x)*step(x,.85);
        vec3 ink;
        float density;
        ${
          press
            ? `
        float ticks=step(.61,y)*step(y,.635+power*.29)*day;
        float line=step(.04,x)*step(x,.15);
        ink=mix(vec3(.07,.052,.037),vec3(.87,.137,.028),clamp(shift+ticks,0.,1.));
        density=(.036+.094*power+.065*line+.47*edge+.36*shift+.45*ticks)*(1.-divider);
        `
            : jade
              ? `
        float slot=smoothstep(.17,.24,x)*(1.-smoothstep(.77,.85,x));
        float perf=slot*(1.-smoothstep(.011,.022,abs(min(y,1.-y)-.033)));
        float rail=1.-smoothstep(.0,.004,abs(min(y,1.-y)-.064));
        ink=mix(vec3(.012,.041,.035),vec3(.94,.58,.22),clamp(shift*.25+edge*.41+rail*.4+perf*(.63+power*.58),0.,1.));
        density=.56+.29*edge+.42*perf;
        `
              : `
        float seam=1.-smoothstep(.0,.18,x);
        float rim=edge+shift*.75;
        float detailLight=step(.93,y)*day;
        ink=mix(vec3(.036,.094,.242),vec3(.236,.512,.724),.26+.33*y+.37*power);
        density=.54+.32*y+.19*power;
        if(coord.z>.1){ink=vec3(.025,.081,.222)+vec3(.088,.216,.364)*power*day;density=.84;}
        ink+=vec3(.356,.615,.762)*(.16*seam+rim+.39*detailLight);
        density=clamp(density+rim,0.,1.)*(1.-divider);
        `
        }
        gl_FragColor=vec4(ink,min(1.,density)*alpha*full);
      }
    `,
  });
  const sheet = new T.Mesh(geometry, material);
  sheet.renderOrder = -7;
  return sheet;
}
