import { YEAR as year } from "../src/data";
import * as React from "react";
import { ChevronLeft, ChevronRight, Shuffle } from "lucide-react";
import type { Memo } from "./Library";

type Props = {
  rows: { m: Memo }[];
  start: string;
  selected?: number;
  onOpen: (memo: Memo) => void;
};

const pad = (v: number) => String(v).padStart(2, "0");
const days = Array.from({ length: 31 }, (_, i) => i + 1);

const key = (month: number, day: number) => year + "-" + pad(month) + "-" + pad(day);
const last = (month: number) => new Date(year, month, 0).getDate();
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function getMatrix(rows: Props["rows"]) {
  const months = Array.from({ length: 12 }, (_, i) => ({
    num: i + 1,
    count: 0,
    cells: Array.from({ length: last(i + 1) }, (_, d) => ({
      date: key(i + 1, d + 1),
      notes: [] as Memo[],
    })),
  }));
  for (const { m } of rows) {
    const month = months[Number(m.date.slice(5, 7)) - 1];
    const cell = month?.cells[Number(m.date.slice(8, 10)) - 1];
    if (month && cell) {
      cell.notes.push(m);
      month.count++;
    }
  }
  return months;
}

export default function NoteAtlas({ rows, start, selected, onOpen }: Props) {
  const matrix = React.useMemo(() => getMatrix(rows), [rows]);
  const cells = React.useMemo(() => matrix.flatMap((m) => m.cells), [matrix]);
  const [date, setDate] = React.useState(start);
  const active = React.useRef<HTMLButtonElement>(null);
  const scroll = React.useRef<HTMLDivElement>(null);
  const rail = React.useRef<HTMLDivElement>(null);
  const ix = Math.max(
    0,
    cells.findIndex((c) => c.date === date),
  );
  const notes = cells[ix]?.notes || [];
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));

  React.useLayoutEffect(() => {
    const grid = scroll.current;
    const el = active.current;
    if (grid && el) {
      const rect = el.getBoundingClientRect();
      const bounds = grid.getBoundingClientRect();
      if (rect.top < bounds.top + 40 || rect.bottom > bounds.bottom)
        grid.scrollTop += (rect.top + rect.bottom - bounds.top - bounds.bottom) / 2;
    }
    if (rail.current) rail.current.scrollTop = 0;
  }, [date]);
  React.useLayoutEffect(() => {
    active.current?.focus({ preventScroll: true });
  }, []);

  const move = (n: number) => setDate(cells[clamp(ix + n, 0, cells.length - 1)]!.date);
  const moveMonth = (n: number) => {
    const to = clamp(month + n, 1, 12);
    setDate(key(to, Math.min(day, last(to))));
  };
  const navigate = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const narrow = window.matchMedia("(max-width: 840px)").matches;
    switch (e.key) {
      case "ArrowUp":
        (narrow ? move : moveMonth)(-1);
        break;
      case "ArrowDown":
        (narrow ? move : moveMonth)(1);
        break;
      case "ArrowLeft":
        (narrow ? moveMonth : move)(-1);
        break;
      case "ArrowRight":
        (narrow ? moveMonth : move)(1);
        break;
      case "Home":
        setDate(key(month, 1));
        break;
      case "End":
        setDate(key(month, last(month)));
        break;
      case "Enter":
      case " ":
        if (notes.length) rail.current?.querySelector("button")?.focus();
        break;
      default:
        return;
    }
    e.preventDefault();
    if (e.key.startsWith("Arrow") || e.key === "Home" || e.key === "End") {
      // Focus follows the selected day even when neighboring months have fewer days.
      const grid = scroll.current;
      queueMicrotask(() => {
        if (grid?.isConnected) active.current?.focus({ preventScroll: true });
      });
    }
  };
  const shuffle = () => {
    if (!rows.length) return;
    const previous = rows.findIndex((r) => r.m.id === selected);
    const next =
      previous < 0 || rows.length === 1
        ? Math.floor(Math.random() * rows.length)
        : (previous + 1 + Math.floor(Math.random() * (rows.length - 1))) % rows.length;
    onOpen(rows[next]!.m);
  };

  return (
    <section className="na-shell" aria-label={year + " 年笔记年历"}>
      <div className="na-bar">
        <div>
          <strong>{rows.length.toLocaleString("en-US")}</strong>
          <span>条笔记</span>
          <i />
          {cells.filter((c) => c.notes.length).length} 天
        </div>
        <button disabled={!rows.length} onClick={shuffle}>
          <Shuffle size={15} />
          随机回顾
        </button>
      </div>
      <div className="na-scroll" ref={scroll}>
        <div className="na-grid">
          <span className="na-axis" aria-hidden="true">
            月
          </span>
          {days.map((d) => (
            <span
              aria-hidden="true"
              key={d}
              data-hot={d === day}
              className="na-d"
              style={{ "--day": d + 1 } as React.CSSProperties}
            >
              {pad(d)}
            </span>
          ))}
          {matrix.map((m) => (
            <React.Fragment key={m.num}>
              <button
                className="na-m"
                data-hot={month === m.num}
                aria-label={m.num + "月，" + m.count + "条笔记"}
                style={{ "--month": m.num + 1 } as React.CSSProperties}
                title={m.num + " 月 · " + m.count + " 条"}
                onClick={() => setDate(m.cells.find((c) => c.notes.length)?.date || key(m.num, 1))}
              >
                {pad(m.num)} <span>{m.count}</span>
              </button>
              {m.cells.map((c, d) => {
                const n = c.notes.length;
                const cols = Math.ceil(Math.sqrt(n)) || 1;
                const label = c.date.slice(5).replace("-", ".") + " · " + n + " 条";
                return (
                  <button
                    key={c.date}
                    ref={c.date === date ? active : undefined}
                    data-date={c.date}
                    className="na-cell"
                    aria-current={c.date === date ? "date" : undefined}
                    tabIndex={c.date === date ? 0 : -1}
                    title={label}
                    aria-label={label}
                    style={
                      {
                        "--day": d + 2,
                        "--month": m.num + 1,
                        "--cols": cols,
                        "--rows": Math.ceil(n / cols) || 1,
                      } as React.CSSProperties
                    }
                    onKeyDown={navigate}
                    onClick={() => setDate(c.date)}
                  >
                    <span className="na-matrix">
                      {c.notes.map((note) => (
                        <span
                          key={note.id}
                          className="na-point"
                          data-current={note.id === selected}
                          aria-hidden="true"
                          title={note.date.slice(5)}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpen(note);
                          }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="na-summary">
        <div aria-live="polite">
          <time>{date.slice(5).replace("-", ".")}</time>
          <span>{notes.length} 条</span>
          <i />
          {month} 月共 {matrix[month - 1]?.count} 条
        </div>
        <div>
          <button disabled={ix === 0} onClick={() => move(-1)} aria-label="前一天">
            <ChevronLeft size={17} />
          </button>
          <button disabled={ix === cells.length - 1} onClick={() => move(1)} aria-label="后一天">
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div className="na-rail" ref={rail}>
        {notes.length ? (
          notes.map((note, i) => (
            <button
              key={note.id}
              data-current={note.id === selected}
              aria-label={"打开第 " + (i + 1) + " 条笔记，" + note.date}
              onClick={() => onOpen(note)}
            >
              <span />
              {note.date.slice(11, 16)}
            </button>
          ))
        ) : (
          <span>这一天没有笔记</span>
        )}
      </div>
    </section>
  );
}
