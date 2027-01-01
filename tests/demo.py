"""Make a fictional year of studio notes for isolated demos and browser tests."""
import datetime as dt
from pathlib import Path
from html import escape
from zipfile import ZipFile, ZIP_DEFLATED
import io
import random
import sys
import math


def chart(month):
    # Geometric test plates rendered from parametric curves.
    from PIL import Image, ImageDraw
    bg, fg, line = [
        ('#b44732','#f5d999','#eedac1'), ('#9cb8ba','#111d32','#f2eed1'),
        ('#f0ce91','#b44422','#211d17'), ('#102f28','#9fc6a5','#e6edab'),
        ('#232036','#b2b7fa','#ffffff'), ('#e0d9c8','#23201f','#ab4d3c'),
    ][month%6]
    w, h = [(580,775), (800,540), (710,710)][month%3]
    im=Image.new('RGB',(w,h),bg)
    pen=ImageDraw.Draw(im)
    pen.rectangle((19,19,w-20,h-20),outline=fg,width=1)
    for i in range(45):
        radius=min(w,h) * (.15+.0056*i)
        spin=math.pi*i/140
        xy=[]
        for j in range(241):
            u=math.pi*j/120
            v=radius*(.87+.128*math.sin((month+2)*u+spin*4))
            xy.append((w/2+v*math.cos(u+spin),h/2+v*math.sin(u+spin)))
        pen.line(xy,fill=fg if i%4 else line,width=2)
    data=io.BytesIO()
    im.save(data,format='PNG')
    return data.getvalue()


def fixture(path, graphics=True):
    rng=random.Random(86)
    rows=[]
    ideas=['第一次用直尺画圆。','把二月最后一天印了两遍。','换成黄色纸，再看阴影。','让线条从纸的背后绕回来。',
           '把节拍器的声音画下来。','第七版，留下了铅笔线。','给空白的地方量了尺寸。','沿着折痕剪开。',
           '把旧图倒过来挂了一星期。','九个圆共享一个圆心。','版画的毛边也很好看。','最后一张留给明年的第一天。']
    with ZipFile(path,'w',ZIP_DEFLATED) as z:
        for i in range(366):
            d=dt.date(2024,1,1)+dt.timedelta(days=i)
            for j in range(rng.choice([0,1,2,2,3,4,5,10])):
                rows.append((str(d)+f' 12:{j:02}:11','工作纸 · '+str(i+1)+' / '+str(j+1),''))
            m=d.month
            if d.day==([8,29,15,21,25,12,3,28,13,20,14,31][m-1]):
                media=''
                if graphics:
                    z.writestr(f'files/{m}.png',chart(m))
                    media=f'<img src="files/{m}.png">'
                rows.append((str(d)+' 21:43:00',ideas[m-1],media))
        z.writestr('notes.html','<html><body>'+''.join(
            f'<div class="memo"><div class="time">{date}</div><div class="content"><p>{escape(body)}</p></div><div class="files">{files}</div></div>'
            for date, body, files in sorted(rows,reverse=True))+'</body></html>')


if __name__=='__main__':
    fixture(Path(sys.argv[1]))
