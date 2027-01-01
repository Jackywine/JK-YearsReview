#!/usr/bin/env python3
"""Build offline, disjoint public and private annual reviews from a flomo ZIP."""
import argparse
import base64
import hashlib
import html
import io
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import date
from zipfile import BadZipFile

from flomo import read_export

ASSETS = Path(__file__).resolve().parent.parent / "assets"
THEMES = ("original", "press", "jade", "blueprint")
MAX_PIECES = 36
MAX_IMAGES = 8
MAX_QUOTE = 60


def encode(blob):
    return base64.b64encode(blob).decode("ascii")


def js(obj):
    value = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    for c in "<>&\u2028\u2029":
        value = value.replace(c, "\\u%04x" % ord(c))
    return value


def save(path, content):
    with path.open("x", encoding="utf8", newline="\n") as f:
        f.write(content)
    path.chmod(0o600)


def fingerprint(source, year):
    digest = hashlib.sha256(str(year).encode("ascii"))
    with source.open("rb") as archive:
        for chunk in iter(lambda: archive.read(2**20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def data_file(path):
    if path.stat().st_size > 32 * 1024**2:
        raise ValueError("配置文件过大")
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError("需要 JSON 对象")
    return data


def excerpt(row):
    text = re.sub(r"(?:https?://)?[a-z.]*flomoapp\.com/[^\s]+|memo_id=[A-Za-z0-9_=-]+", "…", row["text"], flags=re.I)
    return " ".join(text.split())[:MAX_QUOTE]


def day_key(row):
    return row["date"][:10]


def images(row):
    return [f["src"] for f in row["media"] if f["kind"] == "image"]


def read_selection(manifest, digest, rows):
    if manifest is None:
        return []
    if manifest.get("export") != digest:
        raise ValueError("选片清单与导出文件或年份不符，请使用同一份 ZIP 和对应选片页")
    picks = manifest.get("picks")
    if not isinstance(picks, list) or len(picks) > MAX_PIECES:
        raise ValueError("清单最多选择 36 条笔记")
    result = {}
    for p in picks:
        if not isinstance(p, dict):
            raise ValueError("清单格式错误")
        k, chosen, quote = p.get("id"), p.get("images"), p.get("quote")
        if type(k) is not int or not 0 <= k < len(rows) or k in result or type(quote) is not bool:
            raise ValueError("笔记选择有误")
        allowed = images(rows[k])
        if (not isinstance(chosen, list) or len(chosen) > MAX_IMAGES or
                any(type(i) is not int or not 0 <= i < len(allowed) for i in chosen) or
                len(set(chosen)) != len(chosen) or not (quote or chosen)):
            raise ValueError("图片选择有误")
        result[k] = (k, [allowed[i] for i in chosen], excerpt(rows[k]) if quote else "")
    return [result[k] for k in sorted(result, reverse=True)]


def shortlist(rows, private):
    # Allocate one place per active month first. Favour photographs in the
    # private edition and distribute the remaining frames over distinct days.
    by_month = defaultdict(lambda: defaultdict(list))
    for r in rows:
        by_month[r["date"][5:7]][day_key(r)].append(r)
    chosen = []
    for days in by_month.values():
        pool = list(days)
        selected = []
        while pool and len(selected) < (3 if private else 1):
            def rank(day):
                has_image = private and any(images(r) for r in days[day])
                distance = min((abs(int(d[-2:]) - int(day[-2:])) for d in selected), default=0)
                return (has_image, distance, len(days[day]), day)
            day = max(pool, key=rank)
            pool.remove(day)
            selected.append(day)
            row = max(days[day], key=lambda r: (bool(images(r)), bool(excerpt(r)), -r["id"])) if private else days[day][0]
            chosen.append((row["id"], images(row)[:MAX_IMAGES] if private else [],
                           excerpt(row) if private else ""))
    return sorted(chosen, key=lambda p: -p[0])


def preview(path, edge):
    # Only a decoded frame goes into a selected public plate. No original
    # filename, audio, animation, metadata, colour profile or GPS block.
    from PIL import Image, ImageOps
    try:
        original = Image.open(path)
    except Image.DecompressionBombError:
        raise ValueError("图片过大") from None
    with original as image:
        if image.width * image.height > 64000000:
            raise ValueError("图片过大")
        image.thumbnail((edge, edge), getattr(Image, "Resampling", Image).LANCZOS)
        image = ImageOps.exif_transpose(image).convert("RGBA")
        bg = Image.new("RGB", image.size, (245, 244, 240))
        bg.paste(image, mask=image.getchannel("A"))
        data = io.BytesIO()
        bg.save(data, format="JPEG", quality=89, optimize=True)
        return "data:image/jpeg;base64," + encode(data.getvalue()), round(bg.width / bg.height, 6)


def view_data(root, year, rows, selected, theme, name, private, cache, warnings):
    counts = Counter(day_key(r) for r in rows)
    start = date(year,1,1).toordinal()
    end = date(year,12,31).toordinal()+1
    volumes = [counts[date.fromordinal(day).isoformat()] for day in range(start, end)]
    pieces, art, ids, ratios = [], {}, {}, {}
    for n, (idx, files, quote) in enumerate(selected):
        day = day_key(rows[idx])[5:].replace("-", ".")
        keys = []
        for j, filename in enumerate(files):
            if filename not in cache:
                try:
                    cache[filename] = preview(root / filename, 1120 if j == 0 else 840)
                except (OSError, ValueError, ImportError, SyntaxError, OverflowError):
                    cache[filename] = None
            if not cache[filename]:
                if not private:
                    raise ValueError("已选图片无法生成安全副本。请检查图片、安装 Pillow 或取消勾选该图")
                warnings.add(filename)
                continue
            key = "p%d_%d" % (n, j)
            art[key], ratios[key] = cache[filename]
            keys.append(key)
        if not keys:
            keys = ["t%d" % n]
        if private:
            for k in keys:
                ids[k] = idx
        pieces.append(dict(date=day, title=quote[:18] or day, idea=quote, art=keys,
                           kind="摘记" if quote else ("当日记录" if private or files else "当月记录最多的一天")))
    config = dict(year=year, name=name, counts=volumes, theme=theme,
                  pieces=pieces, ratios=ratios, private=private)
    if not private:
        # Data boundary: only the explicit manifest may add text or images.
        assert not ids
        assert not any(f["idea"] for f in pieces) or any(s[2] for s in selected)
    return config, art, (dict(items=rows, ids=ids) if private else None)


def write_page(target, config, art, archive):
    private = archive is not None
    markup = (ASSETS / "viewer.js").read_text(encoding="utf8")
    markup = re.sub(r"</script", r"<\\/script", markup, flags=re.I)
    css = (ASSETS / "viewer.css").read_text(encoding="utf8")
    title = html.escape(("【私人】" if private else "") + config["name"] + " " + str(config["year"]) + " review")
    matte = encode((ASSETS / "street.png").read_bytes())
    score = encode((ASSETS / "score.m4a").read_bytes())
    notices = html.escape((ASSETS / "NOTICES.txt").read_text(encoding="utf8"))
    src = "'self' " if private else ""
    policy = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
              f"img-src {src}data: blob:; media-src {src}data:; font-src data:; "
              "connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
    setup = "window.__year=" + js(config) + ";window.__art=" + js(art) + ";"
    if private:
        setup += "window.__review=" + js(archive) + ";"
    save(target, f'''<!doctype html>
<html lang="zh-CN" data-matte="data:image/png;base64,{matte}">
<head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="{policy}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#030409"><meta name="referrer" content="no-referrer">
<title>{title}</title><style>{css}</style></head>
<body style="margin:0"><div id="root"></div>
<script>{setup}window.__score="data:audio/mp4;base64,{score}";</script>
<script type="module">{markup}</script><template id="notices">{notices}</template></body></html>''')


def picker(target, rows, digest, year, theme):
    data = [dict(id=r["id"], time=r["date"], quote=excerpt(r), images=images(r)) for r in reversed(rows)]
    payload = js(dict(export=digest, year=year, theme=theme, entries=data))
    save(target, (ASSETS / "choose.tpl").read_text(encoding="utf8").replace("/*INPUT*/", payload))


def generate(args):
    source = args.zip.expanduser().resolve(strict=True)
    dest = args.out.expanduser().absolute()
    if dest.exists() or dest.is_symlink():
        raise ValueError("输出目录已存在。请改用一个新目录，以保留上次的回顾")
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not args.name.strip() or len(args.name) > 32 or not args.name.isprintable():
        raise ValueError("署名应为 1 至 32 个可打印字符")
    manifest = data_file(args.selection) if args.selection else None
    default = manifest or {}
    year_hint = args.year if args.year is not None else default.get("year")
    if year_hint is not None and (type(year_hint) is not int or not 1000 <= year_hint <= 9999):
        raise ValueError("请选择有效年份")
    theme = args.theme or default.get("theme", "original")
    if theme not in THEMES:
        raise ValueError("未知风格")
    stage = Path(tempfile.mkdtemp(prefix=".review-", dir=dest.parent))
    try:
        root = stage / "private"
        public = stage / "public"
        root.mkdir(mode=0o700)
        public.mkdir(mode=0o700)
        year, rows, stats = read_export(source, year_hint, root / "media",
                                       data_file(args.links) if args.links else None)
        digest = fingerprint(source, year)
        picks = read_selection(manifest, digest, rows)
        cache, warnings = {}, set()
        for private in (True, False):
            folder = root if private else public
            selected = shortlist(rows, True) if private else (picks or shortlist(rows, False))
            config, art, archive = view_data(root, year, rows, selected, theme, args.name.strip(),
                                              private, cache, warnings)
            write_page(folder / "index.html", config, art, archive)
            if not private:
                public_images = len(art)
        picker(root / "choose.html", rows, digest, year, theme)
        if dest.exists() or dest.is_symlink():
            raise ValueError("目标目录已有内容")
        stage.rename(dest)
    finally:
        if stage.is_dir():
            shutil.rmtree(stage)
    report = {"year":year, "theme":theme, **stats, "public_images":public_images, "public_excerpts":sum(bool(p[2]) for p in picks),
              "preview_skipped":len(warnings)}
    print(json.dumps(report, ensure_ascii=False))
    print("私人回顾 private/index.html  ·  选片 private/choose.html  ·  分享 public/index.html")
    if warnings:
        print("部分预览未生成。请安装 Pillow 10 或更新版本并检查图片格式。原文件保留在私人目录。", file=sys.stderr)
    if stats["links"] < len(rows):
        print("部分笔记缺少原始链接，仍可阅读本地原文。", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description="JK-YearsReview · 从 flomo ZIP 生成离线年度回顾")
    parser.add_argument("zip", type=Path)
    parser.add_argument("--out", required=True, type=Path, help="新的输出目录")
    parser.add_argument("--year", type=int, help="默认选择有记录的最新年份")
    parser.add_argument("--theme", choices=THEMES)
    parser.add_argument("--name", default="flomo", help="公开署名")
    parser.add_argument("--selection", type=Path, help="本次导出对应的选片清单")
    parser.add_argument("--links", type=Path, help="已核验的原始导出序号到 flomo 地址的 JSON 映射")
    try:
        generate(parser.parse_args())
    except (OSError, ValueError, BadZipFile, RuntimeError, OverflowError) as exc:
        print("生成失败。", str(exc) if type(exc) == ValueError else type(exc).__name__, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
