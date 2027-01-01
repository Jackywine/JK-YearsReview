"""Offline generator regression tests; no real export or credentials."""
import io
import json
import sys
import tempfile
import unittest
import zipfile
import base64
from html import escape
from pathlib import Path
from argparse import Namespace
from contextlib import redirect_stdout, redirect_stderr
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"skills/jk-yearsreview/scripts"))
import review
from PIL import Image


def note(date,body,photo='',tag=""):
    return f'<div class="memo" {tag}><div class="time">{date}</div><div class="content"><p>{escape(body)}</p></div><div class="files">{photo}</div></div>'


def config(page):
    return json.JSONDecoder().raw_decode(page.split('<script>window.__year=',1)[1])[0]


class Pages(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.source=self.root/'fictional.zip'
        with zipfile.ZipFile(self.source,'w') as z:
            f=io.BytesIO()
            meta=Image.Exif()
            meta[270]='PRIVATE_EXIF'
            Image.new('RGB',(922,635),(202,23,21)).save(f,'JPEG',exif=meta)
            z.writestr('media/private-name.jpg',f.getvalue())
            z.writestr('notes.html',note('2024-02-29 12:50:51','PRIVATE_BODY </script><script>window.leak=1</script>',
                '<img src="media/private-name.jpg">', 'data-url="https://v.flomoapp.com/mine/?memo_id=private_fixture"')+
                note('2025-01-02','another year')+note('2024-01-02','PRIVATE_SECOND')+
                note('2024-02-29 13:04:37','SELECTED_EXCERPT'))
        self.selection={"year":2024,"theme":"press","export":review.fingerprint(self.source,2024),
                        "picks":[dict(id=1,images=[0],quote=False)]}

    def generate(self, selection=None, year=None, name="flomo"):
        dest=self.root/'new'
        path=None
        if selection is not None:
            path=self.root/'selection.json'
            path.write_text(json.dumps(selection))
        args=Namespace(zip=self.source,selection=path,links=None,out=dest,year=year,name=name,theme=None)
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            review.generate(args)
        return tuple((dest/f).read_text(encoding="utf8") for f in
                     ('public/index.html','private/index.html','private/choose.html'))

    def test_no_automatic_sharing(self):
        public,private,picker=self.generate(year=2024,name='"<&>')
        inp=config(public)
        self.assertEqual(inp["name"],'"<&>')
        self.assertEqual(len(inp['counts']),366)
        self.assertEqual(inp['counts'][59],2)
        self.assertEqual(sum(inp['counts']),3)
        self.assertFalse(inp['private'])
        self.assertTrue(all(not x['idea'] for x in inp['pieces']))
        for token in ['PRIVATE_','private_fixture','private-name','another year','window.__review=',
                      'SELECTED_EXCERPT','data:image/jpeg;base64,','media/0000']:
            self.assertNotIn(token,public)
        self.assertIn('PRIVATE_BODY',private)
        self.assertIn('private_fixture',private)
        for page in (public,private,picker):
            self.assertNotIn('<script>window.leak',page)
            self.assertIn('Content-Security-Policy',page)
        self.assertEqual(len(list((self.root/'new/public').iterdir())),1)
        with self.assertRaises(ValueError):
            self.generate()

    def test_selection_scope(self):
        public, _, _=self.generate(self.selection)
        data=config(public)
        self.assertEqual((data["theme"],data["year"]),("press",2024))
        self.assertEqual([p['date'] for p in data['pieces']],["02.29"])
        self.assertNotIn('PRIVATE_',public)
        self.assertNotIn('private_fixture',public)
        self.assertNotIn('SELECTED_EXCERPT',public)
        raw=public.split('data:image/jpeg;base64,')[1].split('"')[0]
        with Image.open(io.BytesIO(base64.b64decode(raw))) as photo:
            self.assertEqual(len(photo.getexif()),0)
            self.assertEqual(photo.size,(922,635))

    def test_text_alone(self):
        self.selection["picks"]=[dict(id=0,images=[],quote=True)]
        public,_,_=self.generate(self.selection)
        self.assertIn('SELECTED_EXCERPT',public)
        self.assertNotIn('data:image/jpeg;base64,',public)
        self.assertNotIn('PRIVATE_',public)

    def test_reject_mismatched_approval(self):
        for change in ({"export":"wrong"},{"year":2025},{"picks":[dict(id=-1,images=[0],quote=True)]},
                       {"picks":[dict(id=1,images=[1],quote=False)]}):
            with self.assertRaises(ValueError):
                self.generate({**self.selection,**change})
        self.assertFalse((self.root/'new').exists())
        self.assertFalse(list(self.root.glob('.review-*')))

    def test_only_one_note(self):
        data=config(self.generate()[0])
        self.assertEqual(len(data['counts']),365)
        self.assertEqual(len(data['pieces']),1)
        self.assertEqual(data['pieces'][0]['date'],'01.02')
