import { YEAR, DAY_COUNT } from "../src/data";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { months, pad, records, volumes } from "../src/records";
import { CalendarWorld, days, type Hit } from "./calendarWorld";
import "./calendar3d.css";

import type { Model } from "./Scene";
export type CalendarProps = {
  bridge: Model["bridge"];
  privateMode: boolean;
  selected: number;
  origins?: Record<string, number>;
  reduced: boolean;
  onStar: (noteId: number) => void;
  onArt: (id: number, slide: number) => void;
  blocked: boolean;
  command: {
    serial: number;
    month?: number;
    day?: number;
    note?: number;
    zoom?: number;
    step?: number;
    back?: boolean;
    reset?: boolean;
  };
  onMonth: (m: number) => void;
};

export default function Calendar3D(props: CalendarProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLButtonElement>(null);
  const clearHover = useRef<() => void>(() => {});
  const tooltip = useRef<HTMLDivElement>(null);
  const scene = useRef<CalendarWorld | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [date, setDate] = useState({ month: -1, day: -1 });
  const { month, day } = date;
  const current = days[day];
  const navigate = useCallback((m: number, d = -1, note = -1) => {
    if (!scene.current) return;
    scene.current.focus(m, d);
    setDate({ month: m, day: d });
    latest.current.onStar(note);
    latest.current.onMonth(m);
    if (tooltip.current) tooltip.current.hidden = true;
  }, []);
  const choose = useCallback(
    (id: number, cell: (typeof days)[number]) => {
      const state = latest.current;
      if (!state.privateMode && scene.current?.day !== cell.day) navigate(cell.month, cell.day, id);
      else state.onStar(state.selected === id ? -1 : id);
    },
    [navigate],
  );
  const jump = useCallback(
    (delta: number) => {
      if (!scene.current) return;
      const { day, month } = scene.current;
      if (day < 0) navigate(month < 0 ? (delta > 0 ? 0 : 11) : (month + delta + 12) % 12);
      else {
        const cell = days[(day + delta + DAY_COUNT) % DAY_COUNT];
        navigate(cell.month, cell.day);
      }
    },
    [navigate],
  );
  useLayoutEffect(() => {
    const el = canvas.current!;
    const tip = tooltip.current!;
    const world = (scene.current = new CalendarWorld(el, latest.current.origins));
    const bridge = latest.current.bridge;
    if (bridge.origin && !latest.current.reduced) world.begin(bridge.origin, performance.now());
    let cursor: { x: number; y: number } | null = null;
    const resize = new ResizeObserver(() => {
      cursor = null;
      world.hovered = null;
      world.resize();
      tip.hidden = true;
      el.style.cursor = "grab";
    });
    resize.observe(el);
    document.fonts.ready.then(() => (world.dirty = true));
    const points = new Map<number, { x: number; y: number }>();
    let touched: Hit | null = null;
    let startX = 0,
      startY = 0,
      moved = false;
    const position = (e: PointerEvent | WheelEvent) => {
      const rect = el.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) * world.width) / (rect.width || 1),
        y: ((e.clientY - rect.top) * world.height) / (rect.height || 1),
      };
    };
    const pinch = () => {
      const [a, b] = points.values();
      return a && b
        ? {
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5,
            distance: Math.hypot(a.x - b.x, a.y - b.y),
          }
        : null;
    };
    const hover = (hit: Hit | null) => {
      const last = world.hovered;
      if (
        last?.cell !== hit?.cell ||
        last?.note !== hit?.note ||
        last?.art !== hit?.art ||
        last?.month !== hit?.month
      )
        world.dirty = true;
      world.hovered = hit;
      tip.hidden = !hit;
      el.style.cursor = hit ? "pointer" : "grab";
      if (!hit) return;
      const { cell, note, art, month } = hit;
      if (world.day >= 0 && note !== undefined && !latest.current.privateMode) {
        tip.hidden = true;
        return;
      }
      const message =
        month !== undefined
          ? months[month] + " · " + volumes[month] + " 条笔记"
          : note !== undefined
            ? world.day >= 0
              ? "读原文 ↗"
              : cell.date +
                " · " +
                (latest.current.privateMode
                  ? "读原文"
                  : "第 " + (cell.stars.indexOf(note) + 1) + " 条")
            : art && world.day >= 0
              ? records[art.id].title + "  ↗"
              : cell.date +
                "  ·  " +
                cell.stars.length +
                " 条" +
                (cell.art.length ? "  /  " + cell.art.length + " 幅" : "");
      if (tip.textContent !== message) tip.textContent = message;
      tip.style.left = Math.round(Math.min(world.width - 88, Math.max(88, hit.x))) + "px";
      tip.style.top = Math.round(Math.max(93, hit.y - hit.h / 2 - 11)) + "px";
    };
    // The grid keeps moving after the pointer stops. Resolve against the
    // painted frame so that a departing month cannot keep its hover label.
    // Month and day settle to a completely static layout. Wake once per
    // input, tile movement, font or image, and stop when fully at rest.
    let raf: number | null = null;
    function requestFrame() {
      if (raf === null && !document.hidden && !latest.current.blocked)
        raf = requestAnimationFrame(frame);
    }
    function frame(now: number) {
      raf = null;
      if (latest.current.blocked || document.hidden) {
        cursor = null;
        return;
      }
      world.draw(now, latest.current.reduced);
      if (cursor && world.last === now) hover(world.pick(cursor.x, cursor.y));
      if (world.from || (world.month < 0 && !latest.current.reduced)) requestFrame();
    }
    world.invalidate = requestFrame;
    document.addEventListener("visibilitychange", requestFrame);
    requestFrame();
    const down = (e: PointerEvent) => {
      if (latest.current.blocked || e.button !== 0 || points.size >= 2) return;
      cursor = null;
      const point = position(e);
      touched = world.pick(point.x, point.y);
      points.set(e.pointerId, point);
      moved = points.size > 1;
      startX = point.x;
      startY = point.y;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (latest.current.blocked) return;
      const prev = points.get(e.pointerId);
      if (!prev) {
        if (e.pointerType !== "touch") {
          cursor = position(e);
          hover(world.pick(cursor.x, cursor.y));
        }
        return;
      }
      const point = position(e);
      if (!moved && Math.hypot(point.x - startX, point.y - startY) < 5) return;
      const before = pinch();
      points.set(e.pointerId, point);
      moved = true;
      hover(null);
      el.style.cursor = "grabbing";
      const after = pinch();
      if (before && after)
        world.changeZoom(
          Math.log(Math.max(after.distance, 1) / Math.max(before.distance, 1)),
          before.x,
          before.y,
          after.x - before.x,
          after.y - before.y,
        );
      else world.drag(point.x - prev.x, point.y - prev.y);
    };
    const up = (e: PointerEvent) => {
      if (!points.delete(e.pointerId)) return;
      el.style.cursor = "grab";
      if (moved || latest.current.blocked || e.type !== "pointerup" || points.size > 0) return;
      const point = position(e);
      const hit = touched ?? world.pick(point.x, point.y);
      touched = null;
      hover(null);
      if (!hit) {
        latest.current.onStar(-1);
        return;
      }
      const { cell, note, art } = hit;
      if (e.pointerType === "touch" && world.month >= 0 && world.day < 0)
        navigate(cell.month, cell.day);
      else if (note !== undefined) choose(note, cell);
      else if (world.month < 0 || hit.month !== undefined) navigate(cell.month);
      else if (art && (cell.art.length === 1 || world.day >= 0))
        latest.current.onArt(art.id, art.slide);
      else navigate(cell.month, cell.day);
    };
    const leave = () => {
      cursor = null;
      hover(null);
    };
    clearHover.current = leave;
    const wheel = (e: WheelEvent) => {
      if (latest.current.blocked) return;
      e.preventDefault();
      leave();
      const { x, y } = position(e);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? world.height : 1;
      world.changeZoom(Math.max(-0.19, Math.min(0.19, -e.deltaY * unit * 0.0025)), x, y);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      document.removeEventListener("visibilitychange", requestFrame);
      world.invalidate = undefined;
      if (raf !== null) cancelAnimationFrame(raf);
      if (!latest.current.reduced) bridge.returnPath = world.projection;
      resize.disconnect();
      scene.current = null;
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
    };
  }, [navigate, choose]);
  useLayoutEffect(() => {
    if (!scene.current) return;
    scene.current.selected = props.selected;
    scene.current.dirty = true;
  }, [props.selected]);
  useLayoutEffect(() => {
    const { month: m, day: target, zoom, reset, step, back } = latest.current.command;
    if (target !== undefined && Number.isInteger(target) && days[target])
      navigate(days[target].month, target, latest.current.command.note);
    else if (back && scene.current) navigate(scene.current.day >= 0 ? scene.current.month : -1);
    else if (step) jump(step);
    else if (reset) navigate(-1);
    else if (m !== undefined && m >= -1 && m < 12) navigate(m);
    else if (zoom) scene.current?.changeZoom(zoom * 0.19);
  }, [props.command.serial, navigate, jump]);
  useLayoutEffect(() => {
    if (scene.current) {
      clearHover.current();
      scene.current.dirty = true;
    }
    if (tooltip.current) tooltip.current.hidden = true;
  }, [props.blocked, props.reduced]);

  useLayoutEffect(() => {
    if (month >= 0 && document.activeElement === document.body) {
      title.current?.focus({ preventScroll: true });
    }
  }, [day, month]);

  return (
    <div className="cal3d">
      <canvas
        ref={canvas}
        aria-label={YEAR + " 三维日历。拖动旋转，滚动或双指缩放。点月份展开，点日期进入当天。"}
        onDoubleClick={(e) => {
          e.stopPropagation();
          const world = scene.current;
          if (world && !world.pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY)) navigate(-1);
        }}
      />
      <div className="c3-hover" ref={tooltip} hidden />
      {month >= 0 && (
        <div className="c3-head">
          <button onClick={() => navigate(-1)} aria-label="返回全年">
            <ArrowLeft size={14} />
            全年
          </button>
          <div>
            <button onClick={() => jump(-1)} aria-label={day >= 0 ? "前一天" : "上个月"}>
              <ChevronLeft size={16} />
            </button>
            <button
              ref={title}
              className="c3-title"
              aria-label={
                current ? YEAR + "." + current.date + " · 返回本月" : months[month] + " · 收起月份"
              }
              onClick={() => navigate(day >= 0 ? month : -1)}
            >
              {current ? YEAR + "." + current.date : months[month]}
            </button>
            <button onClick={() => jump(1)} aria-label={day >= 0 ? "后一天" : "下个月"}>
              <ChevronRight size={16} />
            </button>
          </div>
          {current ? (
            <button className="c3-month" onClick={() => navigate(month)}>
              返回{months[month]}
            </button>
          ) : (
            <span>{volumes[month]} 条</span>
          )}
        </div>
      )}
      <div className="c3-actions">
        {month >= 0 &&
          day < 0 &&
          days
            .filter((c) => c.month === month)
            .map((c) => (
              <button key={c.date} onClick={() => navigate(c.month, c.day)}>
                {c.date} · {c.stars.length} 条笔记 · {c.art.length} 幅
              </button>
            ))}
        {current?.stars.map((id, index) => (
          <button
            key={id}
            aria-pressed={!props.privateMode ? props.selected === id : undefined}
            onClick={() => choose(id, current!)}
          >
            {current.date} · 笔记 {pad(index + 1)}
          </button>
        ))}
        {current?.art.map((a) => (
          <button key={a.name} onClick={() => props.onArt(a.id, a.slide)}>
            {records[a.id].title} · {a.slide + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
