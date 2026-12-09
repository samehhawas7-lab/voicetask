/* ذاكرة متصفح التلفزيون محدودة: آلاف القنوات المحفوظة تمنع الصفحة من الفتح
   («لا تتوفر ذاكرة كافية»). هذا الملف الصغير يعمل قبل التطبيق ويقلّص ما هو محفوظ
   على التلفزيون إلى حدّ أقصى، مع إبقاء المفضّلة وقنواتك ثم القنوات العربية أولاً. */
(function(){
  "use strict";
  var TV = window.FORCE_TV || /[?&]tv=1/.test(location.search) || /Web0S|webOS|Tizen|SmartTV|SMART-TV|NetCast|HbbTV/i.test(navigator.userAgent);
  var CAP = 2500;
  function trim(cap){
    var ls = window.localStorage, KEY = "tvweb.v1", raw;
    try{ raw = ls.getItem(KEY); }catch(e){ return; }
    if (!raw) return;
    var s;
    try{ s = JSON.parse(raw); }catch(e){ return; }
    raw = null;
    // دليل البرامج الكبير يُحذف على التلفزيون (يُحمَّل من جديد عند الحاجة)
    try{ var ep = ls.getItem("tvweb.epg"); if (ep && ep.length > 300000) ls.removeItem("tvweb.epg"); ep = null; }catch(e){}
    if (!s || !s.channels || s.channels.length <= cap) return;
    var fav = {}, i;
    (s.favs || []).forEach(function(id){ fav[id] = 1; });
    function rank(c){
      var g = c.group || "";
      if (fav[c.id]) return 0;
      if (g === "+18") return 4;
      if (/^عربي · /.test(g)) return 2;
      if (/^أجنبي · /.test(g)) return 3;
      return 1; // ما أضفته بنفسك
    }
    var idx = s.channels.map(function(c, n){ return [rank(c), n]; });
    idx.sort(function(a, b){ return a[0] - b[0] || a[1] - b[1]; });
    var keep = {};
    for (i = 0; i < cap && i < idx.length; i++) keep[idx[i][1]] = 1;
    var kept = {}, out = [];
    s.channels.forEach(function(c, n){ if (keep[n]){ out.push(c); kept[c.id] = 1; } });
    s.channels = out;
    s.favs = (s.favs || []).filter(function(id){ return kept[id]; });
    if (s.last && !kept[s.last]) s.last = null;
    if (s.prev && !kept[s.prev]) s.prev = null;
    s.tvTrimmed = (s.tvTrimmed || 0) + 1;
    try{ ls.setItem(KEY, JSON.stringify(s)); }catch(e){}
    try{
      var h = JSON.parse(ls.getItem("tvweb.health") || "{}"), h2 = {};
      Object.keys(h).forEach(function(id){ if (kept[id]) h2[id] = h[id]; });
      ls.setItem("tvweb.health", JSON.stringify(h2));
    }catch(e){}
  }
  window.TV_CAP = CAP;
  if (TV){ try{ trim(CAP); }catch(e){} }
})();
