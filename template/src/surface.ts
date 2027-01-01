import { press, blueprint, jade } from "./edition";
import * as T from "three";

// Print screens and phosphors are exhibition materials. On selection they
// dissolve completely so even the tiniest original retains its own colour.
export const emulsion = press
  ? `
 vec3 ink=vec3(.073,.066,.06);
 float pitch=2.75;
 vec2 p=mat2(.707,-.707,.707,.707)*gl_FragCoord.xy/pitch;
 float dotSize=length(fract(p)-.5);
 float tone=mix(mono, smoothstep(.45,.57,dotSize+mono*.30), .16);
 c=mix(mix(ink,vec3(.975,.946,.872),tone),c,highlight);
 c=mix(c,ink,border*smoothstep(.474,.494,edge));
`
  : jade
    ? `
 float inner=smoothstep(.447,.475,edge);
 vec3 frame=mix(vec3(.057,.084,.063),vec3(.99,.67,.36),.29*smoothstep(.486,.495,edge));
 c=mix(c*vec3(1.01,1.,.93)*(.55+.46*strength)+vec3(.005,.03,.014),c,highlight);
 c=mix(c,frame,inner*min(1.,border*2.35)*(1.-highlight));
`
    : blueprint
      ? `
 float phosphor=.963+.037*cos(gl_FragCoord.y*3.14159);
 c=mix((vec3(.035,.062,.123)+.75*c+.15*mono*vec3(.23,.65,.86))*phosphor,c,highlight);
 c=mix(c,vec3(.56,.75,.86),smoothstep(.469,.49,edge)*border*1.68);
`
      : `
 c=mix(c,vec3(mono*.85,mono,mono*1.32),.28*(1.-highlight));
 c=c*strength+vec3(.015,.024,.045)*(1.-highlight);
 c=mix(c,vec3(.86,.93,1.),border*smoothstep(.486,.498,edge));
`;

export function surface(aspect: number, ready: () => void) {
  const uniforms = {
    scene: { value: 0 },
    ratio: { value: aspect },
    image: { value: null as T.Texture | null },
  };
  if (jade) {
    // A standalone matte, never entered into the registry of flomo images.
    const plate = document.documentElement.dataset.matte;
    uniforms.image.value = new T.TextureLoader().load(
      plate || "./src/street.png",
      ready,
      undefined,
      ready,
    );
  }
  const layer = press
    ? `
   vec3 base=vec3(245.,242.,233.)+(n-.5)*5.5;
   gl_FragColor=vec4(base/255.,1.);
 `
    : jade
      ? `
   vec2 uv=v*vec2(min(.99,ratio/2.345),min(1.,2.345/ratio))*.5+.5;
   uv.x+=.22*(1.-smoothstep(.56,1.4,ratio));
   vec3 street=texture2D(image,uv).rgb;
   float theatrical=1.-smoothstep(.47,.99,abs(v.y-.024));
   vec3 exposed=street*(.53+.28*theatrical)*scene+vec3(.004,.022,.019);
   gl_FragColor=vec4(exposed+(n-.5)*.015,1.);
 `
      : blueprint
        ? `
   float cone=1.-smoothstep(.04,1.28,length(v*vec2(1.,.86)+vec2(-.09,.13)));
   vec3 base=mix(vec3(.033,.072,.171),vec3(.07,.211,.428),cone*(.63+scene*.37));
   gl_FragColor=vec4(base+.013*n,1.);
 `
        : `
   vec3 base=mix(vec3(5.,7.,13.),vec3(1.,1.4,3.8),smoothstep(.08,1.35,r));
   gl_FragColor=vec4((base+n*.89)/255.,1.);
 `;
  const ground = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms,
      vertexShader:
        "varying vec2 v;void main(){v=position.xy;gl_Position=vec4(v,1.,1.);}",
      fragmentShader: `
    varying vec2 v;
    uniform float ratio,scene;
    uniform sampler2D image;
    void main(){
      float n=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
      float r=length(v*vec2(1.25,1.));
      ${layer}
    }`,
    }),
  );
  ground.frustumCulled = false;
  return ground;
}
