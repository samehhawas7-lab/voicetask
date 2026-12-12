// ============================================================
// تلفزيون الويب: مزامنة القنوات المضافة والمفضّلة بين أجهزة المستخدم
// المسار: /api/tv-sync
// التخزين: جدول system_state في Supabase، المفتاح tvsync_<الرمز>
//   GET  ?code=12345678            → {channels, favs, t}
//   POST {create:true}             → رمز جديد مع قائمة فارغة
//   GET  ?code=…&stats=1           → أعداد القنوات لكل جهاز
//   GET  ?code=…&list=<جهاز>       → أسماء قنوات الجهاز وأقسامها وحالتها (بلا الروابط)
//   POST {code, stats:{device,…,list}, replaces} → يحفظ أعداد قنوات الجهاز وقائمته
//                                    (replaces: معرّف قديم للجهاز نفسه يُحذف من الإحصائيات)
// الأجهزة التي لم ترسل منذ أكثر من يومين تُحذف من الإحصائيات مع قوائمها.
//   POST {code, add, favAdd}        → يضيف القنوات والمفضّلة ويعيد القائمة كاملة (تُنشأ عند أول إضافة)
//   POST {code, nums:{look, take, seed}} → أرقام القنوات الثابتة المشتركة بين الأجهزة (انظر numbers أدناه)
// التطبيق يستخدم الرمز 00000000 تلقائياً؛ الحذف يبقى على كل جهاز ولا يُرسل هنا.
// ============================================================

"use strict";
const https = require("https");
const crypto = require("crypto");

const MAX_CHANNELS = 6000;
const MAX_BYTES = 3 * 1024 * 1024;
const STALE_MS = 2 * 864e5; // جهاز لم يرسل منذ يومين يُعدّ قديماً

function supabase(method, pathAndQuery, bodyObj, prefer) {
  const url = new URL(`${process.env.SUPABASE_URL}/rest/v1/${pathAndQuery}`);
  const body = bodyObj ? JSON.stringify(bodyObj) : null;
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: url.hostname, path: url.pathname + url.search, method,
      headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_KEY}`, Prefer: prefer || "return=representation" }
    }, (res) => {
      // نجمع البايتات ثم نفكّ الترميز مرة واحدة: فكّ كل جزء وحده يكسر الحرف العربي
      // الذي يقع على حدّ بين جزأين (كان يظهر قسم «أفلا��» بجانب «أفلام»)
      const parts = []; res.on("data", c => parts.push(c));
      res.on("end", () => {
        if (res.statusCode >= 400) return reject(new Error(`Supabase ${res.statusCode}`));
        const d = Buffer.concat(parts).toString("utf8");
        try { resolve(d ? JSON.parse(d) : []); } catch (e) { resolve([]); }
      });
    });
    req.on("error", reject); if (body) req.write(body); req.end();
  });
}
const keyOf = (code) => "tvsync_" + code;
async function load(code) {
  const r = await supabase("GET", `system_state?key=eq.${encodeURIComponent(keyOf(code))}&select=value`);
  if (!r.length) return null;
  try { return JSON.parse(r[0].value); } catch (e) { return { channels: [], favs: [], t: 0 }; }
}
async function store(code, doc) {
  await supabase("POST", "system_state", { key: keyOf(code), value: JSON.stringify(doc) }, "resolution=merge-duplicates,return=minimal");
}
async function drop(code) {
  await supabase("DELETE", `system_state?key=eq.${encodeURIComponent(keyOf(code))}`, null, "return=minimal");
}
// يحذف الأجهزة القديمة (ومعرّفاتها المستبدلة) ويعيد معرّفاتها لحذف قوائمها
function prune(st, extra) {
  const gone = [], now = Date.now();
  Object.keys(st.devices || {}).forEach(k => {
    if (extra.indexOf(k) >= 0 || now - (st.devices[k].t || 0) > STALE_MS) { delete st.devices[k]; gone.push(k); }
  });
  return gone;
}

const str = (v, n) => String(v == null ? "" : v).slice(0, n);
function cleanChannel(c) {
  if (!c || typeof c !== "object") return null;
  const url = str(c.url, 2000);
  if (!/^https?:\/\//i.test(url)) return null;
  return { name: str(c.name, 200) || "قناة", url, group: str(c.group, 100), logo: str(c.logo, 1000), tvgId: str(c.tvgId, 200) };
}
const urls = (a) => (Array.isArray(a) ? a : []).map(u => str(u, 2000)).filter(Boolean);

// ---------- أرقام القنوات الثابتة ----------
// كل رابط قناة يأخذ رقماً مرة واحدة ولا يتغيّر بعدها، ويبقى نفسه على كل الأجهزة.
// الخطة تُنشأ مرة واحدة من ترتيب التلفزيون (seed) حتى تبقى أرقامه كما اعتادها المستخدم،
// وكل قناة جديدة بعد ذلك تأخذ الرقم التالي. الرقم لا يُعاد استخدامه حتى لو حُذفت القناة.
//   look: روابط يُسأل عن أرقامها فقط (قنوات قيد الفحص قد تُحذف)
//   take: روابط تأخذ رقماً جديداً إن لم يكن لها رقم
//   seed: [[رابط، رقم]…] من التلفزيون، يُستخدم فقط إن لم توجد خطة بعد
// الجواب: {m:{رابط: رقم}} للروابط المطلوبة فقط، أو {wait:true} إن لم توجد خطة ولم يُرسل seed.
const MAX_NUMS = 40000;
async function numbers(code, q) {
  const list = (a, n) => (Array.isArray(a) ? a : []).slice(0, n).map(u => str(u, 2000)).filter(u => /^https?:\/\//i.test(u));
  const look = list(q.look, 30000), take = list(q.take, 30000);
  let plan = await load("nums_" + code), changed = false;
  if (!plan || !plan.m) {
    const seed = (Array.isArray(q.seed) ? q.seed : []).slice(0, 30000);
    if (seed.length < 20) return { wait: true };
    plan = { m: {}, n: 1, t: Date.now(), seeded: seed.length };
    const used = {};
    seed.forEach(r => {
      if (!Array.isArray(r)) return;
      const u = str(r[0], 2000), no = parseInt(r[1], 10);
      if (!/^https?:\/\//i.test(u) || !(no >= 1 && no <= 1e6) || plan.m[u] || used[no]) return;
      plan.m[u] = no; used[no] = 1; if (no >= plan.n) plan.n = no + 1;
    });
    changed = true;
  }
  let count = Object.keys(plan.m).length;
  take.forEach(u => { if (!plan.m[u] && count < MAX_NUMS) { plan.m[u] = plan.n++; count++; changed = true; } });
  if (changed) { plan.t = Date.now(); await store("nums_" + code, plan); }
  const out = {};
  look.concat(take, (Array.isArray(q.seed) ? q.seed : []).map(r => Array.isArray(r) ? str(r[0], 2000) : ""))
    .forEach(u => { if (plan.m[u]) out[u] = plan.m[u]; });
  return { m: out, n: plan.n };
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve) => {
    const parts = []; let size = 0;
    req.on("data", c => { size += c.length; if (size <= MAX_BYTES) parts.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(parts).toString("utf8") || "{}")); } catch (e) { resolve({}); } });
  });
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // الريموت (tv.html) قد يُفتح من خادم البيت، فيطلب من نطاق آخر
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  const send = (status, obj) => { res.statusCode = status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(obj)); };
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_KEY) return send(500, { error: "storage_not_configured" });
  try {
    if (req.method === "GET") {
      const code = str(new URL(req.url, "http://x").searchParams.get("code"), 20);
      if (!/^\d{8}$/.test(code)) return send(400, { error: "bad_code" });
      const sp = new URL(req.url, "http://x").searchParams;
      if (sp.get("list")) { // قائمة قنوات جهاز: [[الاسم، القسم، الحالة 1 تعمل / 0 معطّلة / null لم تُفحص]]
        const dev = str(sp.get("list"), 40).replace(/[^\w-]/g, "");
        const l = await load("list_" + code + "_" + dev);
        return l ? send(200, l) : send(404, { error: "not_found" });
      }
      if (sp.get("stats")) {
        const st = (await load("stats_" + code)) || { devices: {} };
        prune(st, []); // العرض بلا الأجهزة القديمة (الحذف الفعلي عند الإرسال القادم)
        return send(200, st);
      }
      const doc = await load(code);
      return doc ? send(200, doc) : send(404, { error: "not_found" });
    }
    if (req.method !== "POST") return send(405, { error: "method" });
    const b = await readBody(req);

    if (b.create) {
      let code, tries = 0;
      do { code = String(crypto.randomInt(10000000, 100000000)); tries++; } while (tries < 5 && await load(code));
      const doc = { channels: [], favs: [], t: Date.now() };
      await store(code, doc);
      return send(200, Object.assign({ code }, doc));
    }

    const code = str(b.code, 20);
    if (!/^\d{8}$/.test(code)) return send(400, { error: "bad_code" });
    if (b.nums && typeof b.nums === "object") return send(200, await numbers(code, b.nums));
    if (b.stats && typeof b.stats === "object") {
      const d = b.stats, id = str(d.device, 40).replace(/[^\w-]/g, "");
      if (!id) return send(400, { error: "bad_device" });
      const num = (v) => Math.max(0, Math.min(1e7, parseInt(v, 10) || 0));
      const groups = {};
      Object.keys(d.groups || {}).slice(0, 200).forEach(k => { groups[str(k, 100)] = num(d.groups[k]); });
      const st = (await load("stats_" + code)) || { devices: {} };
      st.devices[id] = { name: str(d.name, 40), total: num(d.total), ok: num(d.ok), bad: num(d.bad), favs: num(d.favs),
        progress: str(d.progress, 120), diag: str(d.diag, 200), groups, t: Date.now() };
      const old = (Array.isArray(b.replaces) ? b.replaces : [b.replaces]).map(v => str(v, 40).replace(/[^\w-]/g, "")).filter(v => v && v !== id);
      const gone = prune(st, old);
      const ids = Object.keys(st.devices).sort((a, c) => st.devices[c].t - st.devices[a].t);
      ids.slice(10).forEach(k => { delete st.devices[k]; gone.push(k); }); // آخر 10 أجهزة فقط
      await store("stats_" + code, st);
      for (const k of gone) { try { await drop("list_" + code + "_" + k); } catch (e) {} }
      if (Array.isArray(d.list)) {
        const list = d.list.slice(0, 30000).map(r => Array.isArray(r) ? [str(r[0], 120), str(r[1], 60), r[2] === 1 ? 1 : r[2] === 0 ? 0 : null] : null).filter(Boolean);
        await store("list_" + code + "_" + id, { name: str(d.name, 40), t: Date.now(), list });
      }
      return send(200, { ok: true });
    }
    const doc = (await load(code)) || { channels: [], favs: [], t: 0 }; // أول إضافة تنشئ القائمة
    doc.channels = Array.isArray(doc.channels) ? doc.channels : [];
    doc.favs = Array.isArray(doc.favs) ? doc.favs : [];

    const gone = new Set(urls(b.remove));
    if (gone.size) doc.channels = doc.channels.filter(c => !gone.has(c.url));
    const have = new Set(doc.channels.map(c => c.url));
    (Array.isArray(b.add) ? b.add : []).forEach(c => {
      c = cleanChannel(c);
      if (c && !have.has(c.url) && doc.channels.length < MAX_CHANNELS) { have.add(c.url); doc.channels.push(c); }
    });
    const favOut = new Set(urls(b.favRemove));
    const favs = doc.favs.filter(u => !favOut.has(u));
    urls(b.favAdd).forEach(u => { if (favs.indexOf(u) < 0) favs.push(u); });
    doc.favs = favs.slice(0, MAX_CHANNELS);
    doc.t = Date.now();

    if (JSON.stringify(doc).length > MAX_BYTES) return send(413, { error: "too_large" });
    await store(code, doc);
    return send(200, doc);
  } catch (e) {
    console.error("tv-sync:", e.message);
    return send(502, { error: "storage_error" });
  }
};
