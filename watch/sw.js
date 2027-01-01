/* يجعل الصفحة قابلة للتثبيت كتطبيق. يخزّن ملفات الواجهة فقط (لا البثّ):
   الشبكة أولاً حتى تصل التحديثات فوراً، والنسخة المخزّنة عند انقطاع الاتصال. */
const CACHE = 'tvweb-v11';
const SHELL = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // فتح الصفحة نفسها يُترك للمتصفّح: متصفّحات التلفزيون القديمة تفشل هنا فتظهر «صفحة الويب غير متاحة».
  if (e.request.mode === 'navigate') return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request.url)))
  );
});
