import { DAY_COUNT, MONTH_START } from "../src/data";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { counts, hues } from "../src/calendar";
import { dates } from "../src/notes";
import { clamp } from "../src/path";
import { days } from "./calendarWorld";

export const monthStart = MONTH_START;
const monthLength = (m: number) => monthStart[m + 1] - monthStart[m];

// The month buttons have equal widths. Only divide by the number of days
// inside the month being touched, including February and the two end dates.
export const fractionAtDay = (day: number) => {
  const { month, ordinal } = days[day];
  return (month + (ordinal + 0.5) / monthLength(month)) / 12;
};
function dayAt(f: number) {
  const pos = clamp(f, 0, 1 - 1e-8) * 12;
  const m = Math.floor(pos);
  return monthStart[m] + Math.floor((pos - m) * monthLength(m));
}

export function DayDial({
  preview,
  onDay,
  enter,
}: {
  preview: number;
  onDay: (day: number) => void;
  enter: (day: number) => void;
}) {
  const [last, setLast] = useState(0);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    position: number;
  } | null>(null);
  const day = preview < 0 ? last : preview;
  const pick = (d: number) => {
    setLast(d);
    onDay(d);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.parentElement!.getBoundingClientRect();
    const touch = drag.current;
    if (touch) {
      if (touch.id !== e.pointerId) return;
      // Pull up to slow down, as in a precision audio scrubber. Integrating
      // deltas keeps the selected day still when the finger moves vertically.
      const fine = clamp((touch.y - e.clientY - 25) / 74);
      touch.position = clamp(touch.position + ((e.clientX - touch.x) / width) * (1 - fine * 0.92));
      touch.x = e.clientX;
      pick(dayAt(touch.position));
    } else if (e.pointerType === "mouse") pick(dayAt((e.clientX - left) / width));
  };
  const clear = () => {
    drag.current = null;
    onDay(-1);
  };
  return (
    <div
      className="dial"
      role="slider"
      aria-label="逐日浏览，回车进入当天"
      tabIndex={0}
      aria-valuemin={1}
      aria-valuemax={DAY_COUNT}
      aria-valuenow={day + 1}
      aria-valuetext={dates[day] + " · " + counts[day] + " 条笔记"}
      onPointerDown={(e) => {
        if (e.button !== 0 || drag.current) return;
        const { left, width } = e.currentTarget.parentElement!.getBoundingClientRect();
        const position = clamp((e.clientX - left) / width);
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          position,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        pick(dayAt(position));
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        const active = drag.current;
        if (!active || active.id !== e.pointerId) return;
        const target = dayAt(active.position);
        clear();
        enter(target);
      }}
      onLostPointerCapture={() => {
        if (drag.current) clear();
      }}
      onPointerCancel={clear}
      onPointerLeave={() => {
        if (!drag.current) onDay(-1);
      }}
      onFocus={(e) => {
        if (!drag.current && e.currentTarget.matches(":focus-visible")) onDay(last);
      }}
      onBlur={clear}
      onKeyDown={(e) => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        const m = days[day].month;
        const next = {
          ArrowLeft: day - 1,
          ArrowDown: day - 1,
          ArrowRight: day + 1,
          ArrowUp: day + 1,
          PageUp: monthStart[Math.max(0, m - 1)],
          PageDown: monthStart[Math.min(11, m + 1)],
          Home: 0,
          End: DAY_COUNT - 1,
        }[e.key];
        if (next !== undefined) pick(clamp(next, 0, DAY_COUNT - 1));
        else if (e.key === "Enter" || e.key === " ") enter(day);
        else if (e.key === "Escape") {
          clear();
          e.currentTarget.blur();
        } else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    />
  );
}

export function Exposure({ day }: { day: number }) {
  const { date, month, art } = days[day];
  const groups = art.filter((i) => i.slide === 0).length;
  return (
    <div
      className={"exposure" + (art.length ? " prints" : "")}
      style={{ "--ink": "rgb(" + hues[month] + ")" } as CSSProperties}
    >
      <strong>{date}</strong>
      <span>
        {counts[day]} 条<span className="unit">笔记</span>
        {art.length > 0 &&
          " · " + (art.length > groups ? groups + " 组 " : "") + art.length + " 幅"}
      </span>
    </div>
  );
}
