/* ============================================================
   ريموت تلفزيون الويب — الكود المشترك
   يستخدمه: صفحة /remote (تطبيق على الشاشة الرئيسية، من أي مكان)
            وشاشة «تلفزيون الويب» في ريموت البيت tv.html (تحمّله من الموقع)
   ثلاث طرق، والريموت يختار الأفضل تلقائياً لكل أمر:
     مباشر  — من ريموت البيت: أزرار SSAP إلى التلفزيون (إن سمح بها)
     سحابة  — /api/tv-cmd: صفحة القنوات على التلفزيون تسحب الأوامر وتنفّذها
     جسر    — خادم البيت يسحب أوامر التلفزيون كله من السحابة (إن كان شغّالاً)
   الاستخدام: WebTVRemote.mount(عنصر, {direct, server, store, toast, buzz, active})
   ============================================================ */
(function(){
  "use strict";
  if (window.WebTVRemote) return;
  var DEF_SITE = "https://voicetask-swart.vercel.app";
  var ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  var CSS = [
    ".wtr{display:block}",
    ".wtr .panel{margin-bottom:12px}",
    ".wtr-top{}",
    ".wtr-stat{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:13px}",
    ".wtr-pill{border-radius:999px;padding:3px 10px;background:var(--surface-2);border:1px solid var(--line);font-weight:700;white-space:nowrap}",
    ".wtr-pill.on{background:var(--accent-dim);border-color:var(--accent)}",
    ".wtr-dot{width:10px;height:10px;border-radius:50%;background:var(--muted);flex:none}",
    ".wtr-dot.ok{background:var(--ok)}.wtr-dot.bad{background:var(--danger)}",
    ".wtr-tvst{color:var(--muted);min-width:0;flex:1}",
    ".wtr-now{display:flex;align-items:baseline;gap:8px;margin:10px 0 4px;min-width:0}",
    ".wtr-now b{font-size:18px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}",
    ".wtr-now small{color:var(--muted);white-space:nowrap}",
    ".wtr-ack{font-size:12.5px;color:var(--muted);min-height:18px}",
    ".wtr-ack.ok{color:var(--ok)}.wtr-ack.bad{color:var(--warn)}",
    ".wtr-acts{display:flex;gap:8px;margin-top:6px}.wtr-acts .btn{flex:1;padding:11px 8px;font-size:14px;margin:0}",
    ".wtr .wt-row .key{min-width:0;padding:0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".wtr .key[disabled],.wtr .btn[disabled]{opacity:.35;pointer-events:none}",
    ".wtr-need{font-size:12.5px;color:var(--warn);margin:0 0 10px}",
    ".wtr-sel{width:100%;background:var(--surface-2);border:1px solid var(--line);border-radius:12px;color:var(--text);padding:10px;font:inherit;font-size:13px;margin-top:8px}",
    ".wtr-list button.wait .t::after{content:' ⏳'}.wtr-list button.done .t::after{content:' ✓';color:var(--ok)}",
    ".wtr-shot{width:100%;border-radius:12px;background:#000;display:block;margin-top:8px;aspect-ratio:16/9;object-fit:contain}",
    ".wtr-code{font:700 17px/1.6 ui-monospace,monospace;letter-spacing:1px;direction:ltr;text-align:center;word-break:break-all}",
    ".wtr input.wtr-in{width:100%;box-sizing:border-box;direction:ltr;text-align:center;letter-spacing:1px;text-transform:uppercase}",
    ".wtr-apps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:10px}",
    ".wtr-apps .key{height:48px;font-size:13.5px}",
    ".wtr-tabs{display:flex;gap:8px;margin:0 0 12px;position:sticky;top:0;z-index:3;background:var(--bg);padding:4px 0}",
    ".wtr-tabs button{flex:1;min-width:0;background:var(--surface-2);border:1px solid var(--line);color:var(--text);border-radius:14px;padding:12px 6px;font:inherit;font-size:14.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".wtr-tabs button.on{background:var(--accent);border-color:transparent;color:#fff}",
    ".wtr-h{font-size:13px;color:var(--muted);margin:16px 0 8px;font-weight:700}",
    ".wtr-pad{height:180px;border:1px dashed var(--line);border-radius:14px;background:var(--surface-2);display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:12.5px;text-align:center;padding:10px;touch-action:none;user-select:none;-webkit-user-select:none}",
    ".wtr-pad.active{border-color:var(--accent);background:var(--surface-3)}",
    ".wtr-pad.off{opacity:.35;pointer-events:none}",
    ".wtr-nums{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:10px}",
    ".wtr-nums .key{height:50px;font-size:17px}",
    ".wtr-txt{display:flex;gap:8px;margin-bottom:10px}.wtr-txt input{flex:1;min-width:0;direction:rtl;text-align:start}"
  ].join("\n");

  function lsStore(prefix){
    return {
      get: function(k){ try{ return localStorage.getItem(prefix + k); }catch(e){ return null; } },
      set: function(k, v){ try{ localStorage.setItem(prefix + k, v); }catch(e){} },
      del: function(k){ try{ localStorage.removeItem(prefix + k); }catch(e){} }
    };
  }
  function cleanToken(v){
    var s = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (s.length !== 20) return "";
    for (var i = 0; i < s.length; i++) if (ALPHA.indexOf(s[i]) < 0) return "";
    return s;
  }
  function fmt(k){ return k ? k.replace(/(.{4})(?=.)/g, "$1-") : ""; }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"]/g, function(m){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[m]; }); }
  function ago(ms){
    var s = Math.max(0, Math.round(ms / 1000));
    return s < 5 ? "الآن" : s < 60 ? "قبل " + s + " ث" : s < 3600 ? "قبل " + Math.round(s / 60) + " د" : "قبل " + Math.round(s / 3600) + " س";
  }
  function rid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // أزرار صفحة القنوات: اسم الأمر السحابي ← زرّ ريموت التلفزيون
  var NAV = {up:"UP", down:"DOWN", left:"LEFT", right:"RIGHT", ok:"ENTER", back:"BACK",
             red:"RED", green:"GREEN", yellow:"YELLOW", blue:"BLUE", info:"INFO"};

  function mount(root, opts){
    opts = opts || {};
    var SITE = opts.site || DEF_SITE;
    var API = SITE + "/api/tv-cmd", SYNC = SITE + "/api/tv-sync?code=00000000";
    var D = opts.direct || null, SRV = opts.server || null;
    // الريموت الكامل للتلفزيون (صفحة /remote): كل أزرار ريموت البيت عبر خادم البيت.
    // داخل ريموت البيت نفسه لا نكرّره، فشاشة «التلفاز» هناك تؤدّيه مباشرة.
    var FULL = !!opts.full;
    var store = opts.store || lsStore("wtr.");
    var buzz = opts.buzz || function(ms){ if (navigator.vibrate) navigator.vibrate(ms || 12); };
    var toast = opts.toast || function(t){ setAck(t, ""); };
    var active = opts.active || function(){ return true; };
    var K = cleanToken(store.get("k"));
    var cloud = {now: 0, at: 0, tv: null, bridge: null, err: ""}, skew = 0;
    var list = null, devs = [], devId = "", group = "__all", lastRoute = "", lastAct = Date.now();
    var pend = {}, timer = null, busy = false, shotOn = false;

    if (!document.getElementById("wtr-css")){
      var st = document.createElement("style"); st.id = "wtr-css"; st.textContent = CSS; document.head.appendChild(st);
    }
    // رمز من الرابط (رمز QR على التلفزيون يفتح /remote/#k=…)
    if (opts.hashToken){
      var hk = /[#&]k=([A-Za-z0-9-]{20,30})/.exec(location.hash);
      if (hk && cleanToken(hk[1])){ K = cleanToken(hk[1]); store.set("k", K); }
      // يبقى في الرابط ليحمله «إضافة إلى الشاشة الرئيسية» (الأيقونة لها تخزين منفصل في الآيفون)
      if (K && !hk){ try{ history.replaceState(null, "", location.pathname + location.search + "#k=" + K); }catch(e){} }
    }

    var K2 = function(f, t, rep, extra){ return '<button class="key" data-f="' + f + '"' + (rep ? ' data-rep' : '') + (extra || '') + '>' + t + '</button>'; };
    var FULL_HTML =
      '<div data-pane="tv">' +
      '<div class="panel">' +
        '<h2 class="panel-title">ريموت التلفزيون كله</h2>' +
        '<p class="wtr-need" data-x="need"></p>' +
        '<p class="hint" data-x="bst" style="text-align:start;margin:0 0 10px"></p>' +
        '<div class="wt-row"><button class="key" data-s="poweroff">⏻ إطفاء</button><button class="key" data-s="poweron">⏻ تشغيل</button></div>' +
        '<div class="wt-row">' + K2("screen:0", "إطفاء الشاشة فقط") + K2("screen:1", "إظهار الشاشة") + '</div>' +
        '<div class="wt-row"><button class="key" data-s="svoldown" data-rep>🔉 －</button><button class="key" data-s="smute">🔇</button><button class="key" data-s="svolup" data-rep>🔊 ＋</button></div>' +
        '<div class="wt-row">' + K2("ch:1", "القناة ▲", 1) + K2("btn:INFO", "INFO") + K2("ch:-1", "القناة ▼", 1) + '</div>' +
        '<div class="wt-row">' + K2("btn:GUIDE", "GUIDE") + '<button class="key" data-s="home">HOME</button>' + K2("app:browser", "WEB") + '</div>' +
        '<div class="dpad">' +
          '<button class="dpad-btn up" data-f="btn:UP" data-rep aria-label="فوق"></button>' +
          '<button class="dpad-btn down" data-f="btn:DOWN" data-rep aria-label="تحت"></button>' +
          '<button class="dpad-btn left" data-f="btn:LEFT" data-rep aria-label="يسار"></button>' +
          '<button class="dpad-btn right" data-f="btn:RIGHT" data-rep aria-label="يمين"></button>' +
          '<button class="dpad-ok" data-f="btn:ENTER">OK</button>' +
        '</div>' +
        '<div class="wt-row">' + K2("btn:BACK", "BACK") + K2("app:livetv", "TV") + K2("btn:EXIT", "EXIT") + '</div>' +
        '<h3 class="wtr-h">التطبيقات</h3>' +
        '<div class="wtr-apps" data-x="apps"></div>' +
        '<h3 class="wtr-h">لوحة اللمس</h3>' +
        '<div class="wtr-pad" data-x="pad">مرّر بإصبعك لتحريك المؤشر على التلفزيون، وانقر للاختيار.<br>عبر الإنترنت يتأخر المؤشر قليلاً.</div>' +
        '<h3 class="wtr-h">التشغيل</h3>' +
        '<div class="wt-row">' + K2("media:rewind", "◀◀") + K2("media:pause", "❚❚") + K2("media:forward", "▶▶") + '</div>' +
        '<div class="wt-row">' + K2("media:stop", "■") + K2("media:play", "▶") + K2("btn:SEARCH", "SEARCH") + '</div>' +
        '<h3 class="wtr-h">الكتابة والأرقام</h3>' +
        '<div class="wtr-txt"><input type="text" data-x="txt" placeholder="اكتب نصاً يظهر في مربع البحث على التلفزيون" autocomplete="off"><button class="btn" data-a="txt">إرسال</button></div>' +
        '<div class="wt-row">' + K2("del", "⌫ مسح", 1) + K2("enter", "↵ إدخال") + K2("btn:EXIT", "خروج") + '</div>' +
        '<div class="wtr-nums">' + [1,2,3,4,5,6,7,8,9].map(function(n){ return K2("btn:" + n, n); }).join("") + K2("btn:DASH", "-") + K2("btn:0", "0") + K2("del", "⌫") + '</div>' +
        '<h3 class="wtr-h">أزرار إضافية</h3>' +
        '<div class="wt-row">' + K2("btn:MENU", "SETTINGS") + K2("btn:CC", "CC") + K2("app:input", "INPUT") + '</div>' +
        '<div class="wt-row">' + K2("btn:LIST", "LIST") + K2("btn:QMENU", "Q.MENU") + K2("btn:SEARCH", "SEARCH") + '</div>' +
        '<div class="wt-row wt-colors">' + K2("btn:RED", "", 0, ' style="--c:#e5484d" aria-label="أحمر"') + K2("btn:GREEN", "", 0, ' style="--c:#30a46c" aria-label="أخضر"') + K2("btn:YELLOW", "", 0, ' style="--c:#f5b301" aria-label="أصفر"') + K2("btn:BLUE", "", 0, ' style="--c:#3d8bfd" aria-label="أزرق"') + '</div>' +
        '<button class="btn ghost wide" data-a="shot">🖼 شاشة التلفزيون</button>' +
        '<img class="wtr-shot" data-x="shot" alt="" hidden>' +
      '</div></div>';

    root.innerHTML =
      '<div class="wtr">' +
      '<div class="panel wtr-top">' +
        '<div class="wtr-stat"><span class="wtr-pill" data-x="route">—</span><i class="wtr-dot" data-x="dot"></i><span class="wtr-tvst" data-x="tvst">…</span></div>' +
        '<div class="wtr-now"><b data-x="now">—</b><small data-x="nowsub"></small></div>' +
        '<div class="wtr-ack" data-x="ack"></div>' +
        '<div class="wtr-acts"><button class="btn ghost" data-a="phone">📱 شاهد على الجوال</button><button class="btn ghost" data-a="open">📺 افتح على التلفزيون</button></div>' +
      '</div>' +
      (FULL ? '<div class="wtr-tabs"><button type="button" data-tab="web">📺 تلفزيون الويب</button><button type="button" data-tab="tv">🎛 ريموت التلفزيون</button></div>' : '') +
      '<div class="panel" data-x="pair" hidden>' +
        '<h2 class="panel-title">اربط بالتلفزيون</h2>' +
        '<p class="hint" style="text-align:start;margin:0 0 10px">افتح تلفزيون الويب على التلفزيون: يظهر رمز QR مرة واحدة. امسحه بكاميرا الآيفون، أو اكتب الرمز هنا. (لإظهاره ثانية على التلفزيون: زر ؟ ثم «ربط الجوال».)</p>' +
        '<input class="wtr-in" type="text" data-x="pin" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false">' +
        '<button class="btn wide" data-a="pair">ربط</button>' +
      '</div>' +
      '<div data-pane="web">' +
      '<div class="panel">' +
        '<h2 class="panel-title">التحكّم بتلفزيون الويب</h2>' +
        '<div class="wt-row"><button class="key" data-k="chup" data-rep>CH ＋</button><button class="key" data-k="back">رجوع / القائمة</button><button class="key" data-k="chdown" data-rep>CH －</button></div>' +
        '<div class="dpad">' +
          '<button class="dpad-btn up" data-k="up" data-rep aria-label="فوق"></button>' +
          '<button class="dpad-btn down" data-k="down" data-rep aria-label="تحت"></button>' +
          '<button class="dpad-btn left" data-k="left" data-rep aria-label="يسار"></button>' +
          '<button class="dpad-btn right" data-k="right" data-rep aria-label="يمين"></button>' +
          '<button class="dpad-ok" data-k="ok">OK</button>' +
        '</div>' +
        '<div class="wt-row wt-colors">' +
          '<button class="key" data-k="red" style="--c:#e5484d">★ مفضّلة</button>' +
          '<button class="key" data-k="green" style="--c:#30a46c">المفضّلة/الكل</button>' +
          '<button class="key" data-k="yellow" style="--c:#f5b301">الدليل</button>' +
          '<button class="key" data-k="blue" style="--c:#3d8bfd">حجم الصورة</button>' +
        '</div>' +
        '<div class="wt-row"><button class="key" data-k="voldown" data-rep>🔉 －</button><button class="key" data-k="mute">🔇</button><button class="key" data-k="volup" data-rep>🔊 ＋</button><button class="key" data-k="info">ما يُعرض</button></div>' +
        '<div class="wt-row"><button class="key" data-k="list">☰ القائمة</button><button class="key" data-k="pause">⏯</button><button class="key" data-k="last">↩ السابقة</button><button class="key" data-k="reload">⟳ تحديث</button></div>' +
        '<div class="wt-row"><button class="key" data-k="subs" data-x="subs">💬 الترجمة</button></div>' +
      '</div>' +
      '<div class="panel">' +
        '<h2 class="panel-title">اختر قناة</h2>' +
        '<div class="row" style="gap:8px"><input type="search" data-x="q" placeholder="ابحث باسم القناة أو رقمها" autocomplete="off" style="flex:1"><button class="btn ghost" data-a="reload" title="تحديث القائمة">↻</button></div>' +
        '<div class="wt-groups" data-x="groups"></div>' +
        '<p class="hint" data-x="info" style="text-align:start"></p>' +
        '<div class="wt-list wtr-list" data-x="list"></div>' +
        '<div class="wt-num"><input type="text" inputmode="numeric" maxlength="5" data-x="num" placeholder="رقم القناة"><button class="btn" data-a="go">تشغيل</button></div>' +
        '<select class="wtr-sel" data-x="dev" aria-label="قائمة أي جهاز"></select>' +
      '</div>' +
      (FULL ? '</div>' + FULL_HTML : 
      '<div class="panel">' +
        '<h2 class="panel-title">التلفزيون كله</h2>' +
        '<p class="wtr-need" data-x="need">تحتاج جهازاً في البيت</p>' +
        '<div class="wt-row"><button class="key" data-s="poweroff">⏻ إطفاء</button><button class="key" data-s="poweron">تشغيل</button><button class="key" data-s="home">⌂ الرئيسية</button></div>' +
        '<div class="wt-row"><button class="key" data-s="svoldown" data-rep>صوت －</button><button class="key" data-s="smute">كتم</button><button class="key" data-s="svolup" data-rep>صوت ＋</button></div>' +
        '<div class="wtr-apps" data-x="apps"><button class="key" data-app="youtube">▶ يوتيوب</button><button class="key" data-app="livetv">البث المباشر</button><button class="key" data-app="netflix">نتفلكس</button></div>' +
        '<button class="btn ghost wide" data-a="shot">🖼 شاشة التلفزيون</button>' +
        '<img class="wtr-shot" data-x="shot" alt="" hidden>' +
      '</div></div>') +
      '<div class="panel">' +
        '<h2 class="panel-title">الربط</h2>' +
        '<p class="hint" data-x="paired" style="text-align:start;margin:0"></p>' +
        '<div class="wt-row" style="margin-top:10px"><button class="key" data-a="copy">نسخ الرمز</button><button class="key" data-a="bridge" hidden>اربط خادم البيت</button><button class="key" data-a="forget">نسيان الرمز</button></div>' +
      '</div>' +
      '</div>';

    var $ = function(n){ return root.querySelector('[data-x="' + n + '"]'); };
    var $a = function(n){ return root.querySelector('[data-a="' + n + '"]'); };

    /* ---------- الحالة والطريق ---------- */
    function now(){ return Date.now() + skew; }
    function tvOnline(){ return !!(K && cloud.tv && cloud.tv.t && now() - cloud.tv.t < 30000); }
    function bridgeOnline(){ return !!(K && cloud.bridge && cloud.bridge.t && now() - cloud.bridge.t < 30000); }
    function direct(){ return !!(D && D.ready && D.ready()); }
    function pointer(){ return !!(D && D.pointer && D.pointer()); }
    function ts(){ return tvOnline() ? cloud.tv.st || {} : {}; }
    // الطريق الأفضل: الأزرار المباشرة أسرع للتنقّل، والسحابة أدقّ للأوامر (تنفّذها الصفحة نفسها)
    function route(kind){
      if (kind === "nav"){
        if (pointer()) return "direct";
        if (tvOnline()) return "cloud";
        if (bridgeOnline()) return "bridge";
        return "";
      }
      if (kind === "sys"){
        if (direct()) return "direct";
        if (bridgeOnline()) return "bridge";
        return "";
      }
      if (tvOnline()) return "cloud";
      if (pointer()) return "direct";
      if (bridgeOnline()) return "bridge";
      return "";
    }
    var RNAME = {direct:"📶 مباشر", cloud:"☁ سحابة", bridge:"🏠 جسر"};
    function paint(){
      var r = lastRoute || route("sem") || route("nav") || (direct() ? "direct" : "");
      $("route").textContent = r ? "الطريق: " + RNAME[r] : "لا يوجد طريق";
      $("route").classList.toggle("on", !!r);
      var on = tvOnline(), dot = $("dot"), s = ts();
      dot.className = "wtr-dot " + (on || direct() ? "ok" : K ? "bad" : "");
      var parts = [];
      if (on) parts.push("التلفزيون متصل · " + ago(now() - cloud.tv.t));
      else if (K && cloud.tv && cloud.tv.t) parts.push("تلفزيون الويب غير مفتوح · آخر ظهور " + ago(now() - cloud.tv.t));
      else if (K) parts.push(cloud.err || "لم يظهر التلفزيون بعد");
      else parts.push("غير مربوط بالسحابة");
      if (direct()) parts.push("متصل مباشرة");
      if (bridgeOnline()){
        var bs = cloud.bridge.st || {};
        parts.push(bs.prompt ? "خادم البيت ينتظر موافقتك على شاشة التلفزيون" : bs.on === false ? "خادم البيت متصل · التلفزيون مطفأ أو بعيد" : "خادم البيت متصل");
      }
      if (s.dl) parts.push("تنزيل القنوات " + s.dl);
      $("tvst").textContent = parts.join(" · ");
      $("now").textContent = s.name ? (s.n ? s.n + " · " : "") + s.name + (s.fav ? " ★" : "") : on ? "لا قناة معروضة" : "—";
      $("nowsub").textContent = s.name ? [s.grp, s.mu ? "🔇" : "🔊 " + s.vol + "%", s.pl ? "" : "متوقف", s.sb && s.sb.on ? "💬 " + s.sb.on : ""].filter(Boolean).join(" · ") : "";
      var sbb = $("subs"), sb = s.sb;
      if (sbb) sbb.textContent = !s.name || !sb ? "💬 الترجمة" : !sb.n ? "💬 لا توجد ترجمة في القناة" : "💬 الترجمة: " + (sb.on || "مطفأة") + " (" + sb.n + " متاحة)";
      $("pair").hidden = !!K;
      $a("phone").disabled = !s.u;
      $a("open").disabled = !(direct() || bridgeOnline());
      // أزرار التلفزيون كله: مباشرة من ريموت البيت، أو عبر خادم البيت
      var sys = route("sys");
      if (FULL){
        var bon = bridgeOnline(), bst = bon ? cloud.bridge.st || {} : {};
        $("need").hidden = bon;
        $("need").textContent = !K ? "اربط بالتلفزيون أولاً (خانة الربط)، ثم اربط خادم البيت بنفس الرمز." :
          "هذا الريموت يصل للتلفزيون عن طريق خادم البيت (الجهاز الشغّال بـ Termux)، من البيت أو من أي مكان. خادم البيت غير متصل الآن، فالأزرار معطّلة." +
          (K && cloud.bridge && cloud.bridge.t ? " آخر ظهور له " + ago(now() - cloud.bridge.t) + "." : "");
        $("bst").textContent = !bon ? "" : bst.prompt ? "وافق على طلب الإقران الظاهر على شاشة التلفزيون." :
          bst.on === false ? "خادم البيت متصل، والتلفزيون مطفأ أو بعيد: زر التشغيل يوقظه." :
          "خادم البيت متصل بالتلفزيون" + (bst.vol != null ? " · الصوت " + bst.vol + (bst.mu ? " (مكتوم)" : "") : "") +
          (bst.ptr === false ? " · التلفزيون يمنع أزرار التنقل، فتعمل الأزرار التي لها بديل فقط" : "");
        root.querySelectorAll("[data-f]").forEach(function(b){ b.disabled = !bon; });
        $("pad").classList.toggle("off", !bon);
        $a("txt").disabled = !bon;
        paintApps(bst.apps);
      } else $("need").hidden = !!sys;
      root.querySelectorAll("[data-s],[data-app]").forEach(function(b){
        var n = b.getAttribute("data-s");
        b.disabled = !sys || (n === "poweron" && sys !== "bridge") || (n === "home" && sys === "direct" && !pointer());
      });
      $a("shot").disabled = !bridgeOnline();
      if (!bridgeOnline() && shotOn){ shotOn = false; $("shot").hidden = true; }
      $("paired").textContent = K ? "مربوط بالرمز " + fmt(K).slice(0, 9) + "-…" + (bridgeOnline() ? " · خادم البيت مربوط" : "") : "غير مربوط بعد.";
      $a("copy").disabled = $a("forget").disabled = !K;
      $a("bridge").hidden = !(SRV && K);
      if (D && D.paint) D.paint(r);
    }
    function setAck(t, cls){ var a = $("ack"); a.textContent = t || ""; a.className = "wtr-ack" + (cls ? " " + cls : ""); }

    /* ---------- السحابة ---------- */
    function post(body){
      return fetch(API, {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body), cache:"no-store"})
        .then(function(r){ return r.json().then(function(j){ j.__status = r.status; return j; }, function(){ return {__status: r.status}; }); });
    }
    function unpaired(){ K = ""; store.del("k"); cloud = {now:0, at:0, tv:null, bridge:null, err:""}; paint(); toast("الرمز لم يعد صالحاً — اربط من جديد", true); }
    function poll(){
      clearTimeout(timer);
      if (!K) return;
      if (document.hidden || !active()){ timer = setTimeout(poll, 3000); return; }
      if (busy) return;
      busy = true;
      var fast = Date.now() - lastAct < 120000 || Object.keys(pend).length;
      post({op:"state", k: K, shot: shotOn || undefined}).then(function(j){
        busy = false;
        if (j.__status === 401){ unpaired(); return; }
        if (!j.now){ cloud.err = j.__status === 429 ? "طلبات كثيرة، لحظة…" : "تعذّر الوصول للسحابة"; paint(); timer = setTimeout(poll, 5000); return; }
        skew = j.now - Date.now(); cloud.now = j.now; cloud.at = Date.now(); cloud.err = "";
        var before = ts().dev;
        cloud.tv = j.tv; cloud.bridge = j.bridge; cloud.pending = j.pending || [];
        checkAcks(); paint();
        if (ts().dev && ts().dev !== before && !store.get("dev")) loadList(true);
        if (group === "__recent" || group === "__favs") paintList();
        if (j.shot && shotOn){ var im = $("shot"); im.src = j.shot.img; im.hidden = false; }
        timer = setTimeout(poll, shotOn ? 1500 : fast ? 1500 : 5000);
      }, function(){ busy = false; cloud.err = "تعذّر الوصول للسحابة"; paint(); timer = setTimeout(poll, 6000); });
    }
    function checkAcks(){
      var done = {}, queued = {};
      [cloud.tv, cloud.bridge].forEach(function(x){ ((x && x.done) || []).forEach(function(d){ done[d[0]] = 1; }); });
      (cloud.pending || []).forEach(function(id){ queued[id] = 1; });
      var bf = cloud.bridge && cloud.bridge.st && cloud.bridge.st.fail;
      Object.keys(pend).forEach(function(id){
        var p = pend[id], age = Date.now() - p.at;
        if (done[id] && bf && bf[0] === id){
          delete pend[id];
          if (p.el) p.el.classList.remove("wait");
          setAck("✗ " + p.label + ": " + bf[1], "bad");
        } else if (done[id]){
          delete pend[id];
          if (p.el){ p.el.classList.remove("wait"); p.el.classList.add("done"); }
          setAck("✓ " + p.label + " — وصل للتلفزيون", "ok");
        } else if (p.sentAt && Date.now() - p.sentAt > 12000 && !queued[id] && !p.retried){
          // الأمر يُهمل بعد 10 ثوانٍ، والتلفزيون الخامل يسأل كل 10 ثوانٍ: فإن انتهى
          // قبل أن يُسحب يُعاد مرة واحدة (الجهاز صار يسأل بسرعة لأن الجوال مفتوح)
          delete pend[id]; p.retried = true; push(p);
        } else if (age > 3500 && !p.slow){
          p.slow = true; setAck("⏳ " + p.label + " — بانتظار التلفزيون (أول أمر قد يأخذ ثوانيَ)", "");
        } else if (age > 32000){
          delete pend[id];
          if (p.el) p.el.classList.remove("wait");
          setAck("لم يصل تأكيد «" + p.label + "» — " + (p.to === "bridge" ? "هل خادم البيت يعمل؟" : "هل تلفزيون الويب مفتوح؟"), "bad");
        }
      });
    }
    function push(p){
      var id = rid();
      pend[id] = p; p.sentAt = 0;
      return post({op:"send", k: K, cmd: {to: p.to, c: p.c, a: p.a, id: id}}).then(function(j){
        if (j.__status === 401) return unpaired();
        if (j.__status === 429){ delete pend[id]; setAck("أوامر كثيرة — تمهّل لحظة", "bad"); return; }
        if (!j.id){ delete pend[id]; setAck("تعذّر الإرسال", "bad"); return; }
        p.sentAt = Date.now();
        clearTimeout(timer); timer = setTimeout(poll, 700);
      }, function(){ delete pend[id]; if (p.el) p.el.classList.remove("wait"); setAck("تعذّر الإرسال — تحقق من الإنترنت", "bad"); });
    }
    function sendCloud(to, c, a, label, el){
      if (el) el.classList.add("wait");
      lastAct = Date.now();
      setAck("… " + (label || c), "");
      return push({at: Date.now(), to: to, c: c, a: a || {}, label: label || c, el: el});
    }

    /* ---------- تنفيذ الأوامر حسب الطريق ---------- */
    function btn(name, r){
      if (r === "direct"){ try{ D.button(name); return true; }catch(e){ toast(e.message, true); return false; } }
      if (r === "bridge"){ sendCloud("bridge", "btn", {k: name}, name); return true; }
      return false;
    }
    function digits(n, r){
      var d = String(n).replace(/\D/g, ""), i = 0;
      (function next(){ if (i < d.length){ btn(d[i++], r); setTimeout(next, 150); } })();
    }
    // أمر من لوحة تلفزيون الويب
    function webKey(k, el){
      lastAct = Date.now();
      var navLike = NAV[k] || k === "chup" || k === "chdown";
      var r = route(navLike ? "nav" : "sem");
      if (!r){
        setAck(direct() && !pointer() ? "التلفزيون يمنع أزرار التنقل من المتصفح. اربط بالسحابة (خانة الربط) ليصل التحكم عبر صفحة القنوات" :
               K ? "التلفزيون غير متصل — افتح تلفزيون الويب على التلفزيون" : "اربط بالتلفزيون أولاً (خانة الربط)", "bad");
        return;
      }
      lastRoute = r; paint();
      if (r === "cloud"){
        var L = {chup:"القناة التالية", chdown:"القناة السابقة", volup:"رفع الصوت", voldown:"خفض الصوت", mute:"كتم", list:"القائمة",
                 pause:"تشغيل/إيقاف", last:"القناة السابقة", reload:"تحديث الصفحة", red:"المفضّلة", green:"المفضّلة/الكل",
                 yellow:"الدليل", blue:"حجم الصورة", info:"المعلومات", ok:"OK", back:"رجوع", subs:"الترجمة"};
        if (NAV[k]) return sendCloud("tv", "key", {k: k}, L[k] || k);
        if (k === "chup") return sendCloud("tv", "zap", {d: -1}, L[k]);
        if (k === "chdown") return sendCloud("tv", "zap", {d: 1}, L[k]);
        if (k === "volup" || k === "voldown") return sendCloud("tv", "vol", {d: k === "volup" ? 1 : -1}, L[k]);
        return sendCloud("tv", k, {}, L[k] || k);
      }
      // مباشر أو جسر: أزرار ريموت التلفزيون
      var map = {chup:"CHANNELUP", chdown:"CHANNELDOWN", volup:"VOLUMEUP", voldown:"VOLUMEDOWN", mute:"MUTE", pause:"PAUSE", list:"ENTER", last:"BACK"};
      var name = NAV[k] || map[k];
      if (k === "volup" || k === "voldown" || k === "mute") return sysCmd(k === "volup" ? "svolup" : k === "voldown" ? "svoldown" : "smute");
      if (k === "reload") return setAck("التحديث يحتاج طريق السحابة", "bad");
      if (k === "subs") return setAck("الترجمة تحتاج طريق السحابة (افتح تلفزيون الويب على التلفزيون)", "bad");
      if (name) btn(name, r);
    }
    // تشغيل قناة: بالاسم عبر السحابة (أدقّ لأن الترقيم قد يتغيّر)، أو بكتابة رقمها زراً زراً،
    // أو أخيراً بفتح الصفحة على رقمها (?ch=) من ريموت البيت
    function playCh(n, name, g, el){
      lastAct = Date.now();
      var r = route("sem");
      remember(n, name, g);
      if (r === "cloud"){ lastRoute = r; paint(); return sendCloud("tv", "play", {n: n || null, name: name || "", g: g || ""}, "تشغيل " + (name || n), el); }
      if (!n){ setAck("لا يُعرف رقم القناة", "bad"); return; }
      if (r === "direct" || r === "bridge"){ lastRoute = r; paint(); digits(n, r); setAck("أُرسل الرقم " + n + (r === "bridge" ? " عبر خادم البيت" : ""), "ok"); return; }
      if (direct() && D.openWebTV){
        lastRoute = "direct"; paint(); setAck("الأزرار لا تصل للصفحة: أفتحها على القناة " + n + "…", "");
        return D.openWebTV(n).then(function(){ setAck("✓ فُتحت القناة " + n, "ok"); }, function(e){ setAck(e.message, "bad"); });
      }
      setAck(K ? "التلفزيون غير متصل — افتح تلفزيون الويب على التلفزيون" : "اربط بالتلفزيون أولاً (خانة الربط)", "bad");
    }
    // أوامر التلفزيون كله
    function sysCmd(s){
      lastAct = Date.now();
      var r = route("sys");
      if (!r){ setAck("تحتاج جهازاً في البيت", "bad"); return; }
      lastRoute = r; paint();
      if (r === "bridge"){
        var m = {poweroff:["power",{on:false}], poweron:["power",{on:true}], home:["btn",{k:"HOME"}], svolup:["vol",{d:1}], svoldown:["vol",{d:-1}], smute:["mute",{}]}[s];
        if (m) sendCloud("bridge", m[0], m[1], s === "poweron" ? "تشغيل التلفزيون" : s === "poweroff" ? "إطفاء التلفزيون" : s);
        return;
      }
      if (s === "home") return btn("HOME", "direct");
      if (s === "poweroff" && !confirm("إطفاء التلفزيون؟ تشغيله من الجوال يحتاج خادم البيت.")) return;
      D.sys(s).then(function(){ setAck("✓ تم", "ok"); }, function(e){ setAck(e.message, "bad"); });
    }
    function openApp(kind, title){
      lastAct = Date.now();
      var r = route("sys");
      if (!r) return setAck("تحتاج جهازاً في البيت", "bad");
      lastRoute = r; paint();
      if (r === "bridge") return sendCloud("bridge", "app", {id: kind}, "فتح " + (title || kind));
      setAck("جارٍ الفتح…", "");
      D.app(kind).then(function(){ setAck("✓ فُتح", "ok"); }, function(e){ setAck(e.message, "bad"); });
    }

    /* ---------- ربط الأزرار مع التكرار عند الضغط المطوّل ---------- */
    function hold(el, fire){
      var rep = el.hasAttribute("data-rep"), ht = null, it = null;
      el.addEventListener("pointerdown", function(e){
        e.preventDefault(); el.classList.add("pressed"); buzz(); fire();
        if (rep) ht = setTimeout(function(){
          it = setInterval(function(){ buzz(6); fire(); }, route("nav") === "cloud" ? 350 : 200);
        }, 450);
      });
      var stop = function(){ el.classList.remove("pressed"); clearTimeout(ht); clearInterval(it); ht = it = null; };
      ["pointerup", "pointerleave", "pointercancel"].forEach(function(ev){ el.addEventListener(ev, stop); });
      el.addEventListener("contextmenu", function(e){ e.preventDefault(); });
    }
    root.querySelectorAll("[data-k]").forEach(function(el){ hold(el, function(){ webKey(el.getAttribute("data-k"), null); }); });
    root.querySelectorAll("[data-s]").forEach(function(el){ hold(el, function(){ sysCmd(el.getAttribute("data-s")); }); });
    root.querySelectorAll("[data-app]").forEach(function(el){ el.onclick = function(){ buzz(); openApp(el.getAttribute("data-app")); }; });

    /* ---------- الريموت الكامل (عبر خادم البيت) ---------- */
    function fullCmd(f, el){
      lastAct = Date.now();
      if (!bridgeOnline()) return setAck(K ? "خادم البيت غير متصل الآن" : "اربط بالتلفزيون أولاً (خانة الربط)", "bad");
      lastRoute = "bridge"; paint();
      var p = f.split(":"), c = p[0], v = p[1], label = (el && (el.getAttribute("aria-label") || el.textContent.trim())) || f;
      if (c === "btn") return sendCloud("bridge", "btn", {k: v}, label);
      if (c === "ch") return sendCloud("bridge", "ch", {d: +v}, label);
      if (c === "media") return sendCloud("bridge", "media", {k: v}, label);
      if (c === "screen") return sendCloud("bridge", "screen", {on: v === "1"}, label);
      if (c === "app") return sendCloud("bridge", "app", {id: v}, "فتح " + label);
      if (c === "del") return sendCloud("bridge", "del", {n: 1}, "مسح حرف");
      if (c === "enter") return sendCloud("bridge", "enter", {}, "إدخال");
    }
    root.querySelectorAll("[data-f]").forEach(function(el){ hold(el, function(){ fullCmd(el.getAttribute("data-f"), el); }); });
    var appsSig = null;
    function paintApps(apps){
      var box = $("apps"); if (!box) return;
      var list = apps && apps.length ? apps : [["youtube", "▶ يوتيوب"], ["netflix", "نتفلكس"], ["livetv", "البث المباشر"]];
      var sig = JSON.stringify(list);
      if (sig === appsSig) return;
      appsSig = sig; box.innerHTML = "";
      list.forEach(function(a){
        var b = document.createElement("button"); b.type = "button"; b.className = "key";
        b.setAttribute("data-app", a[0]); b.textContent = a[1]; b.title = a[1];
        b.onclick = function(){ buzz(); openApp(a[0], a[1]); };
        box.appendChild(b);
      });
    }
    function quiet(c, a){
      if (!K || !bridgeOnline()) return;
      lastAct = Date.now();
      post({op:"send", k: K, cmd: {to: "bridge", c: c, a: a, id: rid()}}).then(function(j){
        if (j.__status === 429) setAck("حركة كثيرة — تمهّل لحظة", "bad");
        else if (j.__status === 401) unpaired();
      }, function(){});
    }
    if (FULL){
      var tabs = root.querySelectorAll("[data-tab]");
      var setTab = function(t){
        tabs.forEach(function(b){ b.classList.toggle("on", b.getAttribute("data-tab") === t); });
        root.querySelectorAll("[data-pane]").forEach(function(p){ p.hidden = p.getAttribute("data-pane") !== t; });
        store.set("tab", t);
      };
      tabs.forEach(function(b){ b.onclick = function(){ buzz(); setTab(b.getAttribute("data-tab")); }; });
      setTab(store.get("tab") === "tv" ? "tv" : "web");

      $a("txt").onclick = function(){
        var t = $("txt").value;
        if (!t) return;
        $("txt").value = ""; buzz();
        if (!bridgeOnline()) return setAck("خادم البيت غير متصل الآن", "bad");
        sendCloud("bridge", "text", {s: t.slice(0, 200)}, "كتابة «" + t.slice(0, 20) + "»");
      };
      $("txt").addEventListener("keydown", function(e){ if (e.key === "Enter"){ e.preventDefault(); $a("txt").click(); } });

      // لوحة اللمس: نجمع الحركة ونرسلها دفعة كل نصف ثانية تقريباً (كل دفعة أمر واحد)
      var pad = $("pad"), last = null, moved = 0, ax = 0, ay = 0, ft = null, SENS = 1.6;
      var flush = function(){
        ft = null;
        var dx = Math.max(-600, Math.min(600, Math.round(ax))), dy = Math.max(-600, Math.min(600, Math.round(ay)));
        ax = ay = 0;
        if (dx || dy) quiet("move", {dx: dx, dy: dy});
      };
      pad.addEventListener("pointerdown", function(e){
        e.preventDefault(); try{ pad.setPointerCapture(e.pointerId); }catch(x){}
        pad.classList.add("active"); last = {x: e.clientX, y: e.clientY}; moved = 0;
      });
      pad.addEventListener("pointermove", function(e){
        if (!last) return;
        var dx = e.clientX - last.x, dy = e.clientY - last.y;
        if (!dx && !dy) return;
        moved += Math.abs(dx) + Math.abs(dy); last = {x: e.clientX, y: e.clientY};
        ax += dx * SENS; ay += dy * SENS;
        if (!ft) ft = setTimeout(flush, 450);
      });
      var end = function(e){
        if (!last) return;
        pad.classList.remove("active");
        if (moved < 8){ buzz(); quiet("click", {}); setAck("نقرة", ""); }
        else { clearTimeout(ft); flush(); }
        last = null; try{ pad.releasePointerCapture(e.pointerId); }catch(x){}
      };
      pad.addEventListener("pointerup", end);
      pad.addEventListener("pointercancel", end);
      pad.addEventListener("contextmenu", function(e){ e.preventDefault(); });
    }

    $a("phone").onclick = function(){
      var s = ts(); if (!s.u) return;
      buzz();
      window.open(SITE + "/watch/#play=" + encodeURIComponent(JSON.stringify({u: s.u, n: s.name, g: s.grp})), "_blank");
    };
    $a("open").onclick = function(){
      buzz();
      if (direct() && D.openWebTV){
        setAck("جارٍ فتح تلفزيون الويب على التلفزيون…", "");
        return D.openWebTV().then(function(how){ setAck("✓ فُتح " + (how || ""), "ok"); }, function(e){ setAck(e.message, "bad"); });
      }
      if (bridgeOnline()) return sendCloud("bridge", "webtv", {}, "فتح تلفزيون الويب");
    };
    $a("shot").onclick = function(){
      buzz(); shotOn = !shotOn;
      $a("shot").textContent = shotOn ? "إخفاء شاشة التلفزيون" : "🖼 شاشة التلفزيون";
      if (!shotOn) $("shot").hidden = true;
      lastAct = Date.now(); poll();
    };
    $a("pair").onclick = function(){
      var k = cleanToken($("pin").value);
      if (!k) return setAck("الرمز 20 حرفاً كما يظهر على التلفزيون", "bad");
      $a("pair").disabled = true;
      post({op:"state", k: k}).then(function(j){
        $a("pair").disabled = false;
        if (j.__status === 401) return setAck("الرمز غير صحيح أو أُلغي", "bad");
        if (!j.now) return setAck("تعذّر التحقق الآن، حاول بعد قليل", "bad");
        K = k; store.set("k", K); $("pin").value = "";
        if (opts.hashToken){ try{ history.replaceState(null, "", location.pathname + location.search + "#k=" + K); }catch(e){} }
        setAck("✓ رُبط بالتلفزيون", "ok"); poll();
      }, function(){ $a("pair").disabled = false; setAck("تعذّر الوصول للسحابة", "bad"); });
    };
    $a("copy").onclick = function(){
      var t = fmt(K);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function(){ setAck("✓ نُسخ الرمز", "ok"); }, function(){ prompt("الرمز:", t); });
      else prompt("الرمز:", t);
    };
    $a("forget").onclick = function(){
      if (!confirm("نسيان رمز الربط على هذا الجهاز؟ تحتاج الرمز من التلفزيون لربطه ثانية.")) return;
      K = ""; store.del("k");
      if (opts.hashToken){ try{ history.replaceState(null, "", location.pathname + location.search); }catch(e){} }
      cloud = {now:0, at:0, tv:null, bridge:null, err:""}; paint();
    };
    $a("bridge").onclick = function(){
      if (!SRV || !K) return;
      setAck("جارٍ ربط خادم البيت…", "");
      SRV.link(K).then(function(m){ setAck("✓ " + (m || "رُبط خادم البيت، يظهر خلال ثوانٍ"), "ok"); }, function(e){ setAck(e.message, "bad"); });
    };

    /* ---------- قائمة القنوات (من إحصائيات المزامنة: الأسماء بلا الروابط) ---------- */
    function remember(n, name, g){
      var r = []; try{ r = JSON.parse(store.get("recent")) || []; }catch(e){}
      r = r.filter(function(x){ return x[1] !== name; }); r.unshift([n, name, g || ""]);
      store.set("recent", JSON.stringify(r.slice(0, 12)));
    }
    function pickDev(){
      var manual = store.get("dev"), live = ts().dev;
      if (manual && devs.some(function(d){ return d.id === manual; })) return manual;
      if (live && devs.some(function(d){ return d.id === live; })) return live;
      // الأحدث والأكثر قنوات: من تلفزيونات ظهرت خلال يوم، أكثرها قنوات؛ وإلا أحدثها
      var tvs = devs.filter(function(d){ return d.id.indexOf("tv-") === 0; });
      var pool = tvs.length ? tvs : devs, nowT = Date.now();
      var recent = pool.filter(function(d){ return nowT - d.t < 864e5; });
      (recent.length ? recent : pool).sort(function(a, b){ return recent.length ? (b.total - a.total) || (b.t - a.t) : b.t - a.t; });
      return (recent.length ? recent : pool)[0] ? (recent.length ? recent : pool)[0].id : "";
    }
    function paintDevs(){
      var sel = $("dev"); sel.innerHTML = "";
      var auto = document.createElement("option"); auto.value = ""; auto.textContent = "القائمة: تلقائياً (" + (devName(devId) || "—") + ")"; sel.appendChild(auto);
      devs.forEach(function(d){
        var o = document.createElement("option"); o.value = d.id;
        o.textContent = (d.name || d.id) + " · " + (d.total || 0) + " قناة · " + ago(Date.now() - d.t) + (d.id === ts().dev ? " · المعروض الآن" : "");
        sel.appendChild(o);
      });
      sel.value = store.get("dev") || "";
    }
    function devName(id){ var d = devs.filter(function(x){ return x.id === id; })[0]; return d ? (d.name || d.id) + " " + d.id.slice(-4) : ""; }
    $("dev").onchange = function(){ if (this.value) store.set("dev", this.value); else store.del("dev"); loadList(true); };
    var listAt = 0, loading = false;
    function loadList(force){
      if (loading || (!force && list && Date.now() - listAt < 60000)) return;
      loading = true; $("info").textContent = "جارٍ تحميل قائمة القنوات…";
      fetch(SYNC + "&stats=1", {cache:"no-store"}).then(function(r){ return r.json(); }).then(function(st){
        devs = Object.keys(st.devices || {}).map(function(id){ var d = st.devices[id]; d.id = id; return d; });
        devs.sort(function(a, b){ return b.t - a.t; });
        devId = pickDev(); paintDevs();
        if (!devId) throw new Error("none");
        return fetch(SYNC + "&list=" + encodeURIComponent(devId), {cache:"no-store"}).then(function(r){ if (!r.ok) throw new Error("none"); return r.json(); });
      }).then(function(j){
        list = j.list || []; listAt = Date.now(); loading = false;
        var d = devs.filter(function(x){ return x.id === devId; })[0] || {};
        $("info").textContent = list.length + " قناة على " + (d.name || "الجهاز") + " · آخر تحديث " + ago(Date.now() - (j.t || d.t)) +
          (d.progress && d.progress !== "اكتمل" ? " · التنزيل " + d.progress : "");
        paintGroups(); paintList();
      }).catch(function(){
        loading = false; list = null; paintGroups(); paintList();
        $("info").textContent = "لا توجد قائمة بعد. افتح تلفزيون الويب على التلفزيون واتركه دقيقة، ثم اضغط ↻.";
      });
    }
    $a("reload").onclick = function(){ buzz(); loadList(true); };
    function paintGroups(){
      var box = $("groups"); box.innerHTML = "";
      var chips = [["__recent", "آخر القنوات"], ["__favs", "المفضّلة"], ["__all", "الكل"]];
      if (list){
        var counts = {}, order = [];
        list.forEach(function(c){ var g = c[1] || "بدون قسم"; if (!counts[g]){ counts[g] = 0; order.push(g); } counts[g]++; });
        order.forEach(function(g){ chips.push([g, g + " (" + counts[g] + ")"]); });
      }
      chips.forEach(function(c){
        var b = document.createElement("button"); b.type = "button";
        b.textContent = c[1]; b.className = c[0] === group ? "on" : "";
        b.onclick = function(){ group = c[0]; paintGroups(); paintList(); };
        box.appendChild(b);
      });
    }
    function rowsFor(){
      var s = ts();
      if (group === "__recent"){
        if (s.rc && s.rc.length) return s.rc.map(function(r){ return {n: r[0], name: r[1], g: r[2]}; });
        try{ return (JSON.parse(store.get("recent")) || []).map(function(r){ return {n: r[0], name: r[1], g: r[2]}; }); }catch(e){ return []; }
      }
      if (group === "__favs") return (s.fv || []).map(function(r){ return {n: r[0], name: r[1], g: r[2]}; });
      if (!list) return [];
      var out = [];
      for (var i = 0; i < list.length; i++){
        var c = list[i];
        if (group !== "__all" && (c[1] || "بدون قسم") !== group) continue;
        out.push({n: i + 1, name: c[0], g: c[1], h: c[2]});
      }
      return out;
    }
    function paintList(){
      var box = $("list"); box.innerHTML = "";
      var q = $("q").value.trim().toLowerCase(), rows = rowsFor(), frag = document.createDocumentFragment(), shown = 0;
      // البحث يشمل كل القنوات لا القسم المختار وحده
      if (q && list && (group === "__recent" || group === "__favs")) { group = "__all"; paintGroups(); rows = rowsFor(); }
      for (var i = 0; i < rows.length && shown < 200; i++){
        var c = rows[i];
        if (q && String(c.name).toLowerCase().indexOf(q) < 0 && String(c.n) !== q) continue;
        var b = document.createElement("button"); b.type = "button";
        if (c.h === 0) b.className = "bad";
        b.innerHTML = '<span class="n"></span><span class="t"></span><span class="g"></span>';
        b.children[0].textContent = c.n || "";
        b.children[1].textContent = (c.h === 1 ? "● " : "") + c.name;
        b.children[2].textContent = group === "__all" || group.indexOf("__") === 0 ? (c.g || "") : "";
        (function(c, b){ b.onclick = function(){ buzz(); playCh(c.n, c.name, c.g, b); }; })(c, b);
        frag.appendChild(b); shown++;
      }
      box.appendChild(frag);
      if (!shown) box.innerHTML = '<p class="hint" style="padding:12px">' +
        (group === "__favs" ? (tvOnline() ? "لا توجد مفضّلة على التلفزيون بعد." : "المفضّلة تظهر حين يكون التلفزيون متصلاً بالسحابة.") :
         group === "__recent" ? "لم تشغّل قنوات بعد." : q ? "لا توجد قناة بهذا الاسم." : "") + '</p>';
    }
    var qT = null;
    $("q").addEventListener("input", function(){ clearTimeout(qT); qT = setTimeout(paintList, 150); });
    $a("go").onclick = function(){
      var n = parseInt($("num").value, 10); $("num").value = "";
      if (!n) return;
      var c = list && list[n - 1];
      playCh(n, c ? c[0] : "", c ? c[1] : "", null);
    };
    $("num").addEventListener("keydown", function(e){ if (e.key === "Enter"){ e.preventDefault(); $a("go").click(); } });

    document.addEventListener("visibilitychange", function(){ if (!document.hidden){ lastAct = Date.now(); poll(); paint(); } });
    // رابط ربط جديد فُتح على الصفحة نفسها (#k=…)
    if (opts.hashToken) window.addEventListener("hashchange", function(){
      var m = /[#&]k=([A-Za-z0-9-]{20,30})/.exec(location.hash), nk = m && cleanToken(m[1]);
      if (nk && nk !== K){ K = nk; store.set("k", K); cloud = {now:0, at:0, tv:null, bridge:null, err:""}; setAck("✓ رُبط بالتلفزيون", "ok"); paint(); clearTimeout(timer); poll(); }
    });
    setInterval(function(){ if (!document.hidden && active()) paint(); }, 2000);

    paintGroups(); paint(); poll(); loadList(false);
    return {
      refresh: function(){ paint(); loadList(false); if (!timer) poll(); else { clearTimeout(timer); poll(); } },
      token: function(){ return K; },
      setToken: function(k){ k = cleanToken(k); if (k){ K = k; store.set("k", K); poll(); } return !!k; }
    };
  }

  window.WebTVRemote = {mount: mount, cleanToken: cleanToken, format: fmt};
})();
