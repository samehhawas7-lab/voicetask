/* ذاكرة متصفح التلفزيون محدودة: آلاف القنوات المحفوظة تمنع الصفحة من الفتح
   («لا تتوفر ذاكرة كافية»). هذا الملف الصغير يعمل قبل التطبيق ويقلّص ما هو محفوظ
   على التلفزيون إلى حدّ أقصى، مع إبقاء المفضّلة وقنواتك ثم القنوات العربية أولاً.
   ويحذف ما لا يحتاجه التلفزيون: الشعارات (لا تُعرض عليه)، وحالات قنوات محذوفة،
   ودليل البرامج إن كبر. */
(function(){
  "use strict";
  var TV = window.FORCE_TV || /[?&]tv=1/.test(location.search) || /Web0S|webOS|Tizen|SmartTV|SMART-TV|NetCast|HbbTV/i.test(navigator.userAgent);
  var CAP = 2000, EPG_MAX = 150000;
  function trim(cap){
    var ls = window.localStorage, KEY = "tvweb.v1", raw;
    try{ raw = ls.getItem(KEY); }catch(e){ return; }
    // دليل البرامج الكبير يُحذف على التلفزيون (يُحمَّل من جديد عند الحاجة)
    try{ var ep = ls.getItem("tvweb.epg"); if (ep && ep.length > EPG_MAX) ls.removeItem("tvweb.epg"); ep = null; }catch(e){}
    if (!raw) return;
    var s;
    try{ s = JSON.parse(raw); }catch(e){ return; }
    raw = null;
    if (!s || !s.channels) return;
    var changed = false, i;
    if (s.channels.length > cap){
      var fav = {};
      (s.favs || []).forEach(function(id){ fav[id] = 1; });
      var rank = function(c){
        var g = c.group || "";
        if (fav[c.id]) return 0;
        if (g === "+18" || g === "خاصة") return 4;
        if (/^عربي · /.test(g)) return 2;
        if (/^أجنبي · /.test(g)) return 3;
        return 1; // ما أضفته بنفسك
      };
      var idx = s.channels.map(function(c, n){ return [rank(c), n]; });
      idx.sort(function(a, b){ return a[0] - b[0] || a[1] - b[1]; });
      var keep = {}, out = [];
      for (i = 0; i < cap && i < idx.length; i++) keep[idx[i][1]] = 1;
      s.channels.forEach(function(c, n){ if (keep[n]) out.push(c); });
      s.channels = out;
      s.tvTrimmed = (s.tvTrimmed || 0) + 1;
      changed = true;
    }
    var kept = {};
    s.channels.forEach(function(c){ kept[c.id] = 1; if (c.logo){ c.logo = ""; changed = true; } });
    var nf = (s.favs || []).filter(function(id){ return kept[id]; });
    if (nf.length !== (s.favs || []).length){ s.favs = nf; changed = true; }
    if (s.last && !kept[s.last]){ s.last = null; changed = true; }
    if (s.prev && !kept[s.prev]){ s.prev = null; changed = true; }
    // قوائم «ما حذفته» تكبر مع الوقت: يكفي التلفزيون آخر 1500
    ["hidden", "unfav"].forEach(function(k){ if (s[k] && s[k].length > 1500){ s[k] = s[k].slice(-1500); changed = true; } });
    if (changed){
      try{ ls.setItem(KEY, JSON.stringify(s)); }catch(e){}
    }
    s = null;
    try{ // حالات القنوات: نُبقي فقط ما يخصّ القنوات الموجودة
      var h = JSON.parse(ls.getItem("tvweb.health") || "{}"), h2 = {}, n = 0, m = 0;
      for (var id in h){ m++; if (kept[id]){ h2[id] = h[id]; n++; } }
      if (n !== m) ls.setItem("tvweb.health", JSON.stringify(h2));
    }catch(e){}
  }
  window.TV_CAP = CAP;
  if (TV){ try{ trim(CAP); }catch(e){} }
})();
