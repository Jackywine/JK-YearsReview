// Four folded pages. The same outline drives the reveal and the masthead.
export const markPath = "M291 313 L481 288 V483 L291 465 Z M338 352 V419 L441 431 V337 Z";
const transforms = [
  "",
  "translate(1023.715 0) scale(-1 1)",
  "translate(0 1021.308) scale(1 -1)",
  "translate(1023.715 1021.308) scale(-1 -1)",
];
export const Mark = () => (
  <svg
    className="signature"
    aria-hidden="true"
    fill="currentColor"
    viewBox="270 269 484 484"
    width="35"
    height="35"
  >
    {transforms.map((t) => (
      <path key={t} d={markPath} transform={t} />
    ))}
  </svg>
);

export function icon() {
  const paths = transforms
    .map((t) => '<path d="' + markPath + '" transform="' + t + '" fill="white"/>')
    .join("");
  return (
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="194 193 636 636"><rect width="1024" height="1024" fill="black"/>' +
        paths +
        "</svg>",
    )
  );
}
// A small cache of sample positions, shared across resizes. No bitmap in the 3D scene.
let samples: Float32Array | undefined;
export function markPositions() {
  if (samples) return samples;
  const ctx = document.createElement("canvas").getContext("2d")!,
    shape = new Path2D(markPath);
  const values: number[] = [];
  for (let x = 289; x < 487; x += 1.33)
    for (let y = 287; y < 486; y += 1.33) {
      if (ctx.isPointInPath(shape, x, y)) values.push((x - 511.8575) / 446, (510.654 - y) / 446);
    }
  samples = new Float32Array(values);
  return samples;
}
