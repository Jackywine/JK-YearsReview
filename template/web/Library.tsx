import { YEAR } from "../src/data";
import * as React from "react";
import { createPortal, flushSync } from "react-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Files,
  Copy,
  Grid3X3,
  Images,
  List,
  Paperclip,
  Search,
  SearchX,
  Shuffle,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import NoteAtlas from "./NoteAtlas";
import "./library.css";

type Attachment = { src: string; kind: "image" | "audio" | "video" };
type Run = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
  mark?: boolean;
};
export type Memo = {
  id: number;
  date: string;
  text: string;
  url: string;
  files: number;
  media?: Attachment[];
  rich?: Run[];
};

type Props = {
  items: Memo[];
  initialId: number | null;
  initialMonth: number | null;
  initialAlbum?: boolean;
  onClose: () => void;
};

// Only UI state lives here. Closing the library discards both the return path
// and reading positions, without writing searches or memo IDs to browser history.
type Place = "list" | "reader" | "album" | "atlas";
type Bookmark = {
  place: Place;
  id: number | null;
  query: string;
  month: number;
  albumMonth: number;
  photo?: string;
  date?: string;
  note?: number;
  top: number;
  listTop: number;
  railTop: number;
  articleTop: number;
};

const months = Array.from({ length: 12 }, (_, i) => i);
const monthOf = (memo: Memo) => Number(memo.date.slice(5, 7)) - 1;
const rowHeight = 84;
const pad = (n: number) => String(n).padStart(2, "0");
const mobile = () => window.matchMedia("(max-width: 720px)").matches;

// A note's body is untrusted plain text. Only the separate flomo field can become a link.
export function flomoLink(raw: string) {
  return /^https:\/\/(?:(?:v|www)\.)?flomoapp\.com\/mine\/\?memo_id=[A-Za-z0-9_=-]{1,128}$/.test(
    raw,
  )
    ? raw
    : undefined;
}

function CopyOriginal({ text }: { text: string }) {
  const [feedback, setFeedback] = React.useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("已复制");
    } catch {
      // file:// or an embedded webview may deny clipboard writes. Keep the
      // original text selected so a keyboard or touch copy still works.
      const body = document.querySelector(".al-body");
      const selection = window.getSelection();
      if (!body || !selection) {
        setFeedback("请手动复制");
        return;
      }
      const range = document.createRange();
      range.selectNodeContents(body);
      selection.removeAllRanges();
      selection.addRange(range);
      setFeedback("已选中，请复制");
    }
  };
  return (
    <button onClick={copy} className="al-copy-original" title="复制原文，在 flomo 中搜索">
      <Copy size={15} />
      <span aria-live="polite">{feedback || "复制原文"}</span>
    </button>
  );
}

function synopsis(memo: Memo, terms: string[]) {
  const value = memo.text.trim();
  if (!value) return memo.files ? "仅附件" : "空白笔记";
  const start = terms[0] ? Math.max(0, value.toLowerCase().indexOf(terms[0]) - 14) : 0;
  return (start ? "…" : "") + value.slice(start, start + 128).replace(/\s+/g, " ");
}

function highlight(text: string, terms: string[]) {
  if (!terms.length) return text;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text
    .split(new RegExp("(" + escaped.join("|") + ")", "ig"))
    .map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s));
}

function bodyText(text: string, terms: string[]) {
  return text.split(/(#[^\s#<>。！？、；，：,!?]+)/gu).map((part, i) =>
    i % 2 ? (
      <span className="al-tag" key={i}>
        {highlight(part, terms)}
      </span>
    ) : (
      <React.Fragment key={i}>{highlight(part, terms)}</React.Fragment>
    ),
  );
}

function MemoText({ memo, terms }: { memo: Memo; terms: string[] }) {
  const { rich, text } = memo;
  if (!text.trim()) return memo.files ? null : <span className="al-blank">这条笔记没有正文。</span>;
  if (
    !Array.isArray(rich) ||
    !rich.every((run) => typeof run?.text === "string") ||
    rich.map((run) => run.text).join("") !== text
  )
    return bodyText(text, terms);
  return rich.map((run, i) => {
    let part: React.ReactNode = bodyText(run.text, terms);
    if (run.bold) part = <strong>{part}</strong>;
    if (run.italic) part = <em>{part}</em>;
    if (run.underline) part = <u>{part}</u>;
    if (run.strike) part = <s>{part}</s>;
    if (run.mark) part = <mark className="al-ink">{part}</mark>;
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

// Resolve against the page URL, never against an imported HTML document's base tag.
function localMedia(media: Attachment[] | undefined): Attachment[] {
  if (!Array.isArray(media)) return [];
  const here = window.location;
  if (
    here.protocol === "file:"
      ? here.hostname !== ""
      : !/^https?:$/.test(here.protocol) ||
        !["localhost", "127.0.0.1", "[::1]"].includes(here.hostname)
  )
    return [];
  return media
    .filter((file) => {
      if (typeof file?.src !== "string" || !file.src.startsWith("media/")) return false;
      const name = file.src.slice(6);
      switch (file.kind) {
        case "image":
          return /^\d+\.(?:jpe?g|png|gif|webp|avif)$/i.test(name);
        case "audio":
          return /^\d+\.(?:m4a|mp3|aac|ogg|wav|flac)$/i.test(name);
        case "video":
          return /^\d+\.(?:mp4|mov|webm|m4v)$/i.test(name);
        default:
          return false;
      }
    })
    .map(({ src, kind }) => ({ src: new URL(src, here.href).href, kind }));
}

function Gallery({
  images,
  start,
  close,
  sourceMemo,
  dateAt,
}: {
  images: Attachment[];
  start: number;
  close: (at: number) => void;
  sourceMemo?: (at: number) => void;
  dateAt?: (at: number) => string;
}) {
  const modal = React.useRef<HTMLDialogElement>(null);
  const viewport = React.useRef<HTMLDivElement>(null);
  const [at, setAt] = React.useState(start);
  const [zoom, setZoom] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const move = (offset: number) => {
    if (images.length < 2) return;
    setAt((i) => (i + offset + images.length) % images.length);
    setZoom(false);
    setFailed(false);
  };
  React.useLayoutEffect(() => {
    const el = modal.current!;
    const previous = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  React.useLayoutEffect(() => {
    const pane = viewport.current!;
    pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2;
    pane.scrollTop = 0;
  }, [at, zoom]);
  return (
    <dialog
      ref={modal}
      className="al-gallery"
      aria-label="查看大图"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close(at);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          if (!e.repeat) close(at);
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <div className="al-photo-tools">
        <button aria-label="关闭大图" onClick={() => close(at)}>
          <X size={20} />
        </button>
        <span aria-live="polite">
          {dateAt && <time>{dateAt(at)} · </time>}
          {at + 1} / {images.length}
        </span>
        <button
          aria-label={zoom ? "适应屏幕" : "放大图片"}
          disabled={failed}
          onClick={() => setZoom(!zoom)}
        >
          {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
        </button>
      </div>
      <div
        className="al-photo-pane"
        data-zoom={zoom}
        ref={viewport}
        onClick={(e) => {
          if (e.target === e.currentTarget) close(at);
        }}
      >
        {failed ? (
          <span className="al-blank">图片无法显示，请回到 flomo 查看。</span>
        ) : (
          <img
            key={at}
            src={images[at]!.src}
            alt={"图片 " + (at + 1)}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            onClick={() => setZoom(!zoom)}
          />
        )}
      </div>
      {(images.length > 1 || sourceMemo) && (
        <div className="al-photo-nav">
          <button aria-label="上一张" disabled={images.length === 1} onClick={() => move(-1)}>
            <ChevronLeft size={21} />
          </button>
          {sourceMemo && (
            <button className="al-origin" onClick={() => sourceMemo(at)}>
              <BookOpen size={16} /> 查看原笔记
            </button>
          )}
          <button aria-label="下一张" disabled={images.length === 1} onClick={() => move(1)}>
            <ChevronRight size={21} />
          </button>
        </div>
      )}
    </dialog>
  );
}

function Attachments({ memo }: { memo: Memo }) {
  const media = React.useMemo(() => localMedia(memo.media), [memo.media]);
  const images = media.filter((f) => f.kind === "image");
  const players = media.filter((f) => f.kind !== "image");
  const [photo, setPhoto] = React.useState<number | null>(null);
  const thumbnails = React.useRef<HTMLDivElement>(null);
  const [failed, setFailed] = React.useState<string[]>([]);
  const missing = memo.files - media.length;
  const fail = (src: string) => setFailed((old) => [...old, src]);
  if (!memo.files && !media.length) return null;
  return (
    <div className="al-files">
      {images.length > 0 && (
        <div className="al-photos" data-count={images.length} ref={thumbnails}>
          {images.map(({ src }, i) => (
            <button
              key={i}
              data-photo-index={i}
              aria-label={"查看图片 " + (i + 1)}
              disabled={failed.includes(src)}
              onClick={() => setPhoto(i)}
            >
              {failed.includes(src) ? (
                "图片无法显示"
              ) : (
                <img
                  alt={"图片 " + (i + 1)}
                  src={src}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => fail(src)}
                />
              )}
            </button>
          ))}
        </div>
      )}
      {players.map(({ src, kind }, i) =>
        failed.includes(src) ? (
          <span className="al-blank" key={i}>
            此浏览器无法播放，请回到 flomo 查看。
          </span>
        ) : kind === "audio" ? (
          <audio
            key={i}
            src={src}
            controls
            preload="none"
            aria-label={"语音 " + (i + 1)}
            onError={() => fail(src)}
          />
        ) : (
          <video
            key={i}
            src={src}
            controls
            playsInline
            preload="metadata"
            aria-label={"视频 " + (i + 1)}
            onError={() => fail(src)}
          />
        ),
      )}
      {missing > 0 && (
        <div className="al-blank">导出包中缺少 {missing} 个附件，请回到 flomo 查看。</div>
      )}
      {photo !== null && (
        <Gallery
          images={images}
          start={photo}
          close={(index) => {
            flushSync(() => setPhoto(null));
            const button = thumbnails.current?.querySelector<HTMLButtonElement>(
              '[data-photo-index="' + index + '"]:enabled',
            );
            button?.focus({ preventScroll: true });
            button?.scrollIntoView({ block: "nearest" });
          }}
        />
      )}
    </div>
  );
}

export default function Library({
  items,
  initialId,
  initialMonth,
  initialAlbum = false,
  onClose,
}: Props) {
  const modal = React.useRef<HTMLDialogElement>(null);
  const search = React.useRef<HTMLInputElement>(null);
  const timeline = React.useRef<HTMLDivElement>(null);
  const article = React.useRef<HTMLElement>(null);
  const uid = React.useId();
  const [reading, setReading] = React.useState(initialId !== null);
  const [atlas, setAtlas] = React.useState(false);
  const [album, setAlbum] = React.useState(initialAlbum);
  const [albumMonth, setAlbumMonth] = React.useState(
    initialAlbum && initialMonth !== null && months.includes(initialMonth) ? initialMonth : -1,
  );
  const [returnTo, setReturnTo] = React.useState("");
  const [atlasDate, setAtlasDate] = React.useState("");
  const [atlasNote, setAtlasNote] = React.useState<number | null>(null);
  const [trail, setTrail] = React.useState<Bookmark[]>([]);
  const positions = React.useRef(new Map<number, number>());
  const [month, setMonth] = React.useState(() => {
    const start = items.find((m) => m.id === initialId);
    return initialMonth !== null &&
      months.includes(initialMonth) &&
      (!start || monthOf(start) === initialMonth)
      ? initialMonth
      : -1;
  });
  const [query, setQuery] = React.useState("");
  const [selectedId, setSelectedId] = React.useState(initialId);
  const [viewport, setViewport] = React.useState({ top: 0, height: 900 });
  const data = React.useMemo(() => {
    const ordered = [...items].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    const counts = months.map(() => 0);
    const index = ordered.map((m) => {
      const mm = monthOf(m);
      counts[mm] = (counts[mm] ?? 0) + 1;
      return { m, mm, content: (m.date + " " + m.text).toLowerCase() };
    });
    return { counts, index };
  }, [items]);
  // This component only mounts in the local reader. Never inspect the public
  // artwork registry or resolve an image against a URL from the note body.
  const originals = React.useMemo(
    () =>
      data.index.flatMap(({ m, mm }) =>
        localMedia(m.media)
          .filter((file) => file.kind === "image")
          .map((file, position) => ({
            ...file,
            m,
            mm,
            position,
            key: m.id + "-" + position,
          })),
      ),
    [data],
  );
  const terms = React.useMemo(
    () => query.trim().toLowerCase().split(/\s+/).filter(Boolean),
    [query],
  );
  const matches = React.useMemo(
    () =>
      data.index.filter(
        ({ mm, content }) =>
          (month === -1 || mm === month) && terms.every((t) => content.includes(t)),
      ),
    [data, month, terms],
  );
  const index = Math.max(
    0,
    matches.findIndex(({ m }) => m.id === selectedId),
  );
  const current = matches[index]?.m;
  const href = current && flomoLink(current.url);
  const first = Math.max(0, Math.floor(viewport.top / rowHeight) - 4);
  const end = Math.min(matches.length, Math.ceil((viewport.top + viewport.height) / rowHeight) + 4);

  const place: Place = album ? "album" : atlas ? "atlas" : reading && current ? "reader" : "list";
  const previous = trail.at(-1);
  const origin =
    place === "reader" && (previous?.place === "album" || previous?.place === "atlas")
      ? previous.place
      : null;
  const backLabel = origin === "album" ? "返回原图" : origin === "atlas" ? "返回年历" : "返回列表";
  const find = (selector: string) => modal.current?.querySelector<HTMLElement>(selector);
  const remember = (extra: Partial<Bookmark> = {}) => {
    const mark: Bookmark = {
      place,
      id: selectedId,
      query,
      month,
      albumMonth,
      top: find(album ? ".al-album-scroll" : ".na-scroll")?.scrollTop ?? 0,
      listTop: timeline.current?.scrollTop ?? 0,
      railTop: find(".na-rail")?.scrollTop ?? 0,
      articleTop: article.current?.scrollTop ?? 0,
      ...extra,
    };
    setTrail((path) => [...path, mark]);
  };

  const restore = (mark: Bookmark) => {
    flushSync(() => {
      setTrail(trail.slice(0, trail.indexOf(mark)));
      setQuery(mark.query);
      setMonth(mark.month);
      setSelectedId(mark.id);
      setReading(mark.place === "reader");
      setAlbum(mark.place === "album");
      setAtlas(mark.place === "atlas");
      setAlbumMonth(mark.albumMonth);
      setReturnTo(mark.photo ?? "");
      setAtlasDate(mark.date ?? "");
      setAtlasNote(mark.note ?? null);
    });
    // Restore the scroll containers after the selected panel has mounted.
    // Gallery navigation can move beyond the original page of thumbnails.
    if (mark.place === "album" || mark.place === "atlas") {
      const panel = find(mark.place === "album" ? ".al-album-scroll" : ".na-scroll");
      const rail = find(".na-rail");
      if (panel) panel.scrollTop = mark.top;
      if (rail) rail.scrollTop = mark.railTop;
      const focus =
        mark.place === "album"
          ? find('[data-original][aria-current="true"]')
          : (find('.na-rail [data-current="true"]') ?? find('.na-cell[aria-current="date"]'));
      focus?.focus({ preventScroll: true });
      focus?.scrollIntoView({ block: "nearest", inline: "nearest" });
      return;
    }
    const list = timeline.current,
      pane = article.current;
    if (list) list.scrollTop = mark.listTop;
    if (pane && mark.place === "reader") pane.scrollTop = mark.articleTop;
    (mark.place === "reader" ? pane : list)?.focus({ preventScroll: true });
  };
  const back = () => (previous ? restore(previous) : onClose());
  const showList = (action: "list" | "search" | "clear" | "reset" = "list") => {
    const first = trail.find((step) => step.place === "list" || step.place === "reader");
    const clear = action === "clear" || action === "reset";
    flushSync(() => {
      setTrail([]);
      setReading(false);
      setAtlas(false);
      setAlbum(false);
      if (first) {
        setQuery(first.query);
        setMonth(first.month);
        setSelectedId(first.id);
      }
      if (clear) {
        setQuery("");
        setSelectedId(null);
        if (action === "reset") setMonth(-1);
      }
    });
    if (first?.place === "list" && !clear && timeline.current)
      timeline.current.scrollTop = first.listTop;
    (action === "list" ? timeline : search).current?.focus({ preventScroll: true });
  };
  const showPanel = (next: "album" | "atlas") => {
    if (origin === next || place === next) {
      if (place === next && previous?.place === "reader") restore(previous);
      else showList();
      return;
    }
    flushSync(() => {
      if (place === "reader" || place === "list") remember();
      setAlbum(next === "album");
      setAtlas(next === "atlas");
      if (next === "album") {
        setReturnTo("");
        setAlbumMonth(month);
      } else {
        setAtlasDate(
          current?.date.slice(0, 10) || YEAR + "-" + pad(Math.max(0, month) + 1) + "-01",
        );
        setAtlasNote(current?.id ?? null);
      }
    });
    if (next === "album") find('[data-original][tabindex="0"]')?.focus({ preventScroll: true });
  };
  const switcher = (panel: "album" | "atlas") => {
    const reader = place === panel && previous?.place === "reader";
    const list = !reader && (place === panel || origin === panel);
    const photos = panel === "album";
    const Icon = reader ? BookOpen : list ? List : photos ? Images : Grid3X3;
    return (
      <button
        className={photos ? "al-switch al-originals" : "al-switch"}
        aria-label={
          reader ? "返回原文" : list ? "返回笔记列表" : photos ? "按月浏览原图" : "打开全年年历"
        }
        onClick={() => showPanel(panel)}
      >
        <Icon size={16} />
        {reader ? "原文" : list ? "列表" : photos ? "原图" : "年历"}
      </button>
    );
  };
  const choose = (i: number, open = true) => {
    const match = matches[i];
    if (!match) return;
    if (!open) {
      setSelectedId(match.m.id);
      return;
    }
    // Mobile hides the timeline in reading mode. Move focus in the same event.
    flushSync(() => {
      if (place === "list") remember({ id: match.m.id });
      setSelectedId(match.m.id);
      setReading(true);
    });
    article.current?.focus({ preventScroll: true });
  };
  const shuffle = () => {
    if (matches.length > 1)
      choose((index + 1 + Math.floor(Math.random() * (matches.length - 1))) % matches.length);
  };
  const openOriginal = (photo: Original) => {
    const inView = matches.some(({ m }) => m.id === photo.m.id);
    flushSync(() => {
      remember({ photo: photo.key });
      if (!inView) {
        setQuery("");
        setMonth(albumMonth);
      }
      setAlbum(false);
      setSelectedId(photo.m.id);
      setReading(true);
      setReturnTo(photo.key);
    });
    const thumb = article.current?.querySelector<HTMLButtonElement>(
      '[data-photo-index="' + photo.position + '"]',
    );
    (thumb || article.current)?.focus({ preventScroll: true });
    thumb?.scrollIntoView({ block: "center", inline: "nearest" });
  };
  const openFromAtlas = (memo: Memo) => {
    flushSync(() => {
      remember({ date: memo.date.slice(0, 10), note: memo.id });
      setQuery("");
      setMonth(-1);
      setSelectedId(memo.id);
      setReading(true);
      setAtlas(false);
    });
    article.current?.focus({ preventScroll: true });
  };

  React.useLayoutEffect(() => {
    const el = modal.current!;
    const previous = document.activeElement;
    el.showModal();
    const list = timeline.current!;
    const sync = () => {
      if (list.clientHeight) setViewport({ top: list.scrollTop, height: list.clientHeight });
    };
    const resize = new ResizeObserver(sync);
    resize.observe(list);
    if (initialAlbum) el.querySelector<HTMLElement>('[data-original][tabindex="0"]')?.focus();
    else if (initialId !== null && article.current) article.current.focus();
    else if (mobile()) list.focus();
    else search.current?.focus();
    return () => {
      resize.disconnect();
      el.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [initialId, initialAlbum]);

  React.useLayoutEffect(() => {
    const list = timeline.current!;
    const h = list.clientHeight;
    if (!h) return;
    const y = index * rowHeight;
    if (y < list.scrollTop || y + rowHeight > list.scrollTop + h)
      list.scrollTop = y - (h - rowHeight) / 2;
    setViewport({ top: list.scrollTop, height: h });
  }, [index, matches, reading, viewport.height, atlas, album]);

  React.useLayoutEffect(() => {
    if (article.current && current && !atlas && !album && (reading || !mobile())) {
      article.current.scrollTop = positions.current.get(current.id) ?? 0;
    }
  }, [current, reading, atlas, album]);
  React.useEffect(() => {
    const observer = new ResizeObserver(() => {
      const reader = article.current;
      if (reader && !reader.clientHeight)
        reader.querySelectorAll<HTMLMediaElement>("audio,video").forEach((el) => el.pause());
    });
    if (article.current) observer.observe(article.current);
    return () => observer.disconnect();
  }, [current?.id]);

  const onKey = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    const target = e.target;
    if (target instanceof HTMLMediaElement) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (!e.repeat) back();
      return;
    }
    if (e.key === "Tab") {
      const els = [
        ...e.currentTarget.querySelectorAll<HTMLElement>(
          'a[href],button:enabled,input,select,audio,video,[tabindex="0"]',
        ),
      ].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
      const edge = e.shiftKey ? 0 : els.length - 1;
      if (target === els[edge] || !els.includes(target as HTMLElement)) {
        e.preventDefault();
        els[e.shiftKey ? els.length - 1 : 0]?.focus();
      }
      return;
    }
    if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      showList("search");
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || target instanceof HTMLSelectElement) return;
    const typing = target instanceof HTMLInputElement;
    if (e.key === "/" && !typing) {
      e.preventDefault();
      showList("search");
      return;
    }
    if (atlas || album) return;
    if (e.key === "Enter" && (typing || target === timeline.current)) {
      e.preventDefault();
      choose(index);
      return;
    }
    const inList = target === timeline.current || typing;
    if (
      (inList && ["ArrowDown", "ArrowUp"].includes(e.key)) ||
      (!typing && ["ArrowLeft", "ArrowRight"].includes(e.key))
    ) {
      e.preventDefault();
      choose(index + (["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : -1), !inList);
    }
    if (target === timeline.current && (e.key === "Home" || e.key === "End")) {
      e.preventDefault();
      choose(e.key === "Home" ? 0 : matches.length - 1, false);
    }
  };

  return createPortal(
    <dialog
      ref={modal}
      data-ai-library=""
      data-reading={reading && !!current && !atlas && !album}
      data-album={album}
      data-atlas={atlas}
      data-origin={origin ?? undefined}
      aria-label="私人笔记库"
      onKeyDown={onKey}
      onKeyUp={(e) => e.stopPropagation()}
      onKeyPress={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="al-head">
        <div className="al-brand">
          <BookOpen size={19} />
          笔记库 <span>{YEAR}</span>
        </div>
        <button
          className="al-back"
          aria-label={backLabel}
          onClick={() => (origin ? back() : showList())}
        >
          <ArrowLeft size={18} />
          {backLabel}
        </button>
        {originals.length > 0 && switcher("album")}
        {switcher("atlas")}
        <button className="al-close" onClick={onClose} aria-label="关闭笔记库" title="关闭 (Esc)">
          <X size={20} />
        </button>
      </header>
      {album && (
        <Originals
          photos={originals}
          month={albumMonth}
          onMonth={(next) => {
            setAlbumMonth(next);
            setReturnTo("");
          }}
          returnTo={returnTo}
          onOpen={openOriginal}
        />
      )}
      {atlas && (
        <NoteAtlas
          rows={data.index}
          start={atlasDate}
          selected={atlasNote ?? undefined}
          onOpen={openFromAtlas}
        />
      )}
      <div className="al-stage">
        <aside className="al-side">
          <div className="al-filter">
            <div className="al-search">
              <Search size={17} />
              <input
                type="text"
                value={query}
                ref={search}
                placeholder="搜索笔记、标签或日期"
                maxLength={128}
                aria-label="搜索笔记、标签或日期"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => {
                  setTrail([]);
                  setQuery(e.target.value);
                  setSelectedId(null);
                  setReading(false);
                }}
              />
              {query ? (
                <button aria-label="清空搜索" onClick={() => showList("clear")}>
                  <X size={15} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div className="al-meta">
              <label className="al-month">
                <CalendarDays size={14} />
                {month === -1 ? "全年" : pad(month + 1) + " 月"}
                <ChevronDown size={14} />
                <select
                  aria-label="按月份筛选"
                  value={month}
                  onChange={(e) => {
                    setTrail([]);
                    setMonth(Number(e.target.value));
                    setSelectedId(null);
                    setReading(false);
                  }}
                >
                  <option value="-1">全年 · {items.length}</option>
                  {months.map((m) => (
                    <option value={m} key={m}>
                      {pad(m + 1)} 月 · {data.counts[m]}
                    </option>
                  ))}
                </select>
              </label>
              <span role="status">{matches.length.toLocaleString("en-US")} 条笔记</span>
            </div>
          </div>
          <div
            className="al-timeline"
            tabIndex={0}
            role="listbox"
            aria-label="按时间排列的笔记"
            aria-activedescendant={
              current && index >= first && index < end ? uid + "-" + current.id : undefined
            }
            ref={timeline}
            onScroll={(e) => {
              const list = e.currentTarget;
              setViewport({ top: list.scrollTop, height: list.clientHeight });
            }}
          >
            <div style={{ height: matches.length * rowHeight, position: "relative" }}>
              {matches.slice(first, end).map(({ m }, position) => {
                const i = first + position;
                return (
                  <div
                    key={m.id}
                    role="option"
                    id={uid + "-" + m.id}
                    aria-selected={i === index}
                    aria-setsize={matches.length}
                    aria-posinset={i + 1}
                    className="al-row"
                    style={{ top: i * rowHeight, height: rowHeight }}
                    onClick={() => choose(i)}
                  >
                    <div className="al-time">
                      <time>{m.date.slice(5, 10).replace("-", ".")}</time>
                      {m.date.slice(11, 16)} {m.files > 0 && <Paperclip size={12} />}
                    </div>
                    <div className="al-preview">{highlight(synopsis(m, terms), terms)}</div>
                  </div>
                );
              })}
            </div>
          </div>
          {!current && (
            <div className="al-empty">
              <SearchX size={26} />
              没有匹配的笔记
              {(query || month !== -1) && (
                <button onClick={() => showList("reset")}>重置筛选</button>
              )}
            </div>
          )}
        </aside>
        <section className="al-reader" aria-label="笔记原文">
          {current ? (
            <>
              <div className="al-controls">
                <button title="随机回顾" disabled={matches.length < 2} onClick={shuffle}>
                  <Shuffle size={16} />
                  随机回顾
                </button>
                <div className="al-pages">
                  <button
                    disabled={!index}
                    onClick={() => choose(index - 1)}
                    aria-label="上一篇"
                    title="上一篇 (←)"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <span aria-live="polite">
                    {index + 1} <i>/</i> {matches.length}
                  </span>
                  <button
                    disabled={index + 1 === matches.length}
                    onClick={() => choose(index + 1)}
                    aria-label="下一篇"
                    title="下一篇 (→)"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
              <article
                ref={article}
                tabIndex={0}
                aria-label={current.date + " 的笔记"}
                onScroll={(e) => {
                  if (e.currentTarget.clientHeight)
                    positions.current.set(current.id, e.currentTarget.scrollTop);
                }}
                onPlay={(e) =>
                  e.currentTarget
                    .querySelectorAll<HTMLMediaElement>("audio,video")
                    .forEach((player) => {
                      if (player !== e.target) player.pause();
                    })
                }
              >
                <div className="al-copy">
                  <div className="al-info">
                    <time dateTime={current.date.replace(" ", "T")}>
                      {current.date.slice(0, 10).replace(/-/g, ".")}{" "}
                      <span>{current.date.slice(11)}</span>
                    </time>
                    {current.files > 0 && (
                      <span>
                        <Paperclip size={13} />
                        {current.files} 个附件
                      </span>
                    )}
                  </div>
                  <div className="al-body" key={current.id} dir="auto">
                    <MemoText memo={current} terms={terms} />
                  </div>
                  {!atlas && !album && <Attachments key={"media-" + current.id} memo={current} />}
                </div>
              </article>
              {(href || current.text.trim()) && (
                <footer className="al-footer">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                    >
                      在 flomo 打开 <ArrowUpRight size={16} />
                    </a>
                  ) : current.text.trim() ? (
                    <CopyOriginal key={current.id} text={current.text} />
                  ) : null}
                </footer>
              )}
            </>
          ) : (
            <Files size={32} />
          )}
        </section>
      </div>
    </dialog>,
    document.body,
  );
}

type Original = Attachment & {
  m: Memo;
  mm: number;
  position: number;
  key: string;
};

function Originals({
  photos,
  month,
  onMonth,
  returnTo,
  onOpen,
}: {
  photos: Original[];
  month: number;
  onMonth: (next: number) => void;
  returnTo: string;
  onOpen: (photo: Original) => void;
}) {
  const panel = React.useRef<HTMLDivElement>(null);
  const [start, setStart] = React.useState<number | null>(null);
  const [anchor, setAnchor] = React.useState(returnTo);
  const groups = React.useMemo(
    () => months.map((mm) => photos.filter((p) => p.mm === mm)),
    [photos],
  );
  const shown = month === -1 ? photos : groups[month];
  const jump = (next: number) => {
    setAnchor("");
    onMonth(next);
    if (panel.current) panel.current.scrollTop = 0;
  };
  const at = (i: number) =>
    panel.current?.querySelector<HTMLButtonElement>('[data-original="' + i + '"]');
  const focus = (i: number, center = false) => {
    const photo = shown[i];
    if (!photo) return;
    setAnchor(photo.key);
    const el = at(i);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: center ? "center" : "nearest", inline: "nearest" });
  };
  React.useLayoutEffect(() => {
    if (!returnTo) return;
    const i = shown.findIndex((p) => p.key === returnTo);
    const el = at(i);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [returnTo, shown]);
  const active = Math.max(
    0,
    shown.findIndex((p) => p.key === anchor),
  );
  const navigate = (e: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    const group = e.currentTarget.parentElement!;
    const cols = getComputedStyle(group).gridTemplateColumns.split(" ").length;
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -cols,
      ArrowDown: cols,
      Home: -i,
      End: shown.length - 1 - i,
    };
    if (!Object.hasOwnProperty.call(offsets, e.key)) return;
    e.preventDefault();
    focus(Math.min(shown.length - 1, Math.max(0, i + offsets[e.key])));
  };
  return (
    <section className="al-album" aria-label="原图画廊">
      <div className="al-album-bar">
        <div role="status">
          <strong>{shown.length}</strong> 张原图
        </div>
        <div className="al-pages">
          <button aria-label="上个月" disabled={month < 1} onClick={() => jump(month - 1)}>
            <ChevronLeft size={17} />
          </button>
          <label className="al-month">
            <CalendarDays size={15} />
            {month === -1 ? "全年" : pad(month + 1) + " 月"}
            <ChevronDown size={14} />
            <select
              aria-label="按月份浏览原图"
              value={month}
              onChange={(e) => jump(Number(e.target.value))}
            >
              <option value={-1}>全年 · {photos.length}</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {pad(m + 1)} 月 · {groups[m].length}
                </option>
              ))}
            </select>
          </label>
          <button aria-label="下个月" disabled={month === 11} onClick={() => jump(month + 1)}>
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div className="al-album-scroll" ref={panel}>
        {groups.map((group, m) => {
          if ((month !== -1 && month !== m) || !group.length) return null;
          const offset = month === -1 ? photos.indexOf(group[0]) : 0;
          return (
            <section key={m} aria-label={m + 1 + " 月"}>
              {month === -1 && (
                <h3>
                  <time dateTime={YEAR + "-" + pad(m + 1)}>
                    {YEAR}.{pad(m + 1)}
                  </time>
                  <span>{group.length} 张</span>
                </h3>
              )}
              <div className="al-album-grid">
                {group.map((photo, j) => {
                  const i = offset + j;
                  const date = photo.m.date.slice(5, 10).replace("-", ".");
                  return (
                    <button
                      key={photo.key}
                      data-original={i}
                      aria-label={
                        date +
                        " · 查看原图 " +
                        (photo.position + 1) +
                        " · 全组第 " +
                        (i + 1) +
                        " 张"
                      }
                      aria-current={photo.key === anchor ? "true" : undefined}
                      tabIndex={i === active ? 0 : -1}
                      onFocus={() => setAnchor(photo.key)}
                      onKeyDown={(e) => navigate(e, i)}
                      onClick={() => setStart(i)}
                    >
                      <img
                        alt={date + " 原图 " + (photo.position + 1)}
                        src={photo.src}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                      />
                      <time dateTime={photo.m.date.slice(0, 10)}>{date}</time>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
        {!shown.length && (
          <div className="al-blank">
            本月没有图片。<button onClick={() => jump(-1)}>查看全年</button>
          </div>
        )}
      </div>
      {start !== null && (
        <Gallery
          images={shown}
          start={start}
          dateAt={(i) => shown[i].m.date.slice(0, 10).replace(/-/g, ".")}
          close={(i) => {
            flushSync(() => setStart(null));
            focus(i);
          }}
          sourceMemo={(i) => onOpen(shown[i])}
        />
      )}
    </section>
  );
}
