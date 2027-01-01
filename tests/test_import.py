"""Run with python3 -B -m unittest discover -s tests -p test_import.py."""
import io
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/jk-yearsreview/scripts"))
import flomo  # noqa: E402

# Fixtures are generated locally. No real export, personal data or server is required.
LINK = "https://v.flomoapp.com/mine/?memo_id=demo_fixture_"
PNG = b"\x89PNG\r\n\x1a\n" + b"test_data"
MP4 = b"\x00\x00\x00\x20ftypisom" + b"test_data"


def memo(date, content="", files="", extra=""):
    return (f'<div class="memo" {extra}><div class="time">{date}</div>'
            f'<div class="content">{content}</div><div class="files">{files}</div></div>')


def export(content, files=()):
    data = io.BytesIO()
    with ZipFile(data, "w", ZIP_DEFLATED) as archive:
        archive.writestr("year/notes.html", "\ufeff<html><body>" + content + "</body></html>")
        for path, body in files:
            archive.writestr(path, body)
    data.seek(0)
    return data


class ImportTest(unittest.TestCase):
    def test_multi_year_order_leap_and_explicit_links(self):
        source = export(
            memo("2020-01-01", "earlier")
            + memo("2024-02-29 10:00:00", "one")
            + memo("2024-03-01 00:00", "newest", extra=f'data-memo-url="{LINK}2"')
            + memo("2024-02-29 10:00:00", "two")
        )
        year, rows, stats = flomo.read_export(source, links={"1": LINK + "1", 3: LINK + "3"})
        self.assertEqual(year, 2024)
        self.assertEqual(stats["years"], [2020, 2024])
        self.assertEqual((stats["total"], stats["selected"], stats["links"]), (4, 3, 3))
        self.assertEqual([r["id"] for r in rows], [0, 1, 2])
        self.assertEqual([r["text"] for r in rows], ["newest", "one", "two"])
        self.assertEqual([r["url"] for r in rows], [LINK + str(i) for i in (2, 1, 3)])
        self.assertEqual(rows[0]["date"], "2024-03-01 00:00:00")
        self.assertEqual(flomo.read_export(source, year=2020)[1][0]["text"], "earlier")
        with self.assertRaises(ValueError):
            flomo.read_export(source, year=2021)

    def test_references_in_body_are_not_self_links(self):
        text = (f'<p><a href="{LINK}A">quoted</a><script>alert(0)</script></p>'
                '<p><b>字&amp;<em>斜体</em></b><span class="flomo-img-ref">hidden</span></p>'
                '<ol start="3"><li>first</li><li><mark>next</mark></li></ol>')
        source = export(memo("2024-12-31", text, extra='data-url="https://flomoapp.com.invalid/"'))
        _, (row,), stats = flomo.read_export(source)
        self.assertEqual(row["url"], "")
        self.assertEqual(stats["links"], 0)
        self.assertEqual(row["text"], "quoted\n字&斜体\n\n3. first\n4. next")
        self.assertEqual("".join(r["text"] for r in row["rich"]), row["text"])
        self.assertIn(dict(text="斜体", bold=True, italic=True), row["rich"])
        self.assertIn(dict(text="next", mark=True), row["rich"])
        self.assertNotIn("script", str(row))
        self.assertNotIn("href", str(row))

    def test_timestamp_link_and_overrides(self):
        source = export(
            '<article class="memo-item"><header><time datetime="2024-12-31T23:59:59+08:00">'
            f'<a href="{LINK}self">open</a></time></header>'
            '<section class="memo-content">text</section></article>'
        )
        _, (row,), _ = flomo.read_export(source)
        self.assertEqual(row["date"], "2024-12-31 23:59:59")
        self.assertEqual(row["url"], LINK + "self")
        for other in ("https://example.org", LINK + "wrong", LINK + "fake&other=1", "javascript:void(0)"):
            with self.subTest(url=other), self.assertRaises(ValueError):
                flomo.read_export(source, links={0: other})

    def test_emit_only_referenced_local_media_by_real_type(self):
        source = export(
            memo("2024-01-01", files='<img src="assets/a%20b.PNG">'
                 '<audio><source src="record.m4a"></audio><img src="clip.mp4">'
                 '<img src="lost.jpg">')
            + memo("2024-01-02", files='<img src="./assets/a%20b.PNG">')
            + memo("2023-02-02", files='<img src="old.png">'),
            [("year/assets/a b.PNG", PNG), ("year/record.m4a", MP4), ("year/clip.mp4", MP4),
             ("year/old.png", PNG), ("year/excluded.png", PNG)]
        )
        dry = flomo.read_export(source)
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / "media"
            result = flomo.read_export(source, media_dir=folder)
            self.assertEqual(dry, result)
            _, rows, stats = result
            self.assertEqual(stats["missing"], 1)
            self.assertEqual((stats["media"], stats["images"], stats["audio"], stats["video"]), (3, 1, 1, 1))
            self.assertEqual([m["kind"] for m in rows[1]["media"]], ["image", "audio", "video"])
            self.assertEqual(rows[0]["media"][0], rows[1]["media"][0])
            self.assertEqual(rows[1]["files"], 4)
            self.assertEqual(sorted(p.name for p in folder.iterdir()), ["000001.png", "000002.m4a", "000003.mp4"])
            for m in rows[1]["media"]:
                p = Path(temp) / m["src"]
                self.assertEqual(p.read_bytes(), PNG if m["kind"] == "image" else MP4)
                if os.name != "nt":
                    self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o600)
            with self.assertRaises(FileExistsError):
                flomo.read_export(source, media_dir=folder)

    def test_no_remote_paths_traversal_symlinks_or_html_payload(self):
        symlink = ZipInfo("year/symlink.png")
        symlink.create_system = 3
        symlink.external_attr = (stat.S_IFLNK | 0o777) << 16
        refs = ["../bad.png", "..%2fbad.png", "https://example.org/bad.png", "//example.org/bad.png",
                "data:text/html,bad.png", "/bad.png", "C:/bad.png", "symlink.png", "script.jpg", "input.svg"]
        source = export(
            memo("2024-03-02", files="".join(f'<img src="{s}">' for s in refs)),
            [("bad.png", PNG), ("../bad.png", PNG), ("year/script.jpg", b"<html>"),
             ("input.svg", b"<svg />"), (symlink, PNG)],
        )
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp) / "media"
            _, (row,), stats = flomo.read_export(source, media_dir=directory)
            self.assertEqual(row["media"], [])
            self.assertEqual(stats["missing"], len(refs))
            self.assertEqual(list(directory.iterdir()), [])
            self.assertEqual(list(Path(temp).iterdir()), [directory])

    def test_ambiguous_basename_does_not_pick_unrelated_attachment(self):
        source = export(memo("2024-01-01", files='<img src="same.png"><img src="other/same.png">'),
                        [("year/other/same.png", PNG), ("year/different/same.png", PNG + b"other")])
        _, (row,), stats = flomo.read_export(source)
        self.assertEqual(row["files"], 2)
        self.assertEqual((stats["missing"], stats["media"]), (1, 1))

    def test_archive_errors_and_limits(self):
        for source in (export(""), io.BytesIO(b"not a zip"), export(memo("2023-02-29")),
                       export('<div class="memo">truncated')):
            with self.assertRaises(ValueError):
                flomo.read_export(source)
        source = export(memo("2024-02-29"), [("a.png", PNG)])
        for name in ("_MAX_HTML", "_MAX_MEDIA", "_MAX_MEMBERS", "_MAX_TOTAL"):
            with self.subTest(limit=name), patch.object(flomo, name, 1), self.assertRaises(ValueError):
                flomo.read_export(source)


if __name__ == "__main__":
    unittest.main()
