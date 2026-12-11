/* يكفي ليُفتح الريموت كتطبيق؛ الشبكة أولاً دائماً ثم النسخة المحفوظة عند انقطاعها.
   طلبات /api لا تمرّ من هنا أبداً (الأوامر يجب أن تكون حيّة) */
var CACHE = "tvremote-v1", SHELL = ["/remote/", "/remote/core.js", "/remote/manifest.webmanifest"];
self.addEventListener("install", function(e){ self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }).catch(function(){})); });
self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(ks){ return Promise.all(ks.filter(function(k){ return k.indexOf("tvremote-") === 0 && k !== CACHE; }).map(function(k){ return caches.delete(k); })); }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener("fetch", function(e){
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.indexOf("/remote/") !== 0) return;
  e.respondWith(fetch(e.request).then(function(r){
    if (r.ok){ var cp = r.clone(); caches.open(CACHE).then(function(c){ c.put(u.pathname === "/remote/index.html" ? "/remote/" : e.request, cp); }); }
    return r;
  }, function(){ return caches.match(e.request, {ignoreSearch: true}).then(function(r){ return r || caches.match("/remote/"); }); }));
});
