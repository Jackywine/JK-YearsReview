"""Read a flomo HTML export in place. Standard library only, no network calls."""

import os
import re
import stat
import unicodedata
from collections import Counter
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
from zlib import error as DeflateError

_MIB = 1024 * 1024
_MAX_MEMBERS = 100_000
_MAX_HTML = 64 * _MIB
_MAX_MEDIA = 1024 * _MIB
_MAX_TOTAL = 8 * 1024 * _MIB
_FORMATS = {
    **dict.fromkeys("jpg jpeg png webp gif avif".split(), "image"),
    **dict.fromkeys("m4a mp3 aac ogg wav flac".split(), "audio"),
    **dict.fromkeys("mp4 mov webm m4v".split(), "video"),
}
_STYLES = {
    "b": "bold", "strong": "bold", "i": "italic", "em": "italic", "u": "underline",
    "s": "strike", "del": "strike", "strike": "strike", "mark": "mark",
}
_VOID = set("area base br col embed hr img input link meta param source track wbr".split())
_SKIP = set("script style template noscript iframe object svg".split())
_MEMO = {"memo", "memo-item", "flomo-memo", "memo-card"}
_TIME = {"time", "date", "created-at", "created_at", "memo-time", "memo-date"}
_BODY = {"content", "memo-content", "memo-text", "memo-body"}
_FILES = {"files", "memo-files", "attachments", "memo-attachments"}
_URL = re.compile(r"https://(?:(?:v|www)\.)?flomoapp\.com/mine/\?memo_id=[A-Za-z0-9_=-]{1,128}")
_DATE = re.compile(
    r"(?<!\d)(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?!\d)"
    r"(?:[T\s]+(\d{1,2}):(\d\d)(?::(\d\d))?)?"
)


class _Node:
    __slots__ = ("name", "attrs", "classes", "children")

    def __init__(self, name, attrs):
        self.name, self.attrs, self.children = name, dict(attrs), []
        self.classes = set((self.attrs.get("class") or "").split())


def _runs(node, styles=frozenset(), depth=0):
    """Convert a note to styled, inert text. Never keep HTML, CSS or link attributes."""
    if isinstance(node, str):
        yield node.replace("\xa0", " ").replace("\u200b", "").replace("\r\n", "\n").replace("\r", "\n"), styles
        return
    tag = node.name
    if tag in _SKIP or tag in ("img", "audio", "video", "source") or "flomo-img-ref" in node.classes:
        return
    if tag in _STYLES:
        styles = styles | {_STYLES[tag]}
    if tag in ("ol", "ul"):
        start = node.attrs.get("start") or "1"
        number = int(start) if re.fullmatch(r"[0-9]{1,7}", start) else 1
        for item in node.children:
            if isinstance(item, str) or item.name != "li":
                continue
            line = list(_runs(item, styles, depth + 1))
            marker = f"{number}. " if tag == "ol" else "• "
            number += 1
            if not any(text.strip() for text, _ in line):
                continue
            yield "\n" + "  " * depth + marker, ()
            first, last = 0, len(line) - 1
            while not line[first][0].strip():
                first += 1
            while not line[last][0].strip():
                last -= 1
            for i in range(first, last + 1):
                text, style = line[i]
                if i == first:
                    text = text.lstrip()
                if i == last:
                    text = text.rstrip()
                yield text, style
        yield "\n", ()
        return
    for child in node.children:
        yield from _runs(child, styles, depth)
    if tag in {"br", "p", "div", "pre", "blockquote", "h1", "h2", "h3", "h4", "hr"}:
        yield "\n", ()


def _body(parts):
    runs = [pair for part in parts for pair in _runs(part)]
    raw = "".join(text for text, _ in runs)
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(line.rstrip() for line in raw.split("\n"))).strip()
    # Normalization only drops whitespace. Match the remaining text to style runs.
    index, rich = 0, []
    for chunk, styles in runs:
        start = index
        for char in chunk:
            if index < len(text) and text[index] == char:
                index += 1
        if index > start:
            if rich and styles == rich[-1][1]:
                rich[-1][2] = index
            else:
                rich.append([start, styles, index])
    return text, [dict(text=text[i:j], **dict.fromkeys(sorted(style), True)) for i, style, j in rich]


def _walk(node):
    if isinstance(node, str) or node.name in _SKIP:
        return
    yield node
    for child in node.children:
        yield from _walk(child)


def _timestamp(values):
    for value in values:
        match = _DATE.search(value or "")
        if match:
            try:
                # Keep local wall-clock dates as exported, including around midnight.
                parts = [int(n or 0) for n in match.groups()]
                return datetime(*parts).isoformat(" ")
            except ValueError:
                pass
    raise ValueError("A memo has no valid creation date")


def _parse(node):
    dates, urls, parts, files = [], set(), [], []

    def metadata(el):
        if isinstance(el, str) or el.name in _SKIP:
            return
        if el.classes & _BODY:
            parts.append(el)
            return
        if el.classes & _FILES:
            files.append(el)
            return
        if el is node:
            dates.extend(el.attrs.get(k) for k in ("data-created-at", "data-time", "data-date"))
        if el.name == "time" or el.classes & _TIME:
            dates.extend((el.attrs.get("datetime"), el.attrs.get("title"),
                          "".join(s for s, _ in _runs(el))))
            urls.update(e.attrs.get("href") for e in _walk(el) if e.name == "a")
        if el is node or el.classes & (_TIME | {"permalink", "memo-link", "memo-url"}):
            urls.update(el.attrs.get(k) for k in ("data-memo-url", "data-permalink", "data-url", "href"))
        for child in el.children:
            metadata(child)

    metadata(node)
    if not parts and not files:
        raise ValueError("Unsupported memo structure, expected an HTML content or files section")
    text, rich = _body(parts)
    # flomo references in the body may point to completely different notes.
    urls = [u for u in urls if u and _URL.fullmatch(u)]
    refs = []
    for section in files + parts:
        for el in _walk(section):
            if el.name in ("img", "audio", "video", "source"):
                src = el.attrs.get("src") or el.attrs.get("data-src")
                if src:
                    refs.append(src)
    refs = list(dict.fromkeys(refs))
    return dict(date=_timestamp(dates), text=text, rich=rich, url=urls[0] if len(urls) == 1 else "",
                files=len(refs), media=[], refs=refs)


class _Page(HTMLParser):
    """Keep at most one memo's markup in memory, including its list structure."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.rows, self.nodes = [], [], 0

    def handle_starttag(self, tag, attrs):
        el = _Node(tag, attrs)
        if not self.stack and not el.classes & _MEMO:
            return
        self.nodes += 1
        if len(self.stack) >= 128 or self.nodes > 1_500_000:
            raise ValueError("Export HTML is too complex")
        if self.stack:
            self.stack[-1].children.append(el)
        if tag not in _VOID:
            self.stack.append(el)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i].name == tag:
                if i == 0:
                    self.rows.append(_parse(self.stack[0]))
                del self.stack[i:]
                return

    def handle_data(self, data):
        if self.stack:
            self.stack[-1].children.append(data)

    def close(self):
        super().close()
        if self.stack:
            raise ValueError("Incomplete memo in HTML export")


def _member(name):
    # These paths exist only in an in-memory index, never as filesystem targets.
    p = PurePosixPath(unicodedata.normalize("NFC", name.replace("\\", "/")))
    if (not p.name or p.is_absolute() or ".." in p.parts or "__MACOSX" in p.parts
            or ":" in p.parts[0] or p.name.startswith("._") or "\x00" in name):
        return None
    return p


def _lookup(src, base, index, names):
    try:
        url = urlsplit(src)
    except ValueError:
        return None
    if url.scheme or url.netloc:
        return None
    path = _member(unquote(url.path))
    if not path:
        return None
    for key in (base / path, path):
        if key in index:
            return index[key]
    return names.get(path.name)


def _matches(ext, header):
    if ext in ("jpg", "jpeg"):
        return header.startswith(b"\xff\xd8\xff")
    if ext == "gif":
        return header.startswith((b"GIF87a", b"GIF89a"))
    if ext in ("webp", "wav"):
        return header[:4] == b"RIFF" and header[8:12] == (b"WEBP" if ext == "webp" else b"WAVE")
    if ext == "avif":
        return header[4:8] == b"ftyp" and (b"avif" in header or b"avis" in header)
    if ext in ("mov", "mp4", "m4a", "m4v"):
        return header[4:8] == b"ftyp"
    if ext in ("aac", "mp3"):
        return header.startswith(b"ID3") or (len(header) > 1 and header[0] == 255 and header[1] >= 224)
    signature = {"png": b"\x89PNG\r\n\x1a\n", "webm": b"\x1aE\xdf\xa3",
                 "flac": b"fLaC", "ogg": b"OggS"}
    return ext in signature and header.startswith(signature[ext])


def _copy(zip_file, item, ext, target):
    if item.flag_bits & 1 or item.compress_type not in (ZIP_DEFLATED, ZIP_STORED):
        return False
    try:
        with zip_file.open(item) as source:
            header = source.read(64)
            if not _matches(ext, header):
                return False
            if target is None:
                return True
            # No extraction, filename interpolation, symlink following or overwrites.
            fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0), 0o600)
            try:
                with os.fdopen(fd, "wb") as out:
                    out.write(header)
                    while True:
                        block = source.read(_MIB)
                        if not block:
                            break
                        out.write(block)
                    if out.tell() != item.file_size:
                        raise BadZipFile("Invalid attachment size")
            except BaseException:
                target.unlink(missing_ok=True)
                raise
    except (BadZipFile, DeflateError, EOFError):
        return False
    return True


def _read(archive, year, directory, links):
    index, names, rows = {}, {}, []
    total = pages = 0
    if len(archive.infolist()) > _MAX_MEMBERS:
        raise ValueError("Too many entries in ZIP")
    for item in archive.infolist():
        key = _member(item.filename)
        if not key or item.is_dir() or stat.S_ISLNK(item.external_attr >> 16):
            continue
        total += item.file_size
        if total > _MAX_TOTAL:
            raise ValueError("Uncompressed export exceeds 8 GiB")
        ext = key.suffix.lower().lstrip(".")
        if ext in _FORMATS:
            if item.file_size > _MAX_MEDIA:
                raise ValueError("Attachment exceeds 1 GiB")
            index[key] = item if key not in index else None
            names[key.name] = item if key.name not in names else None
        if ext not in ("html", "htm"):
            continue
        pages += item.file_size
        if pages > _MAX_HTML:
            raise ValueError("HTML exceeds 64 MiB")
        if item.flag_bits & 1 or item.compress_type not in (ZIP_DEFLATED, ZIP_STORED):
            raise ValueError("Expected an unencrypted standard ZIP export")
        html = archive.read(item)
        codec = "utf-16" if html.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
        page = _Page()
        try:
            page.feed(html.decode(codec))
            page.close()
        except (UnicodeError, AssertionError) as error:
            raise ValueError("Cannot parse the export HTML") from error
        for row in page.rows:
            i = len(rows)
            link = links.get(str(i), links.get(i))
            if link is not None:
                if not isinstance(link, str) or not _URL.fullmatch(link):
                    raise ValueError("Invalid flomo memo link")
                if row["url"] and row["url"] != link:
                    raise ValueError("Link map does not match export")
                row["url"] = link
            row["base"] = key.parent
            rows.append(row)
    if not rows:
        raise ValueError("No flomo memos found. Use a flomo HTML export ZIP")
    years = sorted({int(row["date"][:4]) for row in rows})
    year = years[-1] if year is None else int(year)
    if year not in years:
        raise ValueError("No memos found for the selected year")
    stats = dict(years=years, total=len(rows), missing=0)
    selected = [r for r in rows if int(r["date"][:4]) == year]
    selected.sort(key=lambda r: r["date"], reverse=True)
    used = [r["url"] for r in selected if r["url"]]
    if len(set(used)) != len(used):
        raise ValueError("Multiple notes have the same memo link")
    if directory is not None:
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if directory.is_symlink() or not directory.is_dir():
            raise ValueError("Expected a regular private media directory")
    issued = {}
    for i, row in enumerate(selected):
        row["id"] = i
        base = row.pop("base")
        for src in row.pop("refs"):
            item = _lookup(src, base, index, names)
            if item is not None and item not in issued:
                ext = PurePosixPath(item.filename).suffix.lower().lstrip(".")
                name = f"{len(issued) + 1:06d}.{ext}"
                target = directory / name if directory is not None else None
                if _copy(archive, item, ext, target):
                    issued[item] = dict(kind=_FORMATS[ext], src="media/" + name)
                else:
                    issued[item] = None
            media = issued.get(item)
            if media is None:
                stats["missing"] += 1
            else:
                row["media"].append(media)
    counts = Counter(m["kind"] for m in issued.values() if m)
    stats.update(selected=len(selected), links=len(used), media=sum(counts.values()),
                 images=counts["image"], audio=counts["audio"], video=counts["video"])
    return year, selected, stats


def read_export(path, year=None, media_dir=None, links=None):
    """Read the latest or specified year. Optional links map original DOM indices
    (before sorting/filtering) to verified URLs. No links are inferred from body text.
    With media_dir=None only media headers are checked and no files are written.
    Otherwise use a fresh private directory. Its parent holds the reader HTML.
    """
    if links is not None and not isinstance(links, dict):
        raise ValueError("Expected a dictionary of memo links")
    try:
        with ZipFile(path) as archive:
            return _read(archive, year, Path(media_dir) if media_dir is not None else None, links or {})
    except (BadZipFile, DeflateError, EOFError, NotImplementedError) as error:
        raise ValueError("Cannot read this ZIP archive") from error
