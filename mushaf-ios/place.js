// نسخة الآيفون: الموضع من الجهاز نفسه، وطريقة الحساب تُختار. لا يخرج الموضع من الجهاز.
var MushafPlace = (function () {
  "use strict";
  var KEY = "ios_place", MKEY = "ios_method";
  var METHODS = { ummAlQura: "أمّ القرى", egypt: "الهيئة المصرية", mwl: "رابطة العالم الإسلامي", karachi: "كراتشي" };
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var saved = null, asked = false, msg = "";
  try { var s = JSON.parse(get(KEY)); if (s && isFinite(s.lat) && isFinite(s.lon)) saved = s; } catch (e) {}
  function zoneMethod() {
    var z = ""; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    if (/Cairo|Khartoum|Tripoli/.test(z)) return "egypt";
    if (/Riyadh|Kuwait|Qatar|Bahrain|Dubai|Muscat|Aden/.test(z)) return "ummAlQura";
    if (/Karachi|Dhaka|Kolkata|Calcutta|Kabul/.test(z)) return "karachi";
    return "mwl";
  }
  function method() { var m = get(MKEY); return METHODS[m] ? m : zoneMethod(); }
  // بلا موضعٍ لا يُعرض وقتٌ ولا اتجاه: الخطأ هنا أسوأ من الفراغ
  function ready() {
    first(); if (saved) return true;
    var t = { tNextName: "المواقيت", tNextIn: "—", tList: "", tPlace: "", qibDeg: "—", qibWord: "" };
    for (var k in t) { var x = document.getElementById(k); if (x) x.textContent = t[k]; }
    var q = document.getElementById("qibStart"); if (q) q.hidden = true;
    return false;
  }
  function repaint() { try { window.__islamTimes(); } catch (e) {} try { window.__islamQibla(); } catch (e) {} paint(); }
  function locate() {
    asked = true;
    if (!navigator.geolocation) { msg = "تحديد الموضع غير متاح على هذا الجهاز."; paint(); return; }
    msg = "أحدّد موضعك…"; paint();
    navigator.geolocation.getCurrentPosition(function (p) {
      saved = { lat: p.coords.latitude, lon: p.coords.longitude }; set(KEY, JSON.stringify(saved)); msg = ""; repaint();
    }, function (e) {
      msg = e && e.code === 1 ? "لم يُؤذن بالموضع. يُعاد الإذن من: الإعدادات ← المصحف ← الموقع." : "تعذّر تحديد الموضع، أعد المحاولة."; paint();
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600000 });
  }
  function first() { if (!saved && !asked) locate(); else paint(); } // أول فتحٍ للمواقيت أو القبلة
  function paint() {
    var boxes = document.querySelectorAll(".ios-place"), i;
    for (i = 0; i < boxes.length; i++) boxes[i].textContent = msg || (saved ? "" : "حدّد موضعك لتظهر المواقيت والقبلة الصحيحة.");
    var sel = document.getElementById("iosMethod"); if (sel) sel.value = method();
  }
  function card(screen) {
    var c = document.createElement("div"); c.className = "card";
    c.innerHTML = '<p class="hint ios-place" style="margin:0 0 10px"></p><button class="key sm" type="button" style="width:100%">📍 استعمل موضعي</button>';
    c.querySelector("button").addEventListener("click", locate);
    if (screen === "islam-times") {
      var l = document.createElement("label"); l.className = "hint"; l.style.cssText = "display:block;margin-top:14px"; l.textContent = "طريقة الحساب";
      var s = document.createElement("select"); s.id = "iosMethod"; s.style.cssText = "width:100%;margin-top:6px;padding:12px;font:inherit;font-size:16px;color:inherit;background:transparent;border:1px solid currentColor;border-radius:12px";
      Object.keys(METHODS).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = METHODS[k]; s.appendChild(o); });
      s.addEventListener("change", function () { set(MKEY, s.value); repaint(); }); l.appendChild(s); c.appendChild(l);
    }
    document.getElementById(screen).appendChild(c);
  }
  document.addEventListener("DOMContentLoaded", function () { card("islam-times"); card("islam-qibla"); paint(); });
  return { get lat() { return saved.lat; }, get lon() { return saved.lon; }, get tz() { return -new Date().getTimezoneOffset() / 60; }, method: method, ready: ready };
})();
