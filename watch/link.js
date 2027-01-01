/* ============================================================
   تلفزيون الويب على التلفزيون: التحكّم من الجوال عبر السحابة
   يعمل على التلفزيون فقط (يحمّله index.html). لا يحتاج أي جهاز في البيت:
   - أول مرة يطلب رمز ربط سرياً من /api/tv-cmd ويعرضه مرة واحدة (QR ونص).
   - يسحب أوامر الجوال كل ثانية تقريباً ما دام الجوال مفتوحاً، وكل 10 ثوانٍ
     في الخمول (أخفّ على ذاكرة التلفزيون وعلى الخادم)، وينفّذها داخل الصفحة.
   - يرسل حالته: القناة ورقمها، القسم، الصوت، التنزيل، آخر القنوات والمفضّلة.
   الأمر الأقدم من 10 ثوانٍ يُهمل (بتوقيت الخادم).
   ============================================================ */
(function(){
  "use strict";
  var T = window.__tvweb;
  if (!T || window.__tvlink) return;
  var API = "/api/tv-cmd", LKEY = "tvweb.link", RKEY = "tvweb.recent";
  var SITE = /^https?:/.test(location.protocol) ? location.origin : "https://voicetask-swart.vercel.app";
  var FAST = 1200, SLOW = 8500, TTL = 10000;
  var link = read(), timer = null, busy = false, done = [], seen = {}, lastSt = "", lastStAt = 0, paired = false, repaired = false, lastCur = null;

  function read(){ try{ return JSON.parse(localStorage.getItem(LKEY)) || {}; }catch(e){ return {}; } }
  function write(){ try{ localStorage.setItem(LKEY, JSON.stringify(link)); }catch(e){} }
  function post(body){
    return fetch(API, {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body), cache:"no-store"})
      .then(function(r){ return r.json().then(function(j){ j.__status = r.status; return j; }, function(){ return {__status: r.status}; }); });
  }
  function fmt(k){ return k ? k.replace(/(.{4})(?=.)/g, "$1-") : ""; }

  /* ---------- الربط ---------- */
  function pair(revoke){
    return post({op:"pair", revoke: revoke || undefined}).then(function(j){
      if (!j.k) throw new Error(j.error || "pair");
      link = {k: j.k, shown: false}; write(); seen = {};
      return j.k;
    });
  }
  function start(){
    if (link.k){ paired = true; schedule(500); if (!link.shown) show(); return; }
    pair().then(function(){ paired = true; show(); schedule(500); }, function(){ setTimeout(start, 60000); });
  }

  /* ---------- نافذة رمز الربط ---------- */
  var dlg = null;
  function qrSvg(text, cb){
    function make(){
      try{
        var q = window.qrcode(0, "M"); q.addData(text); q.make();
        var n = q.getModuleCount(), m = 2, d = "";
        for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += "M" + (c + m) + " " + (r + m) + "h1v1h-1z";
        cb('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 2*m) + ' ' + (n + 2*m) + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>');
      }catch(e){ cb(""); }
    }
    if (window.qrcode) return make();
    var s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
    s.onload = make; s.onerror = function(){ cb(""); };
    document.head.appendChild(s);
  }
  function show(){
    if (!link.k) return;
    var url = SITE + "/remote/#k=" + link.k;
    if (!dlg){
      dlg = document.createElement("dialog"); dlg.id = "dlgLink";
      dlg.innerHTML = '<form class="dlg" method="dialog" style="text-align:center">' +
        '<h2>اربط جوالك بالتلفزيون</h2>' +
        '<p class="hint">امسح الرمز بكاميرا الآيفون ليفتح الريموت مربوطاً بهذا التلفزيون، من البيت أو من أي مكان.</p>' +
        '<div id="lkQr" style="width:34vh;width:min(240px,34vh);margin:6px auto 12px;background:#fff;border-radius:10px"></div>' +
        '<div style="font:700 26px/1.4 monospace;letter-spacing:2px;direction:ltr" id="lkCode"></div>' +
        '<p class="hint" style="margin-top:8px">أو افتح <b dir="ltr" id="lkSite"></b> واكتب الرمز. الرمز سرّي: من يعرفه يتحكّم بالتلفزيون. يظهر هذا مرة واحدة، ولإظهاره ثانية: ؟ ثم «ربط الجوال».</p>' +
        '<div class="row" style="justify-content:center;gap:10px"><button type="button" class="btn" id="lkNew">رمز جديد (يلغي القديم)</button><button class="btn primary" value="close" id="lkOk">حسناً</button></div>' +
        '</form>';
      document.body.appendChild(dlg);
      dlg.addEventListener("keydown", function(e){
        var k = e.key, code = e.keyCode;
        if (code === 461 || code === 10009 || k === "Escape" || k === "Backspace"){ dlg.close(); e.preventDefault(); }
        else if (k === "ArrowLeft" || k === "ArrowRight"){ (document.activeElement === document.getElementById("lkOk") ? document.getElementById("lkNew") : document.getElementById("lkOk")).focus(); e.preventDefault(); }
      });
      document.getElementById("lkNew").onclick = function(){
        var old = link.k;
        pair(old).then(function(){ fill(); T.toast("رمز جديد: الجوالات المربوطة سابقاً تحتاج ربطاً جديداً"); }, function(){ T.toast("تعذّر إنشاء رمز جديد الآن"); });
      };
    }
    function fill(){
      var u = SITE + "/remote/#k=" + link.k;
      document.getElementById("lkCode").textContent = fmt(link.k);
      document.getElementById("lkSite").textContent = SITE.replace(/^https?:\/\//, "") + "/remote";
      var box = document.getElementById("lkQr"); box.innerHTML = "";
      qrSvg(u, function(svg){ box.innerHTML = svg; box.style.display = svg ? "" : "none"; });
    }
    fill();
    if (!dlg.open){ try{ dlg.showModal(); }catch(e){ dlg.setAttribute("open", ""); } }
    document.getElementById("lkOk").focus();
    link.shown = true; write();
    return url;
  }
  var lb = document.getElementById("btnLink");
  if (lb){ lb.hidden = false; lb.onclick = function(){ var h = document.getElementById("dlgHelp"); if (h && h.open) h.close(); show(); }; }

  /* ---------- الحالة ---------- */
  function recent(){ try{ return JSON.parse(localStorage.getItem(RKEY)) || []; }catch(e){ return []; } }
  function noteRecent(c){
    var r = recent().filter(function(id){ return id !== c.id; });
    r.unshift(c.id); r = r.slice(0, 12);
    try{ localStorage.setItem(RKEY, JSON.stringify(r)); }catch(e){}
  }
  function row(c){ return [T.numberOf(c), String(c.name).slice(0, 60), String(c.group || "").slice(0, 40)]; }
  function buildState(){
    var s = T.state(), c = T.current(), v = T.video;
    if (c && c !== lastCur){ lastCur = c; if (T.numberOf(c) > 0) noteRecent(c); }
    var rc = recent().map(T.byId).filter(Boolean).slice(0, 10).map(row);
    var fv = (s.favs || []).slice(0, 60).map(T.byId).filter(Boolean).map(row);
    return {
      dev: T.deviceId(), v: 1,
      n: c ? T.numberOf(c) : 0, name: c ? String(c.name).slice(0, 120) : "", grp: c ? String(c.group || "").slice(0, 60) : "",
      u: c ? String(c.url).slice(0, 2000) : "",
      sec: s.group === T.ALL ? "الكل" : s.group === T.FAV ? "المفضّلة" : String(s.group || "").slice(0, 60),
      pl: !!(c && !v.paused), vol: Math.round((v.volume || 0) * 100), mu: !!v.muted, fit: s.fit === "fill" ? "fill" : "fit",
      fav: !!(c && s.favs.indexOf(c.id) >= 0), lo: !!(T.isFull() && T.listOpen()), tot: s.channels.length,
      dl: T.dl(), rc: rc, fv: fv,
      sb: T.subInfo ? T.subInfo() : null
    };
  }

  /* ---------- تنفيذ الأوامر ---------- */
  var KEYS = {up:["ArrowUp",38], down:["ArrowDown",40], left:["ArrowLeft",37], right:["ArrowRight",39],
    ok:["Enter",13], back:["GoBack",461], red:["",403], green:["",404], yellow:["",405], blue:["",406], info:["Info",457]};
  function key(name){
    var m = KEYS[name]; if (!m) return;
    var open = document.querySelector("dialog[open]");
    if (open){ // نافذة مفتوحة: رجوع يغلقها، والأسهم وOK تذهب إلى العنصر المحدّد فيها
      if (name === "back"){ open.close(); return; }
      var t = document.activeElement && open.contains(document.activeElement) ? document.activeElement : open;
      if (name === "ok" && t.tagName === "BUTTON"){ t.click(); return; }
      var ev; try{ ev = new KeyboardEvent("keydown", {key: m[0], bubbles: true, cancelable: true}); }catch(e){ ev = document.createEvent("Event"); ev.initEvent("keydown", true, true); ev.key = m[0]; }
      t.dispatchEvent(ev); return;
    }
    T.onKey({key: m[0], keyCode: m[1], target: document.activeElement || document.body, preventDefault: function(){}});
  }
  function findChannel(a){
    var s = T.state(), c = a.n ? (T.byNumber ? T.byNumber(a.n) : s.channels[a.n - 1]) : null;
    if (a.name && (!c || c.name !== a.name)){ // الترقيم قد يتغيّر بعد التنزيل: الاسم أوثق
      var hit = null;
      for (var i = 0; i < s.channels.length; i++){
        var x = s.channels[i];
        if (x.name === a.name){ if (!a.g || x.group === a.g){ hit = x; break; } if (!hit) hit = x; }
      }
      if (hit) c = hit;
    }
    return c;
  }
  function run(cmd){
    var a = cmd.a || {}, v = T.video, s = T.state();
    switch (cmd.c){
      case "play": {
        var c = findChannel(a);
        if (!c){ T.toast("القناة غير موجودة على التلفزيون"); return; }
        var vi = T.view().indexOf(c); if (vi >= 0) T.sel(vi);
        T.play(c); if (T.isFull() && T.listOpen()) T.closeList();
        return;
      }
      case "zap": if (T.isFull() && T.listOpen()) T.closeList(); return T.zap(a.d < 0 ? -1 : 1);
      case "key": return key(a.k);
      case "digit": return T.typeDigit(String(a.d));
      case "list": if (!T.isFull()) T.setFull(true); return T.listOpen() && T.isFull() ? T.closeList() : T.openList();
      case "guide": return T.openGuide(T.current() || T.view()[T.sel()]);
      case "group":
        if (!T.isFull()) T.setFull(true);
        T.openList(); T.setGroup(a.g === "__fav" ? T.FAV : a.g === "__all" || !a.g ? T.ALL : a.g);
        return T.toast(a.g === "__fav" ? "★ المفضّلة" : a.g && a.g !== "__all" ? a.g : "كل القنوات");
      case "fav": {
        var cur = T.current(); if (!cur) return T.toast("لا توجد قناة معروضة");
        var isFav = s.favs.indexOf(cur.id) >= 0;
        if (typeof a.on !== "boolean" || a.on !== isFav) T.toggleFav();
        return;
      }
      case "fit": return T.toggleFit();
      case "subs": return T.cycleSubs && T.cycleSubs();
      case "vol":
        v.muted = false; v.volume = Math.max(0, Math.min(1, Math.round((v.volume + (a.d < 0 ? -0.1 : 0.1)) * 10) / 10));
        return T.toast("الصوت " + Math.round(v.volume * 100) + "%");
      case "mute": v.muted = !v.muted; return T.toast(v.muted ? "كتم الصوت" : "الصوت يعمل");
      case "pause": if (v.paused){ var p = v.play(); if (p && p.catch) p.catch(function(){}); T.toast("تشغيل"); } else { v.pause(); T.toast("إيقاف مؤقت"); } return;
      case "last": { var pr = T.byId(s.prev); if (pr) T.play(pr); return; }
      case "reload": setTimeout(function(){ location.reload(); }, 400); return;
    }
  }

  /* ---------- السحب ---------- */
  function schedule(ms){ clearTimeout(timer); timer = setTimeout(poll, ms); }
  function poll(){
    if (!link.k || busy) return;
    if (document.hidden){ schedule(SLOW); return; }
    busy = true;
    var body = {op:"tv", k: link.k}, st = buildState(), sj = JSON.stringify(st);
    if (sj !== lastSt || Date.now() - lastStAt > 60000) body.st = st;
    if (done.length) body.done = done.slice(0, 40);
    var sentDone = done.length;
    post(body).then(function(j){
      busy = false;
      if (j.__status === 401){ // أُلغي الربط من الجوال أو مُسح: رمز جديد يظهر على الشاشة
        link = {}; write();
        if (!repaired){ repaired = true; pair().then(function(){ show(); schedule(500); }, function(){ schedule(60000); }); }
        return;
      }
      if (!j.now){ schedule(j.__status === 429 ? 5000 : 15000); return; }
      if (body.st){ lastSt = sj; lastStAt = Date.now(); }
      done = done.slice(sentDone);
      var ran = false;
      (j.cmds || []).forEach(function(cmd){
        if (seen[cmd.id]) return;
        seen[cmd.id] = j.now;
        if (j.now - cmd.t > TTL) return;  // أمر قديم: يُهمل
        try{ run(cmd); }catch(e){}
        done.push(cmd.id); ran = true;
      });
      for (var id in seen) if (j.now - seen[id] > 60000) delete seen[id];
      schedule(ran ? 250 : j.fast ? FAST : SLOW);
    }, function(){ busy = false; schedule(15000); });
  }
  document.addEventListener("visibilitychange", function(){ if (!document.hidden) schedule(300); });

  window.__tvlink = {show: show, poll: poll, code: function(){ return link.k || ""; }};
  start();
})();
