<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>私人选片 · JK-YearsReview</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f6f5ef;color:#21221e;font:16px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
main,header{width:min(880px,91vw);margin:auto}
header{position:sticky;top:0;z-index:1;background:#f6f5ef;border-bottom:2px solid;padding:28px 0 14px}
header>div{display:flex;gap:14px;align-items:center;justify-content:space-between}
h1{margin:0;font-size:26px;letter-spacing:-.03em;font-weight:600}
p{font-size:14px;margin:10px 0 20px;color:#54544d}
button,select,input{font:inherit;cursor:pointer;color:inherit;accent-color:#a23418}
button,select{border:1px solid #a4a39b;border-radius:3px;background:transparent;padding:7px 12px}
button:disabled{opacity:.55;cursor:default}
button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #156288;outline-offset:3px}
#download{background:#292a27;color:#fff;font-size:14px;border-color:#292a27}
header output{margin-left:auto;font-size:14px;font-variant-numeric:tabular-nums}
#hint{color:#9d3316;font-size:14px}
article{display:grid;grid-template-columns:140px 1fr;gap:18px;padding:24px 0;border-bottom:1px solid #d1d1c9;content-visibility:auto;contain-intrinsic-size:auto 106px}
time{font-variant-numeric:tabular-nums;font-size:14px;color:#68665e}
label{display:flex;align-items:flex-start;gap:10px;cursor:pointer;overflow-wrap:anywhere}
input{width:18px;height:18px;flex:none;margin:4px 0}
figure{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0 0}
figure label{position:relative}
figure input{position:absolute;top:6px;left:10px}
img{width:122px;height:122px;object-fit:contain;background:#e7e6df}
input:checked+img{outline:3px solid #a23418;outline-offset:1px}
nav{display:flex;justify-content:space-between;align-items:center;margin:24px 0 64px}
@media(max-width:580px){header>div{gap:7px;flex-wrap:wrap}article{grid-template-columns:1fr;gap:8px}h1{font-size:21px}header{padding:12px 0}p{margin:6px 0 10px}button,select{padding:6px 8px;font-size:14px}img{width:95px;height:95px}}
</style>
</head>
<body>
<header><div><h1>私人选片</h1><button id="download" disabled>下载选片清单</button></div>
<p>只勾选愿意公开的摘句和照片。每条最多 8 张，截图中的人名、定位也会被看见。将下载的清单交给同一技能生成分享页。</p>
<div><select id="month" aria-label="月份"><option value="">全年</option></select>
<label><input type="checkbox" id="pics">有图</label><label><input type="checkbox" id="checked">已选</label>
<output id="count"></output></div><div role="status" id="hint"></div></header>
<main><section id="list"></section><nav><button id="prev">上一页</button><span id="pages"></span><button id="next">下一页</button></nav></main>
<script>
const input=/*INPUT*/;
const $=s=>document.getElementById(s);
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const picks=new Map(), per=32;
let page=0;
const entries=input.entries.filter(r=>r.quote||r.images.length);
for(const n of [...new Set(entries.map(r=>r.time.slice(5,7)))])$("month").add(new Option(Number(n)+" 月",n));
function refresh(){
  $("count").textContent=picks.size+" / 36 条";
  $("download").disabled=!picks.size;
}
function draw(){
  const rows=entries.filter(r=>(!$("month").value||r.time.slice(5,7)===$("month").value)&&(!$("pics").checked||r.images.length)&&(!$("checked").checked||picks.has(r.id)));
  const total=Math.max(1,Math.ceil(rows.length/per));
  page=Math.min(page,total-1);
  $("list").replaceChildren();
  if(!rows.length)$("list").append(node("p","没有符合条件的摘句或照片。"));
  for(const r of rows.slice(page*per,(page+1)*per)){
    const article=node("article"),content=node("div");
    article.append(node("time",r.time.slice(0,16)),content);
    function add(target,i,child){
      const label=node("label"),box=node("input"),current=picks.get(r.id);
      box.type="checkbox";box.checked=!!current&&(i<0?current.quote:current.images.includes(i));
      box.addEventListener("change",()=>{
        const selection=picks.get(r.id)||{id:r.id,images:[],quote:false};
        $("hint").textContent="";
        if((picks.size===36&&!picks.has(r.id))||(i>=0&&box.checked&&selection.images.length===8)){
          $("hint").textContent="最多选择 36 条笔记，每条最多 8 张。";box.checked=false;return;
        }
        if(i<0)selection.quote=box.checked;
        else if(box.checked)selection.images.push(i);
        else selection.images=selection.images.filter(k=>k!==i);
        if(selection.quote||selection.images.length)picks.set(r.id,selection);
        else {picks.delete(r.id);if($("checked").checked)draw()}
        refresh();
      });
      label.append(box,child);target.append(label)
    }
    if(r.quote)add(content,-1,node("span",r.quote));
    if(r.images.length){
      const figure=node("figure");content.append(figure);
      r.images.forEach((src,i)=>{const img=node("img");img.loading="lazy";img.src=src;img.alt="照片 "+(i+1);add(figure,i,img)});
    }
    $("list").append(article);
  }
  $("prev").disabled=page===0;$("next").disabled=page===total-1;
  $("pages").textContent=(page+1)+" / "+total;
  refresh();window.scrollTo(0,0);
}
for(const id of ["month","pics","checked"])$(id).onchange=()=>{page=0;draw()};
$("prev").onclick=()=>{page--;draw()};$("next").onclick=()=>{page++;draw()};
$("download").onclick=()=>{
  const blob=new Blob([JSON.stringify({export:input.export,year:input.year,theme:input.theme,picks:[...picks.values()]})],{type:'application/json'});
  const a=node("a");a.href=URL.createObjectURL(blob);a.download="selection-"+input.year+".json";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
};
draw();
</script></body></html>
