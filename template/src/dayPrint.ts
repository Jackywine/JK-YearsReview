import { DATES, COUNTS, MONTH_START, THEME, YEAR, type Piece } from "./data";

// A dated page for a note with no photograph. Its margin is the actual
// daily histogram for that month. No random picture substitutes a missing file.
export function dayPrint(entry: Piece) {
  const day = DATES.indexOf(entry.date),
    m = Number(entry.date.slice(0, 2)) - 1;
  const canvas = document.createElement("canvas");
  canvas.width = 840;
  canvas.height = 600;
  const ctx = canvas.getContext("2d")!;
  const light = THEME === "press" || THEME === "jade";
  const [paper, ink, accent, muted] = {
    original: ["#1b2130", "#f3f1ea", "#ebba83", "#8891a3"],
    jade: ["#efe4cc", "#20211c", "#9a471e", "#736c5a"],
    press: ["#f4efe5", "#161512", "#c42d15", "#686056"],
    blueprint: ["#143277", "#f0f5f8", "#e0f779", "#a4b9e0"],
  }[THEME];
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 840, 600);
  ctx.fillStyle = ink;
  ctx.font = '500 31px "Geist Mono Variable", monospace';
  const run = COUNTS.slice(MONTH_START[m], MONTH_START[m + 1]);
  const quote = entry.idea.trim();
  ctx.fillText(
    YEAR +
      " / " +
      (quote ? entry.date.replace(".", " / ") : entry.date.slice(0, 2)),
    46,
    73,
  );
  ctx.fillStyle = muted;
  ctx.textAlign = "right";
  ctx.fillText(
    quote
      ? String(COUNTS[day]) + " 条"
      : run.filter(Boolean).length +
          " 天 · " +
          run.reduce((x, y) => x + y, 0) +
          " 条",
    790,
    73,
  );
  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.fillRect(48, 105, 744, 2);
  if (quote) {
    const size = Array.from(quote).length > 52 ? 47 : 56;
    ctx.font =
      "500 " +
      size +
      'px "Geist Variable", ' +
      (light ? '"Songti SC", SimSun,serif' : '"PingFang SC",sans-serif');
    let line = "",
      row = 0;
    for (const char of Array.from(quote)) {
      if (ctx.measureText(line + char).width > 738 || char === "\n") {
        if (row === 3) {
          line = line.slice(0, -1) + "…";
          break;
        }
        ctx.fillText(line, 45, 202 + row++ * 76, 746);
        line = "";
        if (char === "\n") continue;
      }
      line += char;
    }
    ctx.fillText(line, 45, 202 + row * 76, 746);
  } else {
    ctx.font = '500 222px "Geist Variable",sans-serif';
    ctx.fillText(entry.date, 34, 354, 538);
    ctx.fillStyle = accent;
    ctx.textAlign = "right";
    ctx.font = '500 68px "Geist Variable",sans-serif';
    ctx.fillText(COUNTS[day] + " 条", 788, 353, 180);
  }
  const step = 744 / run.length,
    scale = 85 / Math.max(1, ...run);
  run.forEach((n, i) => {
    ctx.fillStyle = day === MONTH_START[m] + i ? accent : muted;
    const h = n ? 7 + scale * n : 2;
    ctx.fillRect(48 + i * step, 552 - h, step * 0.65, h);
    if (day === MONTH_START[m] + i)
      ctx.fillRect(48 + i * step, 561, step * 0.65, 5);
  });
  return canvas.toDataURL("image/png");
}
