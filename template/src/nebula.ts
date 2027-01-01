import { custom } from "./edition";
import { diskScales } from "./orbit";
import * as T from "three";

// Four independent, periodic fBm fields. Bake the small scales once, then sample
// mipmaps at four different wavelengths in each ray segment. No stars live here.
function turbulence() {
  const n = 512;
  const px = new Uint8Array(n * n * 4);
  const cells = new Float32Array(n * n);
  const field = new Float32Array(n * n);
  const curve = new Float32Array(16);
  let seed = 0x5c11bbab;
  for (let channel = 0; channel < 4; channel++) {
    field.fill(0);
    for (let step = 16, gain = 0.99; step >= 1; step /= 2, gain *= 0.69) {
      const side = n / step;
      for (let j = 0; j < side * side; j++) {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        cells[j] = (gain * seed) / 2147483648;
      }
      for (let j = 0; j < step; j++) {
        const t = j / step;
        curve[j] = t * t * (3 - 2 * t);
      }
      for (let j = 0; j < n; j++) {
        const y = Math.floor(j / step);
        const y0 = y * side;
        const y1 = ((y + 1) % side) * side;
        const ty = curve[j % step];
        let a = cells[y0] * (1 - ty) + cells[y1] * ty;
        for (let i = 0; i < side; i++) {
          const ix = (i + 1) % side;
          const b = cells[y0 + ix] * (1 - ty) + cells[y1 + ix] * ty;
          const k = j * n + i * step;
          for (let s = 0; s < step; s++) field[k + s] += a + curve[s] * (b - a);
          a = b;
        }
      }
    }
    for (let j = 0; j < field.length; j++)
      px[4 * j + channel] = Math.max(0, Math.min(255, 128 + field[j] * 66));
  }
  const map = new T.DataTexture(px, n, n, T.RGBAFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const vs = `
uniform mat3 disk;
uniform float alpha;
varying vec3 eye, exitPoint;
void main() {
  // The middle of the volume is the exact memo plane, including its shear.
  vec3 origin = vec3(0., .026, 0.);
  eye = inverse(disk) * ((inverse(modelViewMatrix) * vec4(0.,0.,0.,1.)).xyz - origin);
  exitPoint = position;
  gl_Position = alpha < .0001 ? vec4(2.,2.,2.,1.) :
    projectionMatrix * modelViewMatrix * vec4(disk * position + origin, 1.);
}`;

const fs = `
uniform sampler2D field;
uniform float alpha, phase;
varying vec3 eye, exitPoint;
vec4 cloud(vec2 address) {
  return texture2D(field, address) * 2. - 1.;
}
float bell(float d) { return exp(-d*d); }

// Emission and extinction are evaluated separately. Bright H-alpha clouds and
// filaments emerge in the gaps between the dark lanes on the near side.
vec4 sampleGas(vec3 p, vec2 flow) {
  vec2 xy = p.xy;
  float r = max(.00001, length(xy));
  float shell = 1. - smoothstep(.65,.99,dot(p,p));
  vec2 dir = xy / r;
  vec2 eddy = vec2(-dir.y,dir.x) * min(.22,r);
  vec2 column = xy + p.z * vec2(.11,.076);
  vec4 slow = cloud(.205*column + flow*.0019 + .37);
  vec4 wind = cloud(mat2(.46,.66,-.66,.46)*column + slow.rg*.016 - flow*.003);
  vec2 curl = column + .011*wind.zw + .014*slow.ba + eddy*flow.x*.021;
  vec4 lace = cloud(2.73*curl + wind.rg*.013);
  vec4 silk = cloud(mat2(6.9,-7.2,7.2,6.9)*curl + .064*wind.ba);
  float twist = 6.8*r + .43*slow.x + .20*wind.r + .091*lace.g
              + .028*flow.y * smoothstep(.08,.62,r);
  vec2 axis = vec2(cos(twist),sin(twist));
  // sin(2*(azimuth-6.8*r)) vanishes on all four arms. Its second
  // quadrature distinguishes the leading and trailing edges of a lane.
  float u = dot(dir,axis);
  float v = dot(dir,vec2(-axis.y,axis.x));
  float crossing = 2.*u*v;
  float lane = crossing * (u*u-v*v);
  float az = smoothstep(.045,.20,r);
  float arms = mix(.70,bell(crossing*(2.03-.93*slow.y)),az);
  float strand = bell((crossing + .09*wind.a + .13*lace.y)*5.);
  float rim = 1.-smoothstep(.57,.87,r + .077*slow.z + .025*wind.b);
  float envelop = shell * rim;
  float veins = .78*wind.g + .51*lace.b + .4*silk.a;
  float billow = .72*slow.g + .53*wind.a + .29*lace.r + .28*silk.b;
  float dust = smoothstep(.015,.59,veins+.14);
  float lee = bell((lane-.306+.083*veins)*6.3) * smoothstep(.34,1.,abs(u*u-v*v));
  float soot = (.22+.76*dust)*lee*az + .27*dust;
  float veil = (.12 + .88*arms) * (.82 + .76*billow);
  float islands = smoothstep(-.39,.54,slow.b + wind.b*.61 + lace.r*.3);
  float granular = max(.16,1.+.72*lace.a+1.16*silk.r);
  float roll = .53 + .43*islands + .18*cos(10.*xy.x-5.*xy.y);
  float halo = exp(-3.6*r*r) * max(.2,1.+.46*slow.a+.34*veins);

  // Neutral blue reflection nebula with colder, branching ionisation fronts.
  vec3 rgb = vec3(.075,.086,.133)*halo *(.5 + .5*granular);
  rgb += vec3(.46,.53,.695)*max(.0,veil)*roll*granular;
  float ridge = bell(6.*(lace.b+.39*wind.r+.25*silk.g));
  rgb += vec3(.24,.58,.91)*(.039+.19*islands)*ridge*arms*granular;
  rgb += vec3(.55,.58,.71)*strand*(.021+.125*islands)*granular;
  // Bright star-forming complexes, not discrete point emitters.
  float sites = .50*slow.r + .70*wind.z + .52*lace.g + .23*silk.a;
  float hydrogen = smoothstep(.39,.76,sites)*(.10+.9*arms)*az;
  rgb += vec3(.92,.158,.473)*hydrogen*(.34+.54*ridge+.44*strand)*granular;
  rgb += vec3(.24,.047,.129)*smoothstep(.085,.67,sites)*arms*az;

  // Old, warm central population seen behind the dust, with a denser bulge.
  float core = r * (1.+.15*slow.b+.126*wind.z);
  float heart = bell(core*18.);
  rgb *= .58+.42*az;
  rgb += (vec3(.51,.26,.165)*exp(-8.2*core) + vec3(.52,.35,.24)*heart)
    * max(.35,1.+.41*billow+.41*silk.r);
  rgb *= exp(-1.92*soot) * envelop;
  return vec4(rgb, envelop*(.16+1.72*soot));
}

void main(){
  vec3 rd = normalize(exitPoint-eye);
  // Importance sample a thin, oblique ellipsoid. Its line integral has a
  // Gaussian profile; recentering around its maximum keeps the dust sharp
  // even when the user turns the galaxy almost edge-on.
  vec3 shape = vec3(1.96,1.96,7.4);
  vec3 d = shape*rd;
  float variance = 1./dot(d,d);
  vec3 peak = eye - rd * (dot(eye*shape,d)*variance);
  float r2 = dot(peak.xy,peak.xy);
  if (r2>.96 || abs(peak.z)>.55) discard;
  float aperture = (1.-smoothstep(.78,.96,r2)) * (1.-smoothstep(.19,.55,abs(peak.z)));
  float sigma = sqrt(variance);
  vec2 flow = vec2(sin(.127*phase),cos(.103*phase));
  vec3 light = vec3(0.);
  float trans = 1.;
  float thickness = min(1.64, .74 + sigma*2.);
  float stepSize = HALF_STEPS==1 ? 1.27 : 1.06;
  for(int i=-HALF_STEPS;i<=HALF_STEPS;i++){
    float z = float(i)*stepSize;
    vec3 p = peak + rd * (z*sigma);
    vec4 sampleValue = sampleGas(p, flow);
    float mass = (HALF_STEPS==1 ? (i==0 ? .658 : .171) : (.215*stepSize*exp(-.5*z*z) + (i==0 ? .47 : 0.)))*thickness;
    light += trans*mass*sampleValue.rgb;
    trans *= exp(-mass*sampleValue.a);
  }
  // Gentle optical shoulder leaves headroom for the lights of the real notes.
  float over = max(light.r,max(light.g,light.b));
  light *= 1.33/(1.+.51*over);
  // The page is composited underneath a transparent WebGL canvas. Both RGB
  // and alpha must vanish with the gas, including inside the enclosing mesh.
  light *= alpha * aperture;
  gl_FragColor = vec4(light,clamp(max(light.r,max(light.g,light.b)),0.,1.));
}`;

export function nebula(a: number) {
  const scales = diskScales(a);
  const sc = scales.width;
  const sh = scales.height;
  const x = new T.Vector3(sc, 0.128 * sh, 0);
  const y = new T.Vector3(0, 0.378 * sh, -0.45 * sc);
  const z = new T.Vector3().crossVectors(x, y).setLength(0.162 * sh);
  const disk = new T.Matrix3().set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z);
  // Custom editions have their own surfaces; avoid an unnecessary noise bake.
  const field = custom ? null : turbulence();
  const material = new T.ShaderMaterial({
    defines: { HALF_STEPS: a < 0.94 ? 1 : 2 },
    uniforms: {
      alpha: { value: 0 },
      phase: { value: 0 },
      field: { value: field },
      disk: { value: disk },
    },
    vertexShader: vs,
    fragmentShader: fs,
    depthTest: false,
    depthWrite: false,
    side: T.BackSide,
    transparent: true,
    premultipliedAlpha: true,
    blending: T.AdditiveBlending,
  });
  material.addEventListener("dispose", () => field?.dispose());
  const mist = new T.Mesh(new T.SphereGeometry(1, 48, 32), material);
  mist.frustumCulled = false;
  mist.renderOrder = -7;
  return mist;
}
