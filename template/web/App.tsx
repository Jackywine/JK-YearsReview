import { YEAR, NAME, TITLE } from "../src/data";
import ThemeSwitch from "./ThemeSwitch";
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  CalendarDays,
  Expand,
  Shrink,
  Play,
  Pause,
  RotateCcw,
  X,
  Move,
  Mouse,
  BookOpen,
  Images,
  Info,
  Minus,
  Plus,
  LocateFixed,
  Volume2,
  VolumeX,
  Scan,
  SquareDashedMousePointer,
  Eye,
  EyeOff,
} from "lucide-react";
import { ViewMark } from "./ViewMark";
import { Mark } from "../src/Mark";
import { notes } from "../src/notes";
import { Scene, createModel } from "./Scene";
import { DayDial, Exposure, fractionAtDay, monthStart } from "./DayDial";
import { days } from "./calendarWorld";
import Calendar3D from "./Calendar3D";
import {
  leads,
  asset,
  pad,
  months,
  volumes,
  records,
  DURATION,
  ratio,
  isIllustration,
} from "../src/records";
import { edition, press, jade, blueprint } from "../src/edition";
import { counts, hues } from "../src/calendar";
import { take, seekMonth, clamp, ease } from "../src/path";
import Library, { flomoLink, type Memo } from "./Library";
const local = (
  window as unknown as {
    __review?: { items: Memo[]; ids: Record<string, number> };
  }
).__review;
const localMonths = local?.items.reduce<number[]>((totals, memo) => {
  const mm = Number(memo.date.slice(5, 7)) - 1;
  totals[mm] += memo.media?.filter((f) => f.kind === "image").length ?? 0;
  return totals;
}, Array(12).fill(0));
const localCount = localMonths?.reduce((sum, count) => sum + count, 0);
const score = (window as Window & { __score?: string }).__score || "./score.m4a";
const views = ["星轨", "星系", "矩阵", "日历"];
const lightByMonth = hues.map((c) => "rgb(" + c + ")");
const CALENDAR = 3;
type CalendarCommand = React.ComponentProps<typeof Calendar3D>["command"];
const pieces = records.length;
const allDays = counts.reduce((sum, n) => sum + Number(n > 0), 0);
const density = Math.sqrt(Math.max(1, ...counts));
const totalNotes = notes.length.toLocaleString("en-US");
const timelineTitle = totalNotes + " 条笔记";
const fadeVolume = (t: number) => ease((DURATION - t) / 1.5);
const originals = records.filter((r) => !isIllustration(r.art[0]));
const pictureCount = (rows: typeof records) => rows.reduce((n, r) => n + r.art.length, 0);
function viewport() {
  const a = window.innerWidth / window.innerHeight;
  return a <= 0.9 ? "portrait" : window.innerHeight < 640 ? "short" : "wide";
}
// Leave room for titles and the date rail, including on a small phone.
function sheetSpec(size: ReturnType<typeof viewport>, photos: boolean) {
  const cols = (image: number, all: number) => (photos ? image : all);
  if (size === "portrait") return { maxColumns: cols(3, 4), capacity: cols(15, 20) };
  if (size === "short") return { maxColumns: cols(6, 7), capacity: cols(18, 21) };
  if (press) return { maxColumns: cols(3, 5), capacity: cols(15, 25) };
  if (jade) return { maxColumns: cols(6, 10), capacity: cols(30, 40) };
  if (blueprint) return { maxColumns: cols(5, 7), capacity: cols(25, 35) };
  return { maxColumns: cols(6, 8), capacity: cols(30, 40) };
}
const fmt = (t: number) => pad(Math.floor(t / 60)) + ":" + pad(Math.floor(t % 60));
function Art({ name, alt }: { name: string; alt: string }) {
  return (
    <span
      className="art"
      style={
        {
          aspectRatio: ratio(name),
          "--print-ratio": ratio(name),
        } as React.CSSProperties
      }
    >
      <img alt={alt} src={asset(name)} draggable={false} />
    </span>
  );
}
function InfoPanel({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    const source = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (source instanceof HTMLElement && source.isConnected)
        source.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className="info"
      aria-label={"关于 " + TITLE}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <button className="icon" onClick={close} aria-label="关闭说明">
          <X />
        </button>
        <Mark />
        <h2>{TITLE}</h2>
        <p>
          {allDays} 天有记录，共 {totalNotes} 条。每个点对应一条笔记。
          {
            {
              original: "星轨顺时针读，星系按季度从内向外展开。",
              press: "纸卷自上而下展开。四圈依次代表四季，从顶部顺时针读。",
              jade: "胶片从左读到右。每对齿孔代表一天，每排对应一个季度。",
              blueprint: "每层对应一个季度。前沿高低表示每天的笔记数，切到星系后每列七天。",
            }[edition]
          }
        </p>
        <p>
          {local ? "点星读原文。" : "点星看日期和当天序号。"}
          {originals.length > 0 && "精选 " + pictureCount(originals) + " 张原图。"}
        </p>
        <div className="guide">
          <span>
            <Move /> 拖动旋转
          </span>
          <span>
            <Mouse /> 滚动或双指缩放
          </span>
          <span>
            <SquareDashedMousePointer /> 点图查看
          </span>
          <span>
            <Scan /> 双击空白复位
          </span>
          <span>← → 切换片段或月份</span>
          <span>空格 播放 / 暂停</span>
          <span>
            <CalendarDays /> 日历 · 点月份展开
          </span>
          <span>＋ − 缩放 · R 复位</span>
          <span>拖动日期柱 · 松开看当天</span>
          <span>点月份 · 看片段或月历</span>
        </div>
        {local && <p className="privateMessage">含私人笔记，请勿分享此页。</p>}
      </section>
    </dialog>
  );
}
export function App() {
  const [m] = useState(createModel);
  const [photos, showPhotos] = useState(originals.length > 0),
    [page, setPage] = useState(0);
  const [size, setSize] = useState<ReturnType<typeof viewport>>(viewport);
  useEffect(() => {
    function resize() {
      setSize(viewport());
    }
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const entries = photos ? originals : records;
  const { maxColumns, capacity } = sheetSpec(size, photos);
  const pages = Math.ceil(entries.length / capacity);
  const sheetNo = Math.min(page, pages - 1);
  const shown = entries.slice(sheetNo * capacity, sheetNo * capacity + capacity);
  // Do not force sparse years into a fixed-width contact sheet.
  const columns = Math.min(
    maxColumns,
    shown.length,
    Math.ceil(Math.sqrt(shown.length * (size === "portrait" ? 0.65 : 1.8))),
  );
  const rows = Math.ceil(shown.length / columns);
  m.album = { ids: shown.map((r) => r.id), cols: columns, rows };
  const [mode, setMode] = useState(0),
    [id, setId] = useState(-1),
    [over, setOver] = useState(-1);
  const [month, setMonth] = useState(-1),
    [slide, setSlide] = useState(0),
    [info, setInfo] = useState(false);
  const [peek, peekDay] = useState(-1);
  const [calendarMonth, setCalendarMonth] = useState(-1);
  const [command, setCommand] = useState<CalendarCommand>({ serial: 0 });
  const [film, setFilm] = useState(false),
    [at, setAt] = useState(0),
    [playing, setPlaying] = useState(false);
  const [lib, setLib] = useState<{
    id: number | null;
    month: number | null;
    album?: boolean;
  } | null>(null);
  const [reduced, setReduced] = useState(!m.motion),
    [fs, setFs] = useState(false),
    [noGL, setNoGL] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [star, setStar] = useState(-1),
    [pinned, pin] = useState(-1);
  const [muted, mute] = useState(false),
    [idle, setIdle] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const playAttempt = useRef(0);
  const pauseClock = useCallback(() => {
    playAttempt.current++;
    m.unlocked = false;
    audio.current?.pause();
  }, [m]);
  const data = records[id];
  const calendar = mode === CALENDAR && !film;
  const calendarVisible = calendar && !data;
  const monthGallery = !!localCount && mode === 2 && !data && !film;
  const art = data?.art[slide];
  const memo = local && art ? local.items[local.ids[art]] : undefined;
  const permalink = memo && flomoLink(memo.url);
  const shot = take(at);
  const current = records[shot.id];
  const ref = useRef<HTMLDivElement>(null);
  const pre = useRef<HTMLElement | null>(null);
  const lightbox = useRef<HTMLDialogElement>(null);
  const returnTime = useRef<number | null>(null);
  const dial = mode < 2 && !data && !film && !noGL;
  const preview = dial ? peek : -1;
  const trace = dial ? (star >= 0 ? star : pinned) : -1;
  const tracking = preview >= 0 ? preview : trace >= 0 ? notes[trace].day : -1;
  const activeMonth = preview >= 0 ? days[preview].month : month;
  m.day = preview;

  m.pin = calendar ? -1 : pinned;
  m.clock = audio.current;
  m.slide = slide;
  m.active = id;
  m.mode = mode;
  m.film = film;
  m.playing = playing;
  m.frozen = !!lib || info || zoomed;
  m.motion = !reduced;
  m.month = film || calendar || id !== -1 ? -1 : activeMonth;
  function calendarAction(action: Omit<CalendarCommand, "serial">) {
    pin(-1);
    if (action.reset) setCalendarMonth(-1);
    else if (action.month !== undefined) setCalendarMonth(action.month);
    setCommand((prev) => ({ ...action, serial: prev.serial + 1 }));
  }
  const access = useCallback(
    (n: number) => {
      pin(local && calendar ? -1 : n);
      if (local && n >= 0) setLib({ id: n, month: null });
    },
    [calendar],
  );
  const remember = useCallback(() => {
    pre.current = document.activeElement as HTMLElement;
  }, []);
  function focusBack() {
    const source = pre.current;
    requestAnimationFrame(() => {
      const key = source?.dataset.art;
      const control =
        source?.isConnected && source !== document.body
          ? source
          : (key && document.querySelector<HTMLElement>('[data-art="' + key + '"]')) ||
            document.querySelector<HTMLElement>(
              m.film ? ".transport button" : ".tabs [aria-pressed=true]",
            );
      control?.focus({ preventScroll: true });
    });
  }
  function reset() {
    peekDay(-1);
    m.restart++;
    m.star = -1;
    setStar(-1);
    pin(-1);
    m.az = m.el = 0;
    m.zoom = 1;
    m.pointer = { x: 4, y: 4, heat: 0 };
    m.over = -1;
    setOver(-1);
    setMonth(-1);
  }
  function recenter() {
    if (calendarVisible) calendarAction({ reset: true });
    else reset();
  }
  function zoomBy(step: number) {
    if (calendarVisible) calendarAction({ zoom: step });
    else m.zoom = clamp(m.zoom * 1.2 ** step, 0.5, 1.85);
  }
  function home(next = mode) {
    returnTime.current = null;
    pauseClock();
    setZoomed(false);
    setId(-1);
    setFilm(false);
    setPlaying(false);
    reset();
    if (next === CALENDAR) {
      m.startAt = 6;
      calendarAction({ reset: true });
    }
    setSlide(0);
    setMode(noGL && next !== CALENDAR ? 2 : next);
  }
  function enterDay(day: number, note?: number) {
    home(CALENDAR);
    calendarAction({ month: days[day].month, day, note });
  }
  const open = useCallback(
    (n: number, sheet = 0) => {
      pauseClock();
      pin(-1);
      setStar(-1);
      m.star = -1;
      if (m.active === -1) {
        remember();
        returnTime.current = m.film ? m.playhead : null;
      }
      peekDay(-1);
      setFilm(false);
      setPlaying(false);
      setZoomed(false);
      setMonth(-1);
      const index = (n + pieces) % pieces;
      setId(index);
      if (m.mode === 2) {
        const orders = photos && !isIllustration(records[index].art[0]) ? originals : records;
        if (orders === records) showPhotos(false);
        setPage(
          Math.floor(
            orders.indexOf(records[index]) / sheetSpec(size, orders === originals).capacity,
          ),
        );
      }
      setSlide(sheet);
      m.over = -1;
      setOver(-1);
    },
    [m, pauseClock, remember, photos, size],
  );
  function close() {
    if (zoomed) {
      setZoomed(false);
      return;
    }
    if (film) home(0);
    else if (returnTime.current !== null) {
      const time = returnTime.current;
      returnTime.current = null;
      setId(-1);
      setSlide(0);
      setFilm(true);
      setPlaying(false);
      seek(time);
    } else {
      setId(-1);
      setSlide(0);
      setMonth(-1);
    }
    focusBack();
  }
  function seek(position: number) {
    const t = clamp(position, 0, DURATION - 0.01);
    m.playhead = t;
    setAt(t);
    if (audio.current) {
      // A browser can defer the initial seek until the media metadata arrives.
      try {
        audio.current.currentTime = t;
        audio.current.volume = fadeVolume(t);
      } catch {
        m.unlocked = false;
      }
    }
  }
  function play() {
    const attempt = ++playAttempt.current;
    const sound = audio.current;
    m.clock = sound;
    m.unlocked = false;
    setPlaying(true);
    if (!sound) return;
    // Stay in the user gesture for mobile playback. The scene can already
    // advance while audio is starting, or if playback is unavailable.
    sound
      .play()
      .then(() => {
        if (attempt !== playAttempt.current || sound.paused) return;
        if (Math.abs(sound.currentTime - m.playhead) > 0.12) sound.currentTime = m.playhead;
        m.unlocked = true;
      })
      .catch(() => {
        if (attempt === playAttempt.current) m.unlocked = false;
      });
  }
  function start(t = 0) {
    if (noGL) return;
    if (!film) remember();
    home(0);
    seek(t);
    setFilm(true);
    play();
  }
  function toggle() {
    if (!film) start(id >= 0 ? seekMonth(data.month) : 0);
    else if (at >= DURATION - 0.01) start();
    else if (playing) {
      pauseClock();
      setPlaying(false);
    } else play();
  }
  function tick(s: number) {
    if (audio.current && s > DURATION - 1.5) {
      try {
        audio.current.volume = fadeVolume(s);
      } catch {
        // Some mobile players reserve volume control for hardware buttons.
      }
    }
    setAt(s);
    if (s >= DURATION) {
      pauseClock();
      setPlaying(false);
      setFilm(false);
      setMode(1);
      reset();
    }
  }
  function selectMonth(i: number) {
    if (film) {
      seek(seekMonth(i));
    } else if (calendar) {
      if (data) close();
      calendarAction({ month: i });
    } else if (monthGallery && localMonths?.[i]) {
      setLib({ id: null, month: i, album: true });
    } else if (leads[i] >= 0) {
      open(leads[i]);
    } else {
      home(CALENDAR);
      calendarAction({ month: i });
    }
  }
  function full() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen().catch(() => setFs(!fs));
    else setFs(!fs);
  }
  function browse(dir: number) {
    if (film) {
      // Skip months without any selected entries during playback.
      for (let step = 1; step <= 12; step++) {
        const next = (current.month + dir * step + 12) % 12;
        if (leads[next] >= 0) {
          selectMonth(next);
          break;
        }
      }
      return;
    }
    if (calendarVisible) {
      calendarAction({ step: dir });
      return;
    }
    if (zoomed) {
      if (!data || data.art.length < 2) return;
      setSlide((s) => (s + dir + data.art.length) % data.art.length);
      return;
    }
    if (mode === 2) {
      const n = entries.findIndex((e) => e.id === id);
      const dest =
        n < 0
          ? dir === 1
            ? sheetNo * capacity
            : sheetNo * capacity + shown.length - 1
          : (n + dir + entries.length) % entries.length;
      open(entries[dest].id);
      return;
    }
    open(id === -1 ? (dir === 1 ? 0 : pieces - 1) : id + dir);
  }
  useEffect(() => {
    const onChange = () => setFs(!!document.fullscreenElement);
    const blur = () => {
      if (document.hidden && m.playing) {
        pauseClock();
        setPlaying(false);
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("visibilitychange", blur);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("visibilitychange", blur);
    };
  }, [m, pauseClock]);
  useEffect(() => {
    if (!film || !playing) {
      setIdle(false);
      return;
    }
    let timer = 0;
    const show = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2350);
    };
    show();
    const events = ["pointermove", "pointerdown", "keydown", "focusin"];
    for (const type of events) window.addEventListener(type, show);
    return () => {
      window.clearTimeout(timer);
      for (const type of events) window.removeEventListener(type, show);
    };
  }, [film, playing]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (lib || info || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented || e.isComposing)
        return;
      const arrow = e.key === "ArrowRight" || e.key === "ArrowLeft";
      if (zoomed) {
        if (arrow) {
          e.preventDefault();
          browse(e.key === "ArrowRight" ? 1 : -1);
        }
        return;
      }
      if (e.key === "Escape") {
        if (film || id >= 0) close();
        else if (pinned >= 0) pin(-1);
        else if (calendarVisible) calendarAction({ back: true });
        else home(0);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        if (
          e.target instanceof HTMLElement &&
          e.target.closest('button,a,[role="slider"],[contenteditable]')
        )
          return;
        e.preventDefault();
        if (!e.repeat) toggle();
      }
      if (e.repeat && !arrow && !["+", "=", "-"].includes(e.key)) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        browse(e.key === "ArrowRight" ? 1 : -1);
      }
      if (e.key === "f") full();
      if (e.key.toLowerCase() === "m") mute((v) => !v);
      if (e.key.toLowerCase() === "r" && !film && !data) recenter();
      if (!film && !data && mode !== 2 && (e.key === "+" || e.key === "=" || e.key === "-")) {
        e.preventDefault();
        zoomBy(e.key === "-" ? -1 : 1);
      }
      if (local && e.key === "/") {
        if (playing) toggle();
        e.preventDefault();
        setLib({ id: null, month: null });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (id >= 0) ref.current?.focus({ preventScroll: true });
  }, [id]);
  useLayoutEffect(() => {
    const d = lightbox.current;
    if (!zoomed || !d) return;
    const source = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (source instanceof HTMLElement && source.isConnected)
        source.focus({ preventScroll: true });
    };
  }, [zoomed]);
  const selected = film
    ? current.month
    : data
      ? data.month
      : calendar
        ? calendarMonth
        : activeMonth;
  const exitLabel = calendar
    ? "返回日历"
    : returnTime.current !== null
      ? "返回暂停画面"
      : "返回总览";
  const logo = (
    <button
      title={TITLE}
      className="brand"
      onClick={() => {
        home(0);
        m.startAt = 0;
      }}
      aria-label="回到年度星轨"
    >
      <Mark />
      <b>
        <strong>{NAME}</strong> <em>{YEAR} review</em>
      </b>
    </button>
  );
  return (
    <main
      style={noGL ? ({ "--reveal": 1 } as React.CSSProperties) : undefined}
      className={
        "app v" +
        mode +
        (id !== -1 ? " detail" : "") +
        (film ? " movie" : "") +
        (fs ? " immersive" : "") +
        (reduced ? " still" : "") +
        (noGL ? " flat" : "") +
        (local ? " personal" : "") +
        (idle && playing ? " idle" : "")
      }
      onDoubleClick={(e) => {
        if (e.target instanceof HTMLCanvasElement && !calendar && !film && id < 0) recenter();
      }}
    >
      <audio ref={audio} muted={muted} src={score} preload="auto" />
      {!noGL ? (
        <Scene
          model={m}
          star={setStar}
          access={access}
          hover={setOver}
          open={open}
          tick={tick}
          pause={toggle}
          error={() => {
            home(2);
            m.bridge = {};
            setNoGL(true);
          }}
        />
      ) : (
        <div
          className="fallback"
          inert={calendarVisible || !!data}
          style={{
            gridTemplateColumns: "repeat(" + columns + ",1fr)",
            gridTemplateRows: "repeat(" + rows + ",minmax(0,1fr))",
          }}
        >
          {shown.map((r) => (
            <button data-art={r.id} onClick={() => open(r.id)} key={r.id}>
              <Art name={r.art[0]} alt={r.title} />
              <small>
                {r.date}{" "}
                {isIllustration(r.art[0]) ? "排印" : r.art.length > 1 ? "×" + r.art.length : ""}
              </small>
            </button>
          ))}
        </div>
      )}
      {calendar && (
        <div className="calendarStage" inert={!calendarVisible || !!lib || info}>
          <Calendar3D
            bridge={m.bridge}
            privateMode={!!local}
            selected={pinned}
            origins={local?.ids}
            reduced={reduced}
            blocked={!calendarVisible || !!lib || info}
            command={command}
            onMonth={setCalendarMonth}
            onStar={access}
            onArt={open}
          />
        </div>
      )}
      <div className="edge" />
      {film && shot.p.seal > 0.91 && (
        <div className="signatureEnd" style={{ opacity: ease((shot.p.seal - 0.91) / 0.09) }}>
          <Mark />
        </div>
      )}
      <div
        id="pinned"
        className={pinned >= 0 && preview < 0 && !film && !data && !calendar ? "pin" : ""}
      />
      <div id="tracker" className={star >= 0 && !film && !data && !calendar ? "hot" : ""}>
        {star >= 0 && <span>{notes[star].date}</span>}
      </div>
      {pinned >= 0 && !calendar && !film && !data && preview < 0 && (
        <div className="noteDate">
          <button
            aria-label={local ? "重读原始笔记" : "打开当天日历"}
            onClick={() =>
              local ? setLib({ id: pinned, month: null }) : enterDay(notes[pinned].day, pinned)
            }
          >
            <b aria-live="polite">
              {YEAR}.{notes[pinned].date}
            </b>
            <i />
            {pad(notes[pinned].index + 1)} / {pad(notes[pinned].count)}
            {local ? <BookOpen size={15} /> : <CalendarDays size={16} />}
          </button>
          <button aria-label="取消选中" onClick={() => pin(-1)}>
            <X size={14} />
          </button>
        </div>
      )}
      <header className="mast">
        {logo}
        {!film && !data && (
          <nav className="tabs" aria-label="切换空间视角">
            {views.map((v, i) => {
              if (noGL && i < 2) return null;
              return (
                <button
                  key={v}
                  aria-label={v}
                  title={v}
                  aria-pressed={i === mode}
                  onClick={() => home(i)}
                >
                  <ViewMark kind={i} />
                  <span>{v}</span>
                </button>
              );
            })}
          </nav>
        )}
        <aside>
          {local && !film && !data && (
            <button
              className="review"
              aria-label={monthGallery ? "按月浏览全部 " + localCount + " 张原图" : "原始笔记"}
              title={monthGallery ? "按月浏览全部 " + localCount + " 张原图" : "原始笔记"}
              onClick={() => setLib({ id: null, month: null, album: monthGallery })}
            >
              {monthGallery ? <Images size={16} /> : <BookOpen size={16} />}
              <span>{monthGallery ? "图库 " + localCount : "原始笔记"}</span>
            </button>
          )}
          {data || film ? (
            <button className="icon exit" onClick={close} title={exitLabel} aria-label={exitLabel}>
              <X />
            </button>
          ) : (
            <>
              <ThemeSwitch />
              <button
                className="icon extra"
                title={reduced ? "开启动效" : "减少动效"}
                aria-pressed={reduced}
                aria-label={reduced ? "开启动效" : "减少动效"}
                onClick={() => setReduced(!reduced)}
              >
                {reduced ? <EyeOff /> : <Eye />}
              </button>
              <button
                className="icon"
                title={"关于 " + TITLE}
                aria-label={"关于 " + TITLE}
                onClick={() => setInfo(true)}
              >
                <Info />
              </button>
              <button
                className="icon fs"
                title={fs ? "退出全屏" : "全屏"}
                aria-label={fs ? "退出全屏" : "全屏"}
                onClick={full}
              >
                {fs ? <Shrink /> : <Expand />}
              </button>
            </>
          )}
        </aside>
      </header>
      <div
        aria-hidden={data || (mode !== 0 && !film) || !!noGL ? true : undefined}
        className={
          "intro" +
          ((!data && !film && mode === 0 && !noGL && preview < 0) || (film && shot.title > 0)
            ? " on"
            : "")
        }
        style={film ? { opacity: shot.title } : undefined}
      >
        <h1 aria-label={String(YEAR)}>
          {press ? (
            <>
              <span>{String(YEAR).slice(0, 2)}</span>
              <span>{String(YEAR).slice(2)}</span>
            </>
          ) : (
            YEAR
          )}
        </h1>
        <div className="sub">{timelineTitle}</div>
        {film && <div className="dates">01.01 — 12.31</div>}
      </div>
      {preview >= 0 && <Exposure day={preview} />}
      <div id="anchor" className={over >= 0 && !data && !film && !calendar ? "on" : ""}>
        {over >= 0 && (
          <>
            <b>{records[over].date}</b>
            {records[over].title !== records[over].date && <span>{records[over].title}</span>}
            <ArrowUpRight size={13} />
          </>
        )}
      </div>
      {mode === 2 && !data && !film && !noGL && (
        <div
          className="indexGrid"
          style={{
            gridTemplateRows: "repeat(" + rows + ",1fr)",
            gridTemplateColumns: "repeat(" + columns + ",1fr)",
          }}
          onPointerMove={(e) => {
            m.pointer = {
              x: (e.clientX / window.innerWidth) * 2 - 1,
              y: 1 - (e.clientY / window.innerHeight) * 2,
              heat: 1,
            };
          }}
          onPointerLeave={() => {
            m.pointer.heat = 0;
          }}
        >
          {shown.map((r) => (
            <button
              key={r.id}
              data-art={r.id}
              aria-label={r.date + " " + r.title + (isIllustration(r.art[0]) ? " 排印" : " 原图")}
              onClick={() => open(r.id)}
              onPointerEnter={() => {
                m.over = r.id;
                setOver(r.id);
              }}
              onFocus={() => {
                m.over = r.id;
                setOver(r.id);
              }}
              onBlur={() => {
                m.over = -1;
                setOver(-1);
              }}
              onPointerLeave={() => {
                m.over = -1;
                setOver(-1);
              }}
            >
              <span>
                {r.date}
                {!photos && originals.length > 0 && originals.length < pieces && (
                  <small className={isIllustration(r.art[0]) ? "drawn" : "original"}>
                    {isIllustration(r.art[0]) ? "排印" : "原图"}
                  </small>
                )}
                {r.art.length > 1 && <small> ×{r.art.length}</small>}
              </span>
            </button>
          ))}
        </div>
      )}
      {data && (
        <div className="reader" ref={ref} tabIndex={-1} role="region" aria-label={data.title}>
          {(mode === 2 ? entries.length : pieces) > 1 && (
            <>
              <button className="flip left" onClick={() => browse(-1)} aria-label="上个片段">
                <ChevronLeft />
              </button>
              <button className="flip right" onClick={() => browse(1)} aria-label="下个片段">
                <ChevronRight />
              </button>
            </>
          )}
          <button
            className={"hit" + (noGL ? " show" : "")}
            aria-label="放大作品"
            aria-description={data.idea || data.date}
            onClick={() => setZoomed(true)}
            style={
              {
                "--aspect": ratio(art),
                aspectRatio: ratio(art),
                width: "min(62vw," + 53.5 * ratio(art) + "dvh)",
              } as React.CSSProperties
            }
          >
            {noGL && <Art name={art} alt={data.title} />}
            {!isIllustration(art) && (
              <i>
                <Expand size={16} />
              </i>
            )}
          </button>
          <div className="caption" aria-live="polite" key={data.id}>
            <div className="tagline">
              {isIllustration(art) ? (
                <button
                  className="daily-link"
                  onClick={() => enterDay(monthStart[data.month] + Number(data.date.slice(3)) - 1)}
                >
                  <CalendarDays size={14} /> 当天日历
                  <ArrowUpRight size={14} />
                </button>
              ) : (
                <>
                  <span>
                    {YEAR}.{data.date}
                  </span>
                  <b>flomo 原图</b>
                </>
              )}
              {data.art.length > 1 && (
                <div className="sheets">
                  <button
                    aria-label="上一张图"
                    onClick={() => setSlide((slide + data.art.length - 1) % data.art.length)}
                  >
                    <ChevronLeft />
                  </button>
                  <span>
                    {pad(slide + 1)} / {pad(data.art.length)}
                  </span>
                  <button
                    aria-label="下一张图"
                    onClick={() => setSlide((slide + 1) % data.art.length)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
            </div>
            {!isIllustration(art) && data.idea && <div className="idea">{data.idea}</div>}
            <div className="supplement">
              {memo && (
                <div className="backlink">
                  <button onClick={() => setLib({ id: memo.id, month: null })}>
                    <BookOpen size={14} /> 原笔记
                  </button>
                  {permalink && (
                    <a href={permalink} target="_blank" rel="noopener noreferrer">
                      在 flomo 打开 <ArrowUpRight size={14} />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {film && (
        <>
          <div className="outro" style={{ opacity: shot.end }}>
            {YEAR}.01.01 — {YEAR}.12.31
          </div>
          {!current.isPrint && (
            <div className="filmcap" style={{ opacity: shot.alpha }}>
              <span>
                {YEAR}.{current.date}
              </span>
            </div>
          )}
          {!playing && shot.alpha > 0 && (
            <button className="hold" onClick={() => open(shot.id)}>
              {current.title} <ArrowUpRight size={16} />
            </button>
          )}
        </>
      )}
      {!film && !data && (
        <div className="footnote">
          {!noGL && (
            <button className="go" title="一镜到底" aria-label="一镜到底" onClick={() => start()}>
              <span>
                <Play size={14} fill="currentColor" />
              </span>
              <b className="playtext">一镜到底</b>
              <em>{fmt(DURATION)}</em>
            </button>
          )}
          <div className="tools">
            {mode === 2 && (pages > 1 || (originals.length > 0 && originals.length < pieces)) && (
              <div className="albumTools">
                {pages > 1 && (
                  <section className="pageTool">
                    <button
                      aria-label="上一页"
                      onClick={() => setPage((sheetNo + pages - 1) % pages)}
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <span aria-live="polite">
                      {sheetNo + 1}/{pages}
                    </span>
                    <button aria-label="下一页" onClick={() => setPage((sheetNo + 1) % pages)}>
                      <ChevronRight size={15} />
                    </button>
                  </section>
                )}
                {originals.length > 0 &&
                  originals.length < pieces &&
                  [true, false].map((only) => (
                    <button
                      type="button"
                      key={String(only)}
                      aria-pressed={photos === only}
                      aria-label={only ? "只看 flomo 原图" : "全部图片，包含排印"}
                      onClick={() => {
                        setPage(0);
                        showPhotos(only);
                        m.over = -1;
                        setOver(-1);
                      }}
                    >
                      {only ? "原图" : "全部"}
                      <small>{pictureCount(only ? originals : records)}</small>
                    </button>
                  ))}
                <i />
              </div>
            )}
            {mode !== 2 && (
              <>
                <button className="icon" aria-label="缩小" title="缩小" onClick={() => zoomBy(-1)}>
                  <Minus />
                </button>
                <button className="icon center" aria-label="复位" title="复位" onClick={recenter}>
                  <LocateFixed />
                </button>
                <button className="icon" aria-label="放大" title="放大" onClick={() => zoomBy(1)}>
                  <Plus />
                </button>
                {!noGL && <i />}
              </>
            )}
            {!noGL && (
              <button
                className="icon"
                aria-label={muted ? "开启配乐" : "静音"}
                title={muted ? "开启配乐" : "静音"}
                onClick={() => mute(!muted)}
              >
                {muted ? <VolumeX /> : <Volume2 />}
              </button>
            )}
          </div>
        </div>
      )}
      {film ? (
        <div className="transport">
          <button aria-label={playing ? "暂停" : "继续播放"} onClick={toggle}>
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          <span>{fmt(at)}</span>
          <input
            type="range"
            aria-label="播放进度"
            min="0"
            max={DURATION - 0.01}
            step=".01"
            value={at}
            onChange={(e) => seek(+e.target.value)}
            style={{
              background:
                "linear-gradient(90deg,var(--progress-fill, #c0e2ff) " +
                (at / DURATION) * 100 +
                "%,var(--progress-bed, #464752) 0%)",
            }}
          />
          <span>{fmt(DURATION)}</span>
          <button
            aria-label={muted ? "开启配乐" : "静音"}
            title={muted ? "开启配乐" : "静音"}
            onClick={() => mute(!muted)}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button aria-label="从头播放" onClick={() => start()}>
            <RotateCcw />
          </button>
        </div>
      ) : (
        <div
          className={"rail" + (dial ? " scrubbable" : "") + (preview >= 0 ? " scanning" : "")}
          onPointerLeave={() => setMonth(-1)}
        >
          {months.map((name, i) => {
            const hint =
              monthGallery && localMonths?.[i]
                ? localMonths[i] + " 张原图"
                : volumes[i] + " 条记录";
            return (
              <button
                key={name}
                style={{ "--tint": lightByMonth[i] } as React.CSSProperties}
                aria-label={name + " · " + hint}
                aria-current={selected === i ? "date" : undefined}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") {
                    setMonth(i);
                  }
                }}
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible")) setMonth(i);
                }}
                onBlur={() => setMonth(-1)}
                onClick={() => {
                  setMonth(-1);
                  selectMonth(i);
                }}
              >
                <div className="sticks">
                  {counts.slice(monthStart[i], monthStart[i + 1]).map((n, j) => (
                    <i
                      key={j}
                      className={tracking === monthStart[i] + j ? "lit" : undefined}
                      style={{
                        height: n ? 4 + (24 * Math.sqrt(n)) / density : 1,
                        opacity: n ? 0.41 + (0.54 * Math.sqrt(n)) / density : 0.2,
                      }}
                    />
                  ))}
                </div>
                <span>{pad(i + 1)}</span>
                {month === i && preview < 0 && <div className="tip">{hint}</div>}
              </button>
            );
          })}
          {dial && (
            <DayDial
              preview={preview}
              onDay={(d) => {
                if (d >= 0) setMonth(-1);
                peekDay(d);
              }}
              enter={enterDay}
            />
          )}
          {tracking >= 0 && (
            <i
              className="needle"
              style={{
                left: fractionAtDay(tracking) * 100 + "%",
                color: lightByMonth[days[tracking].month],
              }}
            />
          )}
        </div>
      )}
      {zoomed && data && (
        <dialog
          className="lightbox"
          ref={lightbox}
          onCancel={() => setZoomed(false)}
          aria-label={data.title}
          onClick={() => setZoomed(false)}
        >
          <button className="icon exit" aria-label="关闭大图">
            <X />
          </button>
          <div
            style={
              {
                width: "min(94vw," + 86 * ratio(art) + "dvh)",
              } as React.CSSProperties
            }
          >
            <Art name={art} alt={data.title} />
          </div>
          {data.art.length > 1 && (
            <div className="sheets" onClick={(e) => e.stopPropagation()}>
              <button aria-label="上一张大图" onClick={() => browse(-1)}>
                <ChevronLeft />
              </button>
              <span>
                {pad(slide + 1)} / {pad(data.art.length)}
              </span>
              <button aria-label="下一张大图" onClick={() => browse(1)}>
                <ChevronRight />
              </button>
            </div>
          )}
        </dialog>
      )}
      {info && <InfoPanel close={() => setInfo(false)} />}
      {local && lib && (
        <Library
          items={local.items}
          initialId={lib.id}
          initialAlbum={lib.album}
          initialMonth={lib.month}
          onClose={() => setLib(null)}
        />
      )}
    </main>
  );
}
