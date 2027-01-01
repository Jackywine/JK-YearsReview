import { YEAR } from "../src/data";
import { useLayoutEffect, useRef } from "react";
import * as T from "three";
import { restScale } from "../src/spacing";
import { createWorld } from "../src/engine";
import type { FrameMap } from "../src/path";
import { D, clamp, fov, basePose, mix, take } from "../src/path";
import { asset, records, DURATION } from "../src/records";
const INTRO_END = 3.55;
export type Model = {
  invalidate?: () => void;
  album?: { ids: number[]; cols: number; rows: number };
  bridge: { origin?: FrameMap; returnPath?: FrameMap };
  restart: number;
  star: number;
  pin: number;
  startAt: number;
  clock: HTMLAudioElement | null;
  unlocked: boolean;
  mode: number;
  slide: number;
  over: number;
  month: number;
  day: number;
  active: number;
  playing: boolean;
  playhead: number;
  film: boolean;
  az: number;
  el: number;
  zoom: number;
  pointer: { x: number; y: number; heat: number };
  motion: boolean;
  frozen: boolean;
};
export function createModel(): Model {
  // The zoom and reset controls also work without a React state change.
  let zoom = 1,
    restart = 0;
  return {
    bridge: {},
    get restart() {
      return restart;
    },
    set restart(value: number) {
      restart = value;
      this.invalidate?.();
    },
    star: -1,
    pin: -1,
    startAt: 0,
    clock: null,
    unlocked: false,
    mode: 0,
    slide: 0,
    over: -1,
    month: -1,
    day: -1,
    active: -1,
    playing: false,
    playhead: 0,
    film: false,
    az: 0,
    el: 0,
    get zoom() {
      return zoom;
    },
    set zoom(value: number) {
      if (zoom === value) return;
      zoom = value;
      this.invalidate?.();
    },
    pointer: { x: 4, y: 4, heat: 0 },
    motion: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    frozen: false,
  };
}
type Events = {
  model: Model;
  star: (id: number) => void;
  access: (id: number) => void;
  open: (id: number) => void;
  pause: () => void;
  hover: (id: number) => void;
  tick: (s: number) => void;
  error: () => void;
};
export function Scene(props: Events) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ev = useRef(props);
  ev.current = props;
  // Album, selection, transport and overlay changes arrive on React commits.
  // Multiple commits and texture arrivals share a single pending frame.
  useLayoutEffect(() => {
    props.model.invalidate?.();
  });
  useLayoutEffect(() => {
    const c = ref.current!,
      m = props.model;
    let gl: T.WebGLRenderer;
    try {
      gl = new T.WebGLRenderer({
        canvas: c,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      ev.current.error();
      return;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(fov, 1, 0.01, 30);
    camera.position.set(0, 0, D);
    camera.updateMatrixWorld();
    const pose = basePose();
    let world: ReturnType<typeof createWorld>,
      w = 0,
      h = 0,
      life = true,
      frame: number | null = null;
    function invalidate() {
      if (life && frame === null && !document.hidden && !m.frozen)
        frame = requestAnimationFrame(paint);
    }
    const hint = document.querySelector<HTMLElement>("#anchor")!;
    const pin = document.querySelector<HTMLElement>("#pinned")!;
    const tracker = document.querySelector<HTMLElement>("#tracker")!;
    const app = c.closest("main")!;
    const calendarVisible = () => m.mode === 3 && !m.film && m.active < 0;
    let parked = false;
    let version = m.restart;
    let px = 0,
      py = 0,
      dpr = 1;
    let resizePending = false;
    const resize = () => {
      if (calendarVisible()) return;
      if (m.frozen || document.hidden) {
        resizePending = true;
        return;
      }
      resizePending = false;
      const width = c.clientWidth,
        height = c.clientHeight;
      if (!height || !width || (width === w && height === h)) return;
      w = width;
      h = height;
      dpr = Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(4200000 / (w * h))));
      gl.setPixelRatio(dpr);
      gl.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (world) {
        scene.remove(world.root);
        world.dispose();
      }
      // The mark and particle launch don't depend on the image textures.
      world = createWorld(w / h, asset, () => {}, false, h, records, invalidate);
      app.style.setProperty("--sheet-width", world.sheet.width * 100 + "%");
      app.style.setProperty("--sheet-height", world.sheet.height * 100 + "%");
      app.style.setProperty("--sheet-top", world.sheet.middle * 100 + "%");
      m.bridge.origin = {
        stars: world.dust.centres.array as Float32Array,
        art: world.labels,
      };
      scene.add(world.root);
      invalidate();
    };
    const onResize = new ResizeObserver(resize);
    resize();
    onResize.observe(c);
    const pointers = new Map<number, { x: number; y: number }>();
    let down = false,
      dragged = false,
      skipTap = false,
      sx = 0,
      sy = 0,
      vx = 0,
      vy = 0,
      pinch = 1;
    let tracking = false;
    let pressed: { id: number; star: number } | null = null;
    const gap = () => {
      const [a, b] = Array.from(pointers.values());
      return Math.max(2, Math.hypot(a.x - b.x, a.y - b.y));
    };
    function hover(id: number, star = -1) {
      if (m.star !== star) {
        m.star = star;
        ev.current.star(star);
      }
      if (m.over !== id) {
        m.over = id;
        ev.current.hover(id);
      }
      c.style.cursor =
        id !== -1 || star !== -1 ? "pointer" : m.film ? "default" : down ? "grabbing" : "grab";
    }
    const point = (e: PointerEvent) => {
      px = (e.clientX / w) * 2 - 1;
      py = 1 - (e.clientY / h) * 2;
      m.pointer = { x: px, y: py, heat: 1 };
    };
    function hit(touch = false) {
      if (!world) return { id: -1, star: -1 };
      const id = world.pick(px, py, camera);
      const star =
        id < 0 && m.mode !== 2 ? world.pickNote(px, py, (touch ? 36 : 17) / h, camera) : -1;
      return { id, star };
    }
    const entering = () =>
      m.motion && !m.film && m.active < 0 && m.mode === 0 && m.startAt < INTRO_END;
    const start = (e: PointerEvent) => {
      if (e.button !== 0 || calendarVisible()) return;
      if (!pointers.size) {
        skipTap = entering();
        if (skipTap) {
          m.startAt = 6;
          hover(-1);
        }
      }
      tracking = false;
      point(e);
      pressed =
        !pointers.size && !skipTap && !m.film && m.active < 0
          ? hit(e.pointerType !== "mouse")
          : null;
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        pinch = gap();
        dragged = true;
        return;
      }
      sx = e.clientX;
      sy = e.clientY;
      vx = vy = 0;
      down = true;
      dragged = false;
    };
    const move = (e: PointerEvent) => {
      if (m.film || m.active >= 0 || entering() || calendarVisible()) return;
      point(e);
      if (down) {
        const prev = pointers.get(e.pointerId);
        if (!prev) return;
        const dx = e.clientX - prev.x,
          dy = e.clientY - prev.y;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2) {
          if (m.mode !== 2) m.zoom = clamp((m.zoom * gap()) / pinch, 0.5, 1.85);
          pinch = gap();
          return;
        }
        if (Math.hypot(e.clientX - sx, e.clientY - sy) > 5) dragged = true;
        if (dragged && m.mode !== 2) {
          vx = (dx / w) * 3.1;
          vy = (dy / h) * 2.8;
          m.az += vx;
          m.el = clamp(m.el + vy, -1.12, 1.12);
          hover(-1);
          invalidate();
        }
      } else {
        tracking = e.pointerType === "mouse" || e.pointerType === "pen";
        if (tracking) {
          const { id, star } = hit();
          hover(id, star);
        }
      }
    };
    function end(e: PointerEvent) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size) return;
      down = false;
      if (calendarVisible()) return;
      // Consume the same tap that advanced the introduction. A drag or pinch
      // that began during the reveal has already updated the camera above.
      if (skipTap) {
        skipTap = false;
        m.pointer.heat = 0;
        hover(-1);
        return;
      }
      const target = pressed;
      pressed = null;
      if (!dragged && e.type === "pointerup" && Math.hypot(e.clientX - sx, e.clientY - sy) <= 5) {
        if (m.film) {
          ev.current.pause();
          return;
        }
        if (m.active >= 0) return;
        if (target) {
          if (target.id !== -1) ev.current.open(target.id);
          else ev.current.access(target.star);
        }
      }
      m.pointer.heat = 0;
      hover(-1);
    }
    function leave() {
      tracking = false;
      if (!down) {
        m.pointer.heat = 0;
        hover(-1);
      }
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (m.mode === 2 || m.film || m.active >= 0 || calendarVisible()) return;
      if (entering()) m.startAt = 6;
      m.zoom = clamp(m.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.007 : 0.0013)), 0.5, 1.85);
      tracking = false;
      hover(-1);
    }
    function lost(e: Event) {
      e.preventDefault();
      life = false;
      ev.current.error();
    }
    c.addEventListener("pointerdown", start);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    c.addEventListener("pointerleave", leave);
    c.addEventListener("wheel", wheel, { passive: false });
    c.addEventListener("webglcontextlost", lost);
    let last = 0,
      ts = 0,
      ot = -1,
      initial = true;
    let departedAt = -1;
    function onVisibility() {
      last = 0;
      invalidate();
    }
    function paint(now: number) {
      frame = null;
      if (!life) return;
      if (document.hidden || m.frozen) {
        last = 0;
        return;
      }
      if (resizePending) resize();
      // The calendar owns the screen until a print opens. Keep this renderer
      // mounted but avoid rendering, picking and texture rebuilds underneath.
      if (calendarVisible()) {
        if (!parked) {
          parked = true;
          app.classList.remove("displaced");
          app.classList.remove("departing");
          app.style.setProperty("--reveal", "1");
          app.style.setProperty("--intro", "1");
          Object.assign(pose, basePose());
          hover(-1);
          pointers.clear();
          tracking = false;
          pressed = null;
          down = dragged = skipTap = false;
          vx = vy = 0;
          last = 0;
          gl.clear();
        }
        return;
      }
      if (parked) {
        parked = false;
        departedAt = now;
        resize();
        initial = false;
        if (m.active >= 0) {
          pose.focus = 1;
          pose.item = m.active;
        }
      }
      const elapsed = last ? Math.max(0, (now - last) / 1000) : 0;
      const dt = Math.min(elapsed, 0.065);
      last = now;
      if (!world) {
        last = 0;
        return;
      }
      if (version !== m.restart) {
        vx = vy = 0;
        version = m.restart;
        tracking = false;
        pressed = null;
        pointers.clear();
        down = dragged = skipTap = false;
        if (!m.film && m.startAt === 0) {
          Object.assign(pose, basePose());
          ts = 0;
          ot = -1;
          initial = true;
        }
      }
      if (m.motion) ts += dt;
      if (!m.motion || m.film || m.mode !== 0 || m.active >= 0 || down || m.zoom !== 1)
        m.startAt = 6;
      else if (m.startAt < 6 && !initial) m.startAt = Math.min(6, m.startAt + elapsed);
      const moved = Math.abs(m.az) + Math.abs(m.el) + Math.abs(m.zoom - 1) > 0.13;
      app.classList.toggle("displaced", moved && !m.film);
      const rate = m.motion ? 1 - Math.exp(-dt * 7.9) : 1;
      if (!down && m.motion) {
        const damper = Math.exp(-dt * 8.8);
        m.az += vx * dt * 30;
        m.el = clamp(m.el + vy * dt * 30, -1.12, 1.12);
        vx *= damper;
        vy *= damper;
      } else if (down) {
        vx *= 0.88;
        vy *= 0.88;
      }
      if (m.film) {
        if (m.playing) {
          const clock = m.clock;
          if (clock && m.unlocked && !clock.error) {
            if (clock.ended) m.playhead = DURATION;
            else if (!clock.seeking) m.playhead = clamp(clock.currentTime, 0, DURATION);
          } else {
            m.playhead = Math.min(DURATION, m.playhead + elapsed);
          }
          ev.current.tick(m.playhead);
        }
        Object.assign(pose, take(m.playhead).p);
        hover(-1);
      } else {
        pose.cinema = false;
        pose.seal = mix(pose.seal, 0, rate);
        pose.launch = m.startAt;
        const focus = m.active >= 0 ? 1 : 0;
        const aim = m.pointer;
        if (ot !== m.over) {
          pose.lift = 0;
          ot = m.over;
        }
        pose.lift = mix(pose.lift, 1, Math.min(1, rate * 1.28));
        pose.mx = mix(pose.mx, aim.x, Math.min(1, rate * 1.15));
        pose.my = mix(pose.my, aim.y, Math.min(1, rate * 1.15));
        pose.heat = mix(pose.heat, m.motion ? aim.heat : 0, rate);
        pose.over = m.over;
        pose.month = m.month;
        pose.day = m.day;
        pose.scan = mix(pose.scan, m.day >= 0 ? 1 : 0, m.motion ? 1 - Math.exp(-dt * 13) : 1);
        pose.follow = m.star >= 0 ? m.star : m.pin;
        pose.step = m.motion ? 1 - Math.exp(-dt * 18) : 1;
        pose.time = ts;
        pose.lowMotion = !m.motion;
        pose.galaxy = mix(pose.galaxy, m.mode === 1 ? 1 : 0, m.motion ? rate * 0.8 : 1);
        pose.grid = mix(pose.grid, m.mode === 2 ? 1 : 0, m.motion ? rate * 0.78 : 1);
        pose.focus = mix(pose.focus, focus, rate);
        if (focus && m.active !== pose.item) {
          pose.from = pose.focus > 0.45 && Number.isInteger(pose.item) ? pose.item : -1;
          pose.blend = pose.from < 0 ? 1 : 0;
          pose.item = m.active;
        }
        pose.slide = m.slide;
        pose.blend = clamp(pose.blend + dt * 1.95 + (!m.motion ? 1 : 0));
        if (pose.blend === 1) pose.from = -1;
        pose.travel = Math.sin(Math.PI * pose.blend);
        if (pose.from >= 0) pose.focus = 1 - 0.26 * pose.travel;
        const parallax = (1 - focus) * pose.heat * 0.021;
        pose.turn = mix(pose.turn, m.az + parallax * pose.mx, rate);
        pose.pitch = mix(pose.pitch, m.el - parallax * pose.my, rate);
        // Keep the resting orbit inside the two rows of controls on short
        // phones. Apply this to the 3D pose so picking uses the same framing.
        const rest = restScale(w / h, h);
        const framing = mix(1, rest, (1 - pose.grid) * clamp((m.startAt - 2.45) / 0.85));
        pose.zoom = mix(pose.zoom, m.zoom * framing, rate);
        if (initial) {
          pose.zoom = m.motion ? 0.91 : framing;
          initial = false;
        }
      }
      if (m.active >= 0 || m.film) {
        vx = vy = 0;
      }
      const entry = m.film ? m.playhead : m.startAt;
      const intro = String(clamp((entry - 3.05) / 0.55));
      const reveal = String(clamp((entry - 1.96) / 1.14));
      app.classList.toggle("departing", !m.film && entry < 2.18);
      if (app.style.getPropertyValue("--intro") !== intro) app.style.setProperty("--intro", intro);
      if (app.style.getPropertyValue("--reveal") !== reveal)
        app.style.setProperty("--reveal", reveal);
      const progress = clamp((now - departedAt) / 850);
      if (progress >= 1 || m.film || m.active >= 0 || m.startAt < INTRO_END || !m.motion)
        m.bridge.returnPath = undefined;
      const incoming = m.bridge.returnPath ? { ...m.bridge.returnPath, progress } : undefined;
      const sparkle = Math.max(0.54, h / 850) * (1 - 0.17 * pose.galaxy * clamp(1.4 - w / h));
      if (m.album) world.arrange(m.album.ids, m.album.cols, m.album.rows);
      world.update(pose, dpr * sparkle, camera, incoming);
      gl.render(scene, camera);
      if (
        tracking &&
        !down &&
        !entering() &&
        !m.film &&
        m.active < 0 &&
        m.day < 0 &&
        m.mode !== 2
      ) {
        const { id, star } = hit();
        hover(id, star);
      }
      const anchor = m.over >= 0 ? world.labels[m.over] : null;
      if (pin && m.pin >= 0) {
        const x = ((world.dust.centres.getX(m.pin) + 1) * w) / 2,
          y = ((1 - world.dust.centres.getY(m.pin)) * h) / 2;
        pin.style.transform = "translate3d(" + x + "px," + y + "px,0)";
      }
      if (tracker && m.star >= 0) {
        const x = ((world.dust.centres.getX(m.star) + 1) * w) / 2,
          y = ((1 - world.dust.centres.getY(m.star)) * h) / 2;
        tracker.classList.toggle("inward", x > w - 88);
        tracker.classList.toggle("lower", y < 100);
        tracker.style.transform = "translate3d(" + x + "px," + y + "px,0)";
      }
      if (anchor && hint) {
        hint.style.left = clamp(((anchor.x + 1) * w) / 2, 112, w - 112) + "px";
        hint.style.top = clamp(((1 - anchor.y + anchor.h) * h) / 2 + 12, 80, h - 120) + "px";
      }
      if (hint && m.mode === 2 && m.over >= 0)
        hint.setAttribute("aria-label", records[m.over].title);
      // Reduced-motion poses snap to their targets in one pass. A paused
      // movie has a deterministic pose, so neither needs an idle RAF loop.
      if (m.film ? m.playing : m.motion) invalidate();
      else last = 0;
    }
    m.invalidate = invalidate;
    document.addEventListener("visibilitychange", onVisibility);
    invalidate();
    return () => {
      life = false;
      delete m.invalidate;
      document.removeEventListener("visibilitychange", onVisibility);
      onResize.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      c.removeEventListener("pointerdown", start);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", end);
      c.removeEventListener("pointercancel", end);
      c.removeEventListener("pointerleave", leave);
      c.removeEventListener("wheel", wheel);
      c.removeEventListener("webglcontextlost", lost);
      world?.dispose();
      gl.dispose();
    };
  }, [props.model]);
  return (
    <canvas
      className="world"
      aria-hidden={props.model.mode === 3 && !props.model.film && props.model.active < 0}
      ref={ref}
      role="img"
      aria-label={YEAR + " 年影像星轨，可拖动旋转、滚动缩放或点选影像"}
    />
  );
}
