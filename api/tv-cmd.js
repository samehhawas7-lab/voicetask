// ============================================================
// تلفزيون الويب: التحكّم من الجوال عبر السحابة
// المسار: /api/tv-cmd   (كل الطلبات POST بجسم JSON)
//
// الربط: التلفزيون يطلب رمزاً سرياً طويلاً {op:"pair"} ويعرضه مرة واحدة (QR ونص).
// كل طلب بعدها يحمل الرمز k، والطلب بلا رمز صحيح مربوط يُرفض بـ 401.
// لا يُحفظ الرمز نفسه: المفاتيح في Supabase مشتقّة من بصمته (sha256).
//
//   {op:"pair", revoke?:k}          → {k}      رمز جديد (وإلغاء القديم إن أُرسل)
//   {op:"send", k, cmd:{to,c,a,id}} → {id,now} أمر من الجوال للتلفزيون أو لجهاز الجسر
//   {op:"state", k, shot?}          → {now, tv, bridge, shot?} حالة التلفزيون وجهاز الجسر
//   {op:"tv", k, st?, done?}        → {now, cmds, fast} التلفزيون يسحب أوامره ويرسل حالته
//   {op:"bridge", k, st?, done?, shot?} → {now, cmds, fast, wantShot} جهاز الجسر في البيت
//   {op:"unpair", k}                → إلغاء الربط
//
// الصفوف (جدول system_state): لكل جهة صفّ تكتبه وحدها، فلا يمسح طلبٌ ما كتبه غيره:
//   tvcmd_<h>_q  طابور الأوامر (يكتبه الجوال)    tvcmd_<h>_c  حضور الجوال وطلب اللقطات
//   tvcmd_<h>_s  حالة التلفزيون (يكتبها التلفزيون) tvcmd_<h>_b  حالة جهاز الجسر ولقطته
// الأمر الأقدم من 10 ثوانٍ يُهمل، ولكل ربط حدّ لعدد الأوامر، ولكل عنوان حدّ للطلبات.
// ============================================================

"use strict";
const https = require("https");
const http = require("http");
const crypto = require("crypto");

const CMD_TTL = 10000;          // الأمر الأقدم من هذا يُهمل
const MAX_CMDS_10S = 40;        // حدّ الأوامر لكل ربط في 10 ثوانٍ (الضغط المطوّل يكرّر)
const IP_LIMIT = 90;            // حدّ الطلبات لكل عنوان في 10 ثوانٍ
const PAIR_LIMIT = 6;           // حدّ رموز الربط الجديدة لكل عنوان في الساعة
const CTL_FRESH = 90000;        // الجوال يُعدّ مفتوحاً إن طلب خلال هذه المدة: التلفزيون يسحب بسرعة
const MAX_BYTES = 400 * 1024;   // اللقطة الواحدة صغيرة (JPEG مصغّر)
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // بلا 0 O 1 I حتى لا تختلط عند الكتابة

function supabase(method, pathAndQuery, bodyObj, prefer) {
  const url = new URL(`${process.env.SUPABASE_URL}/rest/v1/${pathAndQuery}`);
  const body = bodyObj ? JSON.stringify(bodyObj) : null;
  const lib = url.protocol === "http:" ? http : https; // http للاختبار المحلي فقط
  return new Promise((resolve, reject) => {
    const req = lib.request({
      hostname: url.hostname, port: url.port || undefined, path: url.pathname + url.search, method,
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
// يقرأ عدّة صفوف بطلب واحد
async function loadMany(keys) {
  const list = keys.map(k => `"${k}"`).join(",");
  const rows = await supabase("GET", `system_state?key=in.(${encodeURIComponent(list)})&select=key,value`);
  const out = {};
  (rows || []).forEach(r => { try { out[r.key] = JSON.parse(r.value); } catch (e) { out[r.key] = null; } });
  return out;
}
function store(key, doc) {
  return supabase("POST", "system_state", { key, value: JSON.stringify(doc) }, "resolution=merge-duplicates,return=minimal");
}
function drop(key) {
  return supabase("DELETE", `system_state?key=eq.${encodeURIComponent(key)}`, null, "return=minimal");
}

function newToken() {
  const b = crypto.randomBytes(20); let s = "";
  for (let i = 0; i < 20; i++) s += ALPHA[b[i] & 31];
  return s; // 20 حرفاً × 5 بتات = 100 بت
}
function cleanToken(v) {
  const s = String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length !== 20) return "";
  for (let i = 0; i < s.length; i++) if (ALPHA.indexOf(s[i]) < 0) return "";
  return s;
}
function roomKeys(k) {
  const h = crypto.createHash("sha256").update("tvcmd|" + k).digest("hex").slice(0, 32);
  const p = "tvcmd_" + h;
  return { q: p + "_q", c: p + "_c", s: p + "_s", b: p + "_b" };
}

// ---------- حدّ الطلبات لكل عنوان (في ذاكرة النسخة الشغّالة: حماية أولى رخيصة) ----------
const hits = new Map();
function limited(ip, bucket, max, windowMs) {
  const key = bucket + "|" + ip, now = Date.now();
  let h = hits.get(key);
  if (!h || now - h.t > windowMs) { h = { t: now, n: 0 }; hits.set(key, h); }
  h.n++;
  if (hits.size > 5000) { for (const [k, v] of hits) if (now - v.t > 3600000) hits.delete(k); }
  return h.n > max;
}
function clientIp(req) {
  const f = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return f || (req.socket && req.socket.remoteAddress) || "?";
}

// ---------- الأوامر المسموحة ووسائطها ----------
const str = (v, n) => String(v == null ? "" : v).slice(0, n);
const int = (v, lo, hi) => { const n = parseInt(v, 10); return isFinite(n) && n >= lo && n <= hi ? n : null; };
const TV_KEYS = ["up", "down", "left", "right", "ok", "back", "red", "green", "yellow", "blue", "info"];
const BTN = /^(UP|DOWN|LEFT|RIGHT|ENTER|BACK|HOME|EXIT|MENU|QMENU|INFO|GUIDE|LIST|CC|SEARCH|DASH|RED|GREEN|YELLOW|BLUE|PLAY|PAUSE|STOP|REWIND|FASTFORWARD|CHANNELUP|CHANNELDOWN|VOLUMEUP|VOLUMEDOWN|MUTE|[0-9])$/;
const MEDIA = ["play", "pause", "stop", "rewind", "forward"];
function cleanCmd(cmd) {
  if (!cmd || typeof cmd !== "object") return null;
  const to = cmd.to === "bridge" ? "bridge" : "tv";
  const c = str(cmd.c, 20), a = cmd.a && typeof cmd.a === "object" ? cmd.a : {};
  const id = str(cmd.id, 24).replace(/[^\w-]/g, "") || crypto.randomBytes(6).toString("hex");
  let args = {};
  if (to === "tv") {
    switch (c) {
      case "play": {
        const n = int(a.n, 1, 99999), name = str(a.name, 120);
        if (!n && !name) return null; args = { n, name, g: str(a.g, 60) }; break;
      }
      case "zap": args = { d: a.d < 0 ? -1 : 1 }; break;
      case "key": if (TV_KEYS.indexOf(a.k) < 0) return null; args = { k: a.k }; break;
      case "digit": { const d = int(a.d, 0, 9); if (d === null) return null; args = { d }; break; }
      case "vol": args = { d: a.d < 0 ? -1 : 1 }; break;
      case "fav": args = typeof a.on === "boolean" ? { on: a.on } : {}; break;
      case "group": args = { g: str(a.g, 60) }; break;
      case "list": case "guide": case "fit": case "subs": case "mute": case "pause": case "reload": case "ping": case "last": break;
      default: return null;
    }
  } else {
    switch (c) {
      case "btn": if (!BTN.test(str(a.k, 12))) return null; args = { k: str(a.k, 12) }; break;
      case "vol": args = { d: a.d < 0 ? -1 : 1 }; break;
      case "app": if (!/^[\w.-]{1,80}$/.test(str(a.id, 80))) return null; args = { id: str(a.id, 80) };
        if (a.u != null) { const u = str(a.u, 300); if (!/^https:\/\/[^\s"'<>\\]+$/.test(u)) return null; args.u = u; }
        else if (a.p != null) { const p = str(a.p, 200); if (!/^[\w\-=&?.:\/%]+$/.test(p)) return null; args.p = p; }
        break;
      case "close": if (!/^[\w.-]{1,80}$/.test(str(a.id, 80))) return null; args = { id: str(a.id, 80) }; break;
      case "power": args = { on: !!a.on }; break;
      case "screen": args = { on: !!a.on }; break;
      case "media": if (MEDIA.indexOf(a.k) < 0) return null; args = { k: a.k }; break;
      case "ch": args = { d: a.d < 0 ? -1 : 1 }; break;
      // الكتابة في مربعات البحث على التلفزيون (نص قصير فقط)
      case "text": { const t = str(a.s, 200); if (!t) return null; args = { s: t }; break; }
      case "del": args = { n: int(a.n, 1, 50) || 1 }; break;
      // لوحة اللمس: حركة المؤشر مجمّعة
      case "move": { const dx = int(a.dx, -600, 600), dy = int(a.dy, -600, 600); if (dx === null || dy === null || (!dx && !dy)) return null; args = { dx, dy }; break; }
      case "mute": case "webtv": case "ping": case "enter": case "click": case "pair": case "restart": case "install": break;
      default: return null;
    }
  }
  return { id, t: 0, to, c, a: args };
}

// الحالة كما يرسلها التلفزيون أو الجسر: نقيّد الحجم ولا نثق بالمحتوى
function cleanState(st) {
  if (!st || typeof st !== "object") return null;
  const s = JSON.stringify(st);
  if (s.length > 12000) return null;
  return st;
}
const doneIds = (a) => (Array.isArray(a) ? a : []).slice(0, 40).map(v => str(v, 24).replace(/[^\w-]/g, "")).filter(Boolean);
function mergeDone(old, add, now) {
  const list = (Array.isArray(old) ? old : []).filter(d => now - d[1] < 60000);
  add.forEach(id => { if (!list.some(d => d[0] === id)) list.push([id, now]); });
  return list.slice(-40);
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve) => {
    const parts = []; let size = 0;
    req.on("data", c => { size += c.length; if (size <= MAX_BYTES) parts.push(c); });
    req.on("end", () => {
      if (size > MAX_BYTES) return resolve({ __big: true });
      try { resolve(JSON.parse(Buffer.concat(parts).toString("utf8") || "{}")); } catch (e) { resolve({}); }
    });
  });
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // الريموت يُفتح أيضاً محقوناً في صفحة التلفزيون (أصل آخر)، فنسمح بكل الأصول:
  // الحماية هنا بالرمز السري لا بالأصل
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  const send = (status, obj) => { res.statusCode = status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(obj)); };
  if (req.method !== "POST") return send(405, { error: "method" });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_KEY) return send(500, { error: "storage_not_configured" });
  const ip = clientIp(req);
  if (limited(ip, "all", IP_LIMIT, 10000)) return send(429, { error: "rate_limited" });
  const b = await readBody(req);
  if (b.__big) return send(413, { error: "too_large" });
  const now = Date.now();

  try {
    if (b.op === "pair") {
      if (limited(ip, "pair", PAIR_LIMIT, 3600000)) return send(429, { error: "rate_limited" });
      const old = cleanToken(b.revoke);
      if (old) {
        const ok = await loadMany([roomKeys(old).q]);
        if (ok[roomKeys(old).q]) for (const key of Object.values(roomKeys(old))) { try { await drop(key); } catch (e) {} }
      }
      const k = newToken();
      await store(roomKeys(k).q, { created: now, cmds: [] });
      return send(200, { k, now });
    }

    const k = cleanToken(b.k);
    if (!k) return send(401, { error: "pair_required" });
    const R = roomKeys(k);
    const rows = await loadMany([R.q, R.c, R.s, R.b]);
    const q = rows[R.q];
    if (!q) return send(401, { error: "not_paired" });
    const ctl = rows[R.c] || { t: 0 };
    const fresh = (q.cmds || []).filter(x => now - x.t < CMD_TTL);

    if (b.op === "unpair") {
      for (const key of Object.values(R)) { try { await drop(key); } catch (e) {} }
      return send(200, { ok: true });
    }

    if (b.op === "send") {
      const cmd = cleanCmd(b.cmd);
      if (!cmd) return send(400, { error: "bad_cmd" });
      if (fresh.some(x => x.id === cmd.id)) return send(200, { id: cmd.id, now, dup: true });
      if (fresh.length >= MAX_CMDS_10S) return send(429, { error: "too_many_cmds" });
      cmd.t = now;
      fresh.push(cmd);
      await store(R.q, { created: q.created || now, cmds: fresh });
      if (now - (ctl.t || 0) > 10000) await store(R.c, Object.assign({}, ctl, { t: now }));
      return send(200, { id: cmd.id, now });
    }

    if (b.op === "state") {
      const c2 = Object.assign({}, ctl);
      let dirty = now - (ctl.t || 0) > 10000;
      if (b.shot && (ctl.shotUntil || 0) - now < 5000) { c2.shotUntil = now + 8000; dirty = true; }
      if (dirty) { c2.t = now; await store(R.c, c2); }
      const tv = rows[R.s] || null, br = rows[R.b] || null;
      const out = {
        now,
        tv: tv ? { t: tv.t, st: tv.st || null, done: tv.done || [] } : null,
        bridge: br ? { t: br.t, st: br.st || null, done: br.done || [] } : null,
        pending: fresh.map(x => x.id)
      };
      if (b.shot && br && br.shot && now - br.shot.t < 15000) out.shot = br.shot;
      return send(200, out);
    }

    if (b.op === "tv" || b.op === "bridge") {
      const isTv = b.op === "tv", key = isTv ? R.s : R.b;
      const old = rows[key] || {};
      const st = cleanState(b.st), done = doneIds(b.done);
      const doc = Object.assign({}, old);
      let dirty = !old.t || now - old.t > 5000 || done.length > 0;
      if (st) { doc.st = st; dirty = true; }
      if (done.length) doc.done = mergeDone(old.done, done, now);
      if (!isTv && typeof b.shot === "string" && b.shot.length < MAX_BYTES && /^data:image\/(jpeg|png);base64,/.test(b.shot)) {
        doc.shot = { t: now, img: b.shot }; dirty = true;
      } else if (!isTv && doc.shot && now - doc.shot.t > 30000) { delete doc.shot; dirty = true; }
      if (dirty) { doc.t = now; await store(key, doc); }
      const out = {
        now,
        cmds: fresh.filter(x => x.to === b.op).map(x => ({ id: x.id, t: x.t, c: x.c, a: x.a })),
        fast: now - (ctl.t || 0) < CTL_FRESH
      };
      if (!isTv) out.wantShot = (ctl.shotUntil || 0) > now;
      return send(200, out);
    }
    return send(400, { error: "bad_op" });
  } catch (e) {
    console.error("tv-cmd:", e.message);
    return send(502, { error: "storage_error" });
  }
};
