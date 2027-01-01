// Tiny versions of the four spaces, plotted on one 30-unit grid.
import { memo } from "react";
const charts = Array.from({ length: 4 }, (_, kind) => {
  const pts = [];
  for (let i = 0; i < (kind === 2 ? 12 : kind === 3 ? 36 : 44); i++) {
    const t = (Math.PI * 2 * i) / 44;
    let x = 0,
      y = 0,
      r = 0.86;
    if (kind === 0) {
      x = 12.6 * Math.cos(t);
      y = 6.9 * Math.sin(t) - 0.38 * x;
      r = i % 11 === 4 ? 2.2 : 0.52 + 0.22 * Math.sin(t);
    } else if (kind === 1) {
      const a = Math.PI * (i % 2) + 0.31 * i;
      x = (1 + i * 0.29) * Math.sin(a);
      y = (1 + i * 0.29) * Math.cos(a);
      r = 0.59 + 0.87 * (1 - i / 44);
    } else if (kind === 2) {
      x = ((i % 4) - 1.5) * 6.65;
      y = (Math.floor(i / 4) - 1) * 6.7;
      pts.push(
        <rect key={i} x={x - 2.48} y={y - 2} width="4.96" height="4" opacity={i % 5 === 0 ? 0.52 : 1} />,
      );
      continue;
    } else {
      const row = Math.floor(i / 6);
      x = ((i % 6) - 2.5) * 4.42 + (row - 2.5) * 0.27;
      y = (row - 2.5) * 3.77 - 0.13 * x;
      r = i % 7 === 2 || i % 9 === 3 ? 1.65 : 0.84;
    }
    pts.push(<circle cx={x.toFixed(2)} cy={y.toFixed(2)} key={i} r={r.toFixed(2)} />);
  }
  return pts;
});
export const ViewMark = memo(function ViewMark({ kind }: { kind: number }) {
  return (
    <svg width="23" height="23" viewBox="-15 -15 30 30" fill="currentColor" aria-hidden="true">
      {charts[kind]}
    </svg>
  );
});
