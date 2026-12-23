// ============================================================
// جسر الجوال: يخلّي Claude يجرّب أوامر على التلفزيون الحقيقي
// عن طريق صفحة الريموت المفتوحة على جوال صاحب البيت داخل شبكته.
//
//   الجوال (صفحة الريموت) ──يسحب الأوامر / يرسل النتائج──▶ هذا المسار ◀── Claude
//
// كل جلسة لها رمز عشوائي طويل يظهر على شاشة الجوال فقط، وتنتهي بعد ساعة،
// أو لما صاحب البيت يضغط «إيقاف». كل طرف يكتب في مفتاح خاص به، فما يضيع أمر:
//   bridge_<id>_q : الأوامر (يكتبها Claude) — {exp, closed, seq, cmds:[{seq,t,...}]}
//   bridge_<id>_r : الحالة والنتائج (يكتبها الجوال) — {seen, info, results:[...]}
//
//   POST {op:"open"}                         → {id, exp}             (الجوال)
//   POST {op:"pull", id, done, results, info}→ {cmds, closed, exp}   (الجوال)
//   POST {op:"close", id}                    → {ok}                  (الجوال)
//   POST {op:"cmd", id, cmd}                 → {seq}                 (Claude)
//   GET  ?id=…                               → الحالة وآخر النتائج     (Claude)
//   GET  ?id=…&cmd={json}                    → {seq} نفس op:"cmd"      (Claude)
//
// الأوامر المسموحة فقط: req (طلب ssap:// للتلفزيون)، btn (زر)، info، get (قراءة
// صفحة من نفس الجهاز المفتوح عليه الجسر: التلفزيون أو الراوتر)، post (تغيير على
// نفس الجهاز — لا يُنفّذ إلا بعد موافقة صاحب البيت على الجوال). الجوال يرفض غيرها.
// ============================================================
"use strict";
const https = require("https");
const crypto = require("crypto");

const TTL_MS = 60 * 60 * 1000;
const MAX_CMDS = 200;
const MAX_RESULTS = 60;
const MAX_BODY = 512 * 1024;
const TYPES = ["req", "btn", "info", "get", "post"];
// الرؤوس المسموح إرسالها مع get/post (رمز الحماية في راوترات هواوي ونوع المحتوى)
const HEADERS = ["__RequestVerificationToken", "Content-Type"];

function supabase(method, pathAndQuery, bodyObj, prefer) {
  const url = new URL(`${process.env.SUPABASE_URL}/rest/v1/${pathAndQuery}`);
  const body = bodyObj ? JSON.stringify(bodyObj) : null;
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: url.hostname, path: url.pathname + url.search, method,
      headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_KEY}`, Prefer: prefer || "return=representation" }
    }, (res) => {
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
async function load(key) {
  const r = await supabase("GET", `system_state?key=eq.${encodeURIComponent(key)}&select=value`);
  if (!r.length) return null;
  try { return JSON.parse(r[0].value); } catch (e) { return null; }
}
async function store(key, doc) {
  await supabase("POST", "system_state", { key, value: JSON.stringify(doc) }, "resolution=merge-duplicates,return=minimal");
}
async function drop(key) {
  await supabase("DELETE", `system_state?key=eq.${encodeURIComponent(key)}`, null, "return=minimal");
}

const qKey = (id) => "bridge_" + id + "_q";
const rKey = (id) => "bridge_" + id + "_r";
const validId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);

function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve) => {
    let d = "", size = 0;
    req.on("data", c => { size += c.length; if (size <= MAX_BODY) d += c; });
    req.on("end", () => { if (size > MAX_BODY) return resolve(null); try { resolve(JSON.parse(d || "{}")); } catch (e) { resolve(null); } });
  });
}

// أمر نظيف ومحدود الحجم، وإلا null
function cleanCmd(c) {
  if (!c || TYPES.indexOf(c.t) < 0) return null;
  if (c.t === "req") {
    if (typeof c.uri !== "string" || !/^ssap:\/\/[\w./-]{1,120}$/.test(c.uri)) return null;
    const p = c.payload === undefined ? undefined : c.payload;
    if (p !== undefined && JSON.stringify(p).length > 4000) return null;
    return { t: "req", uri: c.uri, payload: p };
  }
  if (c.t === "btn") {
    if (typeof c.name !== "string" || !/^[A-Z0-9_]{1,24}$/.test(c.name)) return null;
    return { t: "btn", name: c.name };
  }
  if (c.t === "get" || c.t === "post") {
    // مسار على نفس الجهاز فقط: يبدأ بـ / واحدة (// تعني موقعاً آخر)
    if (typeof c.path !== "string" || !/^\/(?!\/)[\w./?=&%:-]{0,200}$/.test(c.path) || c.path.indexOf("\\") >= 0) return null;
    const out = { t: c.t, path: c.path };
    if (c.headers && typeof c.headers === "object") {
      const h = {};
      for (const k of Object.keys(c.headers)) {
        if (HEADERS.indexOf(k) < 0 || typeof c.headers[k] !== "string" || c.headers[k].length > 200) return null;
        h[k] = c.headers[k];
      }
      out.headers = h;
    }
    if (c.t === "post") {
      if (typeof c.body !== "string" || c.body.length > 4000) return null;
      out.body = c.body;
    }
    return out;
  }
  return { t: "info" };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  const send = (status, obj) => { res.statusCode = status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(obj)); };
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_KEY) return send(500, { error: "storage_not_configured" });

  try {
    if (req.method === "GET") {
      const id = req.query && req.query.id;
      if (!validId(id)) return send(404, { error: "not_found" });
      let [q, r] = await Promise.all([load(qKey(id)), load(rKey(id))]);
      if (!q) return send(404, { error: "not_found" });
      const now = Date.now();
      // إرسال أمر في الرابط نفسه (?id=…&cmd={json}) لأن أداة Claude تقرأ بالـ GET فقط
      if (req.query.cmd) {
        if (q.closed || q.exp <= now) return send(410, { error: "closed" });
        let c = null; try { c = cleanCmd(JSON.parse(req.query.cmd)); } catch (e) {}
        if (!c) return send(400, { error: "bad_cmd", allowed: TYPES });
        q.seq = (q.seq || 0) + 1; c.seq = q.seq; c.at = now;
        q.cmds = (q.cmds || []).concat([c]).slice(-MAX_CMDS);
        await store(qKey(id), q);
        return send(200, { seq: c.seq });
      }
      return send(200, {
        live: !q.closed && q.exp > now && r && now - (r.seen || 0) < 15000,
        closed: !!q.closed, exp: q.exp, seen: r ? r.seen : 0,
        sent: q.seq, info: r ? r.info : null, results: r ? r.results : []
      });
    }
    if (req.method !== "POST") return send(405, { error: "method" });
    const b = await readBody(req);
    if (!b) return send(400, { error: "bad_body" });

    if (b.op === "open") {
      const id = crypto.randomBytes(16).toString("hex");
      const exp = Date.now() + TTL_MS;
      await store(qKey(id), { exp, closed: false, seq: 0, cmds: [] });
      await store(rKey(id), { seen: Date.now(), info: null, results: [] });
      return send(200, { id, exp });
    }

    if (!validId(b.id)) return send(404, { error: "not_found" });
    const q = await load(qKey(b.id));
    if (!q) return send(404, { error: "not_found" });
    const live = !q.closed && q.exp > Date.now();

    if (b.op === "cmd") {
      if (!live) return send(410, { error: "closed" });
      const c = cleanCmd(b.cmd);
      if (!c) return send(400, { error: "bad_cmd", allowed: TYPES });
      q.seq = (q.seq || 0) + 1;
      c.seq = q.seq; c.at = Date.now();
      q.cmds = (q.cmds || []).concat([c]).slice(-MAX_CMDS);
      await store(qKey(b.id), q);
      return send(200, { seq: c.seq });
    }

    if (b.op === "pull") {
      const r = (await load(rKey(b.id))) || { results: [] };
      r.seen = Date.now();
      if (b.info && typeof b.info === "object") r.info = b.info;
      if (Array.isArray(b.results) && b.results.length) {
        r.results = (r.results || []).concat(b.results.slice(0, 20)).slice(-MAX_RESULTS);
      }
      await store(rKey(b.id), r);
      const done = Number(b.done) || 0;
      return send(200, { cmds: live ? (q.cmds || []).filter(c => c.seq > done) : [], closed: !live, exp: q.exp });
    }

    if (b.op === "close") {
      q.closed = true; q.cmds = [];
      await store(qKey(b.id), q);
      return send(200, { ok: true });
    }

    if (b.op === "purge") { // تنظيف يدوي للجلسة بعد انتهائها
      if (live) return send(409, { error: "still_open" });
      await Promise.all([drop(qKey(b.id)), drop(rKey(b.id))]);
      return send(200, { ok: true });
    }

    return send(400, { error: "bad_op" });
  } catch (e) {
    return send(500, { error: "server", detail: String(e.message || e).slice(0, 120) });
  }
};
