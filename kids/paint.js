// ============================================================
// تلوين ورسم «بندق»: كله على الجهاز، من غير نت ولا رصيد
// الورقة طبقتين: الألوان تحت، وخطوط الرسمة فوقيها فماتتمسحش
// الاستخدام: KidsPaint.init({onPage,onLeave,onClose}) وبعدها KidsPaint.open()
// ============================================================
window.KidsPaint=(function(){
  "use strict";
  var SIZE=1000, UNDO=8, KEEP=8, KEY="kids_art";
  var COLORS=[["#e53935","أحمر"],["#fb8c00","برتقالي"],["#fdd835","أصفر"],["#7cb342","أخضر فاتح"],["#2e7d32","أخضر"],["#29b6f6","أزرق فاتح"],
    ["#1e4fd8","أزرق"],["#8e44ec","بنفسجي"],["#ff6fae","وردي"],["#8d5a34","بني"],["#f7cba3","لون البشرة"],["#222222","أسود"]];
  function e(x,y,rx,ry){ ry=ry||rx; return "M"+(x-rx)+" "+y+"a"+rx+" "+ry+" 0 1 0 "+2*rx+" 0a"+rx+" "+ry+" 0 1 0 "+(-2*rx)+" 0Z"; }
  // s: شكل بيغطي اللي تحته، l: خط، f: أسود. اللوحة 200×200 والترتيب من ورا لقدام
  var PAGES=[
    ["سمكة",[["s","M142 100 L188 62 Q178 100 188 138 Z"],["s","M70 66 Q96 26 126 64 Z"],["s","M84 136 Q98 168 120 134 Z"],["s",e(88,100,68,44)],
      ["l","M62 62 Q82 100 62 138"],["l","M94 76 q12 12 0 24 M94 100 q12 12 0 24 M118 82 q10 10 0 20 M118 102 q10 10 0 18"],["s",e(44,90,9)],["f",e(42,90,4)],["l","M24 114 q12 8 22 2"]]],
    ["قطة",[["s","M138 160 Q190 168 180 116 Q174 98 160 110 Q166 140 132 138 Z"],["s","M64 122 Q40 188 74 190 H126 Q160 188 136 122 Z"],["s",e(100,158,20,24)],["s",e(78,188,16,8)],["s",e(122,188,16,8)],
      ["s","M54 66 L50 16 L90 42 Z"],["s","M146 66 L150 16 L110 42 Z"],["s",e(100,80,54,46)],["f",e(80,74,6,8)],["f",e(120,74,6,8)],["s","M93 90 h14 l-7 8 Z"],["l","M100 98 q-8 12 -18 4 M100 98 q8 12 18 4 M62 90 l-28 -6 M62 98 l-28 4 M138 90 l28 -6 M138 98 l28 4"]]],
    ["فراشة",[["s","M100 94 Q52 6 22 40 Q4 92 96 106 Z"],["s","M100 94 Q148 6 178 40 Q196 92 104 106 Z"],["s","M98 108 Q24 112 36 156 Q60 190 100 124 Z"],["s","M102 108 Q176 112 164 156 Q140 190 100 124 Z"],
      ["s",e(50,62,15)],["s",e(150,62,15)],["s",e(62,142,11)],["s",e(138,142,11)],["l","M96 62 Q88 36 72 30 M104 62 Q112 36 128 30"],["s",e(100,112,9,46)],["s",e(100,62,13)],["f",e(95,60,2)],["f",e(105,60,2)],["l","M94 67 q6 5 12 0"]]],
    ["عربية",[["s","M46 92 L66 50 Q70 44 78 44 H126 Q134 44 138 50 L160 92 Z"],["s","M60 88 L76 56 H98 V88 Z"],["s","M106 88 V56 H128 L146 88 Z"],["s","M14 108 Q14 90 32 90 H168 Q188 90 188 112 V138 Q188 146 180 146 H22 Q14 146 14 138 Z"],
      ["l","M102 92 V144"],["l","M84 106 h12 M134 106 h12"],["s",e(180,114,7)],["s",e(54,146,24)],["s",e(54,146,11)],["s",e(148,146,24)],["s",e(148,146,11)]]],
    ["بيت",[["s",e(34,36,18)],["s","M130 62 V24 H150 V78 Z"],["s","M40 92 H160 V180 H40 Z"],["s","M24 94 L100 28 L176 94 Z"],["s",e(100,70,11)],["s","M84 180 V134 Q100 116 116 134 V180 Z"],["f",e(109,156,2.5)],
      ["s","M50 108 H74 V132 H50 Z"],["l","M62 108 V132 M50 120 H74"],["s","M126 108 H150 V132 H126 Z"],["l","M138 108 V132 M126 120 H150"],["l","M10 180 H190"]]],
    ["وردة",[["s","M96 110 H104 V190 H96 Z"],["s","M98 166 Q50 166 44 132 Q90 130 98 166 Z"],["s","M102 156 Q150 156 156 122 Q110 120 102 156 Z"],
      ["s",e(100,32,19,22)],["s",e(138,54,22,19)],["s",e(138,90,22,19)],["s",e(100,112,19,22)],["s",e(62,90,22,19)],["s",e(62,54,22,19)],["s",e(100,72,24)],["f",e(92,68,3)],["f",e(108,68,3)],["l","M90 78 q10 9 20 0"]]],
    ["تفاح",[["s","M96 54 Q92 32 102 18 L110 22 Q102 36 104 54 Z"],["s","M106 40 Q124 12 154 26 Q140 52 106 40 Z"],["s","M100 56 Q70 34 42 58 Q18 86 38 138 Q56 186 82 182 Q100 174 118 182 Q144 186 162 138 Q182 86 158 58 Q130 34 100 56 Z"],["l","M48 82 Q38 98 46 120"]]],
    ["ديناصور",[["s","M72 150 V184 H92 V150 Z"],["s","M114 150 V184 H134 V146 Z"],["s","M22 148 Q48 146 62 122 Q84 80 118 88 L120 54 Q120 24 152 24 Q186 26 184 50 Q182 66 154 66 L150 116 Q148 154 120 160 H72 Q36 162 22 148 Z"],
      ["s","M62 122 L54 100 L76 102 Z"],["s","M80 99 L78 76 L98 88 Z"],["s","M98 132 Q120 124 128 154 Q104 166 92 156 Z"],["f",e(154,42,4)],["l","M164 56 q10 0 16 -6"],["s","M138 92 Q166 88 164 106 Q160 114 152 105 Q146 102 136 105 Z"],["s",e(92,120,7)],["s",e(112,108,6)]]],
    ["مركب",[["s",e(34,36,16)],["s","M102 24 H108 V128 H102 Z"],["s","M112 30 Q166 70 168 118 H112 Z"],["s","M98 42 Q62 76 54 118 H98 Z"],["s","M108 24 L134 14 L108 8 Z"],["s","M22 128 H180 Q168 168 142 168 H60 Q34 168 22 128 Z"],["s",e(74,146,7)],["s",e(102,146,7)],["s",e(130,146,7)],
      ["l","M8 176 q12 -12 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t18 0"]]],
    ["بندق",[["s","M78 168 h16 v18 h-16 Z"],["s","M106 168 h16 v18 h-16 Z"],["s",e(84,188,15,7)],["s",e(116,188,15,7)],["s","M40 112 h14 v42 a7 9 0 0 1 -14 0 Z"],["s","M146 112 h14 v42 a7 9 0 0 1 -14 0 Z"],["l","M100 26 V14"],["s",e(100,10,6)],
      ["s","M70 104 H130 Q146 104 146 120 V156 Q146 172 130 172 H70 Q54 172 54 156 V120 Q54 104 70 104 Z"],["s","M72 116 H128 V160 H72 Z"],["s","M84 26 H116 Q148 26 148 58 V72 Q148 102 116 102 H84 Q52 102 52 72 V58 Q52 26 84 26 Z"],["s","M84 40 H116 Q136 40 136 56 V72 Q136 88 116 88 H84 Q64 88 64 72 V56 Q64 40 84 40 Z"],
      ["s",e(84,60,9)],["s",e(116,60,9)],["s","M88 74 h24 v7 h-24 Z"],["s","M100 150 Q76 136 86 126 Q94 120 100 130 Q106 120 114 126 Q124 136 100 150 Z"]]]
  ];
  // أرقام الدرس: الرقم مفرّغ، وتحته عدده دواير
  for(var n=1;n<=10;n++) PAGES.push(["رقم "+ar(n),{n:n}]);
  var DIGITS=["","M46 10 Q54 50 54 92","M32 11 Q44 50 44 92 M36 26 Q42 42 58 40 Q75 38 75 13","M20 11 Q31 50 31 92 M24 27 Q30 42 41 39 Q51 36 51 15 M51 15 Q51 41 65 39 Q80 37 80 12",
    "M70 12 Q33 16 33 33 Q33 48 62 48 Q30 50 30 70 Q30 93 72 86","M50 11 Q22 44 22 64 Q22 91 50 91 Q78 91 78 64 Q78 44 50 11 Z","M26 14 Q46 25 65 12 Q64 54 73 92","M24 12 Q42 50 50 91 Q58 50 76 12","M24 91 Q42 52 50 11 Q58 52 76 91",
    "M68 31 A20 20 0 1 0 48 51 Q62 51 68 44 M68 31 Q67 62 75 92","M22 10 Q30 50 30 92 M70 52 h.1"];
  function ar(n){ return String(n).replace(/\d/g,function(d){ return "٠١٢٣٤٥٦٧٨٩"[d]; }); }

  function el(t,c,p){ var x=document.createElement(t); if(c) x.className=c; if(p) p.appendChild(x); return x; }
  function btn(p,c,t,label,f){ var b=el("button",c,p); b.type="button"; b.textContent=t; b.setAttribute("aria-label",label); b.addEventListener("click",f); return b; }

  var root, list, work, hold, paper, colors, lines, cx, lx, hooks={}, page=null, color=COLORS[0][0], tool="fill", undo=[], touched=false, strokes={}, palette=[], tools={}, undoBtn;

  function drawLines(g,p,size){
    g.save(); g.clearRect(0,0,size,size); g.scale(size/200,size/200); g.lineWidth=3.2; g.lineJoin=g.lineCap="round"; g.strokeStyle=g.fillStyle="#1d2a33";
    function shape(k,path){
      if(k==="f"){ g.fill(path); return; }
      if(k==="s"){ g.globalCompositeOperation="destination-out"; g.fill(path); g.globalCompositeOperation="source-over"; }
      g.stroke(path);
    }
    if(Array.isArray(p[1])) p[1].forEach(function(s){ shape(s[0],new Path2D(s[1])); });
    else if(p[1]){
      // الرقم مرسوم هنا مش من خط الجهاز: خط تخين مفرّغ من جوّه
      var n=p[1].n, rows=n>5?2:1, k=rows>1?1.02:1.3, d=new Path2D(DIGITS[n]);
      g.save(); g.translate(100-50*k,rows>1?6:8); g.scale(k,k); g.lineWidth=17; g.stroke(d); g.globalCompositeOperation="destination-out"; g.lineWidth=17-6.4/k; g.stroke(d); g.restore();
      for(var i=0;i<n;i++){ var r=i<5?0:1, w=r?n-5:Math.min(n,5); shape("s",new Path2D(e(100+((i%5)-(w-1)/2)*36,rows>1?134+r*38:166,15))); }
    }
    g.restore();
  }

  function build(){
    root=el("div","paint",document.body); root.id="paint"; root.hidden=true;
    // ١) اختيار الصورة
    list=el("div","paintList",root);
    var top=el("div","paintTop",list); btn(top,"pBtn","🏠","رجوع لبندق",close); el("h2","",top).textContent="🎨 هنلوّن إيه؟"; el("span","pBtn ghost",top);
    var grid=el("div","paintGrid",list);
    btn(grid,"pCard blank","✏️","ورقة بيضا للرسم",function(){ load(["ورقة بيضا",null]); }).appendChild(el("small")).textContent="ارسم";
    PAGES.forEach(function(p){
      var b=btn(grid,"pCard","",p[0],function(){ load(p); }), c=el("canvas","",b); c.width=c.height=220; drawLines(c.getContext("2d"),p,220);
    });
    // ٢) الورقة
    work=el("div","paintWork",root);
    var bar=el("div","paintTop",work); btn(bar,"pBtn","🖼️","صور تانية",function(){ keep(); show(false); }); el("h2","",bar).id="paintName"; btn(bar,"pBtn","🏠","رجوع لبندق",close);
    hold=el("div","paintHold",work); paper=el("div","paper",hold);
    colors=el("canvas","",paper); lines=el("canvas","",paper); colors.width=colors.height=lines.width=lines.height=SIZE;
    cx=colors.getContext("2d",{willReadFrequently:true}); lx=lines.getContext("2d",{willReadFrequently:true});
    var pal=el("div","paintColors",work);
    COLORS.forEach(function(k){ var b=btn(pal,"pColor","",k[1],function(){ color=k[0]; if(tool==="erase") tool=page&&page[1]?"fill":"brush"; paintUi(); }); b.style.background=k[0]; b.dataset.c=k[0]; palette.push(b); });
    var tl=el("div","paintTools",work);
    [["fill","🪣","لوّن بلمسة"],["brush","🖌️","فرشة تخينة"],["pen","✏️","قلم رفيع"],["erase","🧽","أستيكة"]].forEach(function(k){
      tools[k[0]]=btn(tl,"pTool",k[1],k[2],function(){ tool=k[0]; paintUi(); }); tools[k[0]].dataset.tool=k[0]; });
    undoBtn=btn(tl,"pTool","↩️","رجّع اللي فات",function(){ var u=undo.pop(); if(u) cx.putImageData(u,0,0); paintUi(); });
    btn(tl,"pTool","🗑️","امسح الورقة",function(){ if(!touched) return; keep(); snap(); cx.clearRect(0,0,SIZE,SIZE); touched=false; paintUi(); });
    paper.addEventListener("pointerdown",down); paper.addEventListener("pointermove",move);
    ["pointerup","pointercancel"].forEach(function(t){ paper.addEventListener(t,function(v){ delete strokes[v.pointerId]; }); });
    paper.addEventListener("touchstart",function(v){ v.preventDefault(); },{passive:false}); // الصفحة ماتتحركش ولا تكبر
    window.addEventListener("resize",fit);
  }
  function paintUi(){
    palette.forEach(function(b){ b.setAttribute("aria-pressed",tool!=="erase"&&b.dataset.c===color?"true":"false"); });
    Object.keys(tools).forEach(function(k){ tools[k].setAttribute("aria-pressed",k===tool?"true":"false"); });
    undoBtn.disabled=!undo.length;
  }
  function fit(){ if(work.hidden||root.hidden) return; var s=Math.floor(Math.min(hold.clientWidth,hold.clientHeight)); paper.style.width=paper.style.height=s+"px"; }
  function show(w){ work.hidden=!w; list.hidden=w; if(w) fit(); }
  function load(p){
    page=p; undo=[]; touched=false; strokes={}; tool=p[1]?"fill":"brush"; cx.clearRect(0,0,SIZE,SIZE); drawLines(lx,p,SIZE);
    document.getElementById("paintName").textContent=p[0]; show(true); paintUi(); if(hooks.onPage) hooks.onPage(p[0],!p[1]);
  }
  function snap(){ undo.push(cx.getImageData(0,0,SIZE,SIZE)); if(undo.length>UNDO) undo.shift(); }
  function at(v){ var r=paper.getBoundingClientRect(); return [(v.clientX-r.left)*SIZE/r.width,(v.clientY-r.top)*SIZE/r.height]; }

  function down(v){
    if(v.button) return; var p=at(v); if(p[0]<0||p[1]<0||p[0]>=SIZE||p[1]>=SIZE) return;
    if(tool==="fill"){ flood(Math.floor(p[0]),Math.floor(p[1])); return; }
    if(!Object.keys(strokes).length) snap(); // كذا صباع مع بعض = خطوة واحدة
    try{ paper.setPointerCapture(v.pointerId); }catch(x){}
    strokes[v.pointerId]=p; touched=true; line(p,p); paintUi();
  }
  function move(v){
    var a=strokes[v.pointerId]; if(!a) return;
    (v.getCoalescedEvents&&v.getCoalescedEvents().length?v.getCoalescedEvents():[v]).forEach(function(x){ var b=at(x); line(a,b); a=b; }); strokes[v.pointerId]=a;
  }
  function line(a,b){
    cx.save(); cx.globalCompositeOperation=tool==="erase"?"destination-out":"source-over"; cx.strokeStyle=color; cx.lineCap="round"; cx.lineWidth=tool==="erase"?80:tool==="pen"?14:44;
    cx.beginPath(); cx.moveTo(a[0],a[1]); cx.lineTo(b[0],b[1]+.01); cx.stroke(); cx.restore();
  }
  // يملا المساحة لحد الخطوط. في الورقة البيضا: لحد اللي رسمه هو
  function flood(x,y){
    var img=cx.getImageData(0,0,SIZE,SIZE), d=new Uint32Array(img.data.buffer), wall=new Uint8Array(SIZE*SIZE), i;
    if(page[1]){ var l=lx.getImageData(0,0,SIZE,SIZE).data; for(i=0;i<wall.length;i++) if(l[i*4+3]>190) wall[i]=1; }
    else { var b=img.data, s=(y*SIZE+x)*4, r0=b[s],g0=b[s+1],b0=b[s+2],a0=b[s+3];
      for(i=0;i<wall.length;i++){ var q=i*4; if(Math.abs(b[q+3]-a0)>140||(a0>60&&Math.abs(b[q]-r0)+Math.abs(b[q+1]-g0)+Math.abs(b[q+2]-b0)>90)) wall[i]=1; } }
    var start=y*SIZE+x;
    if(wall[start]){ // الصباع جه على الخط نفسه: أقرب مساحة جنبه
      for(var r=2,f=-1;r<=14&&f<0;r+=2) for(var k=0;k<8;k++){ var nx=Math.round(x+r*Math.cos(k*Math.PI/4)), ny=Math.round(y+r*Math.sin(k*Math.PI/4)); if(nx>=0&&ny>=0&&nx<SIZE&&ny<SIZE&&!wall[ny*SIZE+nx]){ f=ny*SIZE+nx; break; } }
      if(f<0) return; start=f;
    }
    snap();
    var c=parseInt(color.slice(1),16), v=(0xff000000|((c&255)<<16)|(c&0xff00)|(c>>16))>>>0, st=[start];
    while(st.length){
      var p=st.pop(); if(wall[p]) continue; var row=p-p%SIZE, a=p, z=p;
      while(a>row&&!wall[a-1]) a--; while(z<row+SIZE-1&&!wall[z+1]) z++;
      var up=false, dn=false;
      for(i=a;i<=z;i++){
        wall[i]=2; d[i]=v;
        if(i>=SIZE){ if(!wall[i-SIZE]){ if(!up){ st.push(i-SIZE); up=true; } } else up=false; }
        if(i<SIZE*(SIZE-1)){ if(!wall[i+SIZE]){ if(!dn){ st.push(i+SIZE); dn=true; } } else dn=false; }
      }
    }
    // بكسل زيادة تحت الخط عشان مايبانش فراغ أبيض
    for(var t=0;t<2;t++){ var m=3+t; for(i=SIZE;i<wall.length-SIZE;i++) if(wall[i]===1&&(wall[i-1]===m-1||wall[i+1]===m-1||wall[i-SIZE]===m-1||wall[i+SIZE]===m-1)){ wall[i]=m; d[i]=v; } }
    cx.putImageData(img,0,0); touched=true; paintUi();
  }

  // ---------- آخر الرسومات، بتظهر في صفحة بابا ----------
  function saved(){ try{ var a=JSON.parse(localStorage.getItem(KEY)); if(Array.isArray(a)) return a; }catch(x){} return []; }
  function keep(){
    if(!page||!touched) return; var c=document.createElement("canvas"); c.width=c.height=480; var g=c.getContext("2d");
    g.fillStyle="#fff"; g.fillRect(0,0,480,480); g.drawImage(colors,0,0,480,480); g.drawImage(lines,0,0,480,480);
    var a=saved().concat({at:Date.now(),name:page[0],src:c.toDataURL("image/jpeg",.8)}).slice(-KEEP); touched=false;
    while(a.length){ try{ localStorage.setItem(KEY,JSON.stringify(a)); break; }catch(x){ a.shift(); } }
  }

  function open(){ if(!root) build(); if(!root.hidden) return; root.hidden=false; show(false); list.scrollTop=0; }
  function close(){ if(!root||root.hidden) return; keep(); page=null; undo=[]; root.hidden=true; if(hooks.onClose) hooks.onClose(); }
  return {init:function(h){ hooks=h||{}; }, open:open, close:close, isOpen:function(){ return !!root&&!root.hidden; }, keep:keep, saved:saved, clear:function(){ localStorage.removeItem(KEY); }, pages:PAGES.length};
})();
