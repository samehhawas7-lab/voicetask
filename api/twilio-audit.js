// ============================================================
// فحص حساب Twilio — قراءة فقط
// يجمع بيانات الحساب ورقم الواتساب وخدمات الرسائل والقوالب وآخر الرسائل،
// ويرجعها نصاً جاهزاً للنسخ، مع تغطية كل ما هو سري.
//
// مقفول: لا يعمل إلا إذا ضُبط في Vercel المتغيّر TWILIO_AUDIT_KEY
// (16 حرفاً على الأقل)، وأُرسل نفسه في الرابط: /api/twilio-audit?key=...
// بغير ذلك يرجع 404 كأنه غير موجود.
//
// لا يرسل رسائل، ولا يعدّل أي إعداد، ولا يطبع التوكن ولا أي SID كاملاً،
// ولا محتوى الرسائل، ولا أرقام الناس (آخر 4 أرقام فقط).
// ============================================================
"use strict";
const https = require("https");
const crypto = require("crypto");

const SANDBOX = "+14155238886";

function mask(sid) {
  const s = String(sid || "");
  return s.length > 10 ? s.slice(0, 6) + "…" + s.slice(-4) : (s ? "…" : "");
}
function last4(num) {
  const d = String(num || "").replace(/\D/g, "");
  return d ? "…" + d.slice(-4) : "—";
}
function plain(num) { return String(num || "").replace(/^whatsapp:/i, ""); }

function keyOk(given) {
  const want = process.env.TWILIO_AUDIT_KEY || "";
  if (want.length < 16 || !given) return false;
  const a = crypto.createHash("sha256").update(String(given)).digest();
  const b = crypto.createHash("sha256").update(want).digest();
  return crypto.timingSafeEqual(a, b);
}

// طلب GET فقط — لا يوجد في هذا الملف أي طلب كتابة
function get(host, path) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
  return new Promise((resolve) => {
    const req = https.request({
      hostname: host, path, method: "GET",
      headers: { Authorization: "Basic " + Buffer.from(sid + ":" + tok).toString("base64"), Accept: "application/json" }
    }, (res) => {
      let d = ""; res.on("data", c => d += c);
      res.on("end", () => {
        let j = null; try { j = JSON.parse(d); } catch (e) {}
        resolve({ status: res.statusCode, json: j });
      });
    });
    req.on("error", (e) => resolve({ status: 0, json: null, err: e.message }));
    req.setTimeout(9000, () => { req.destroy(); resolve({ status: 0, json: null, err: "timeout" }); });
    req.end();
  });
}
function why(r) {
  if (!r) return "لا رد";
  if (r.status === 0) return "تعذّر الاتصال" + (r.err ? " (" + r.err + ")" : "");
  if (r.status === 401) return "المفاتيح غير صالحة (401)";
  if (r.status === 403) return "الحساب لا يملك صلاحية هذه الصفحة (403)";
  if (r.status === 404) return "غير موجود في هذا الحساب (404)";
  return "رد غير متوقع (" + r.status + ")" + (r.json && r.json.message ? ": " + String(r.json.message).slice(0, 120) : "");
}

function riyadhStamp(d) {
  const t = new Date((d ? new Date(d) : new Date()).getTime() + 3 * 3600 * 1000).toISOString();
  return t.slice(0, 10) + " – " + t.slice(11, 16);
}

function templateBody(types) {
  if (!types) return "";
  for (const k of Object.keys(types)) {
    const t = types[k];
    if (t && typeof t.body === "string") return t.body;
  }
  return "";
}

async function collect() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const A = "/2010-04-01/Accounts/" + encodeURIComponent(sid);
  const [acc, bal, senders, services, content, msgs] = await Promise.all([
    get("api.twilio.com", A + ".json"),
    get("api.twilio.com", A + "/Balance.json"),
    get("messaging.twilio.com", "/v2/Channels/Senders?Channel=whatsapp&PageSize=50"),
    get("messaging.twilio.com", "/v1/Services?PageSize=50"),
    get("content.twilio.com", "/v1/ContentAndApprovals?PageSize=100"),
    get("api.twilio.com", A + "/Messages.json?PageSize=100")
  ]);

  const out = {};

  // 1) الحساب
  if (acc.status === 200 && acc.json) {
    out.account = {
      name: acc.json.friendly_name,
      sid: mask(acc.json.sid),
      type: acc.json.type === "Trial" ? "Trial" : (acc.json.type === "Full" ? "Upgraded (مدفوع)" : acc.json.type),
      status: acc.json.status,
      balance: bal.status === 200 && bal.json ? (bal.json.balance + " " + (bal.json.currency || "")) : "غير متاح: " + why(bal)
    };
  } else out.account = { error: why(acc) };

  // 2) رقم الواتساب
  const from = plain(process.env.TWILIO_WHATSAPP_FROM);
  out.from = { number: from || "غير مضبوط", sandbox: from === SANDBOX };
  if (senders.status === 200 && senders.json) {
    const list = senders.json.senders || senders.json.data || [];
    out.senders = list.map(s => ({
      number: plain(s.sender_id),
      status: s.status,
      displayName: (s.profile && s.profile.name) || "—",
      waba: (s.configuration && (s.configuration.waba_id ? "WABA " + mask(s.configuration.waba_id) : "")) || "—"
    }));
  } else out.senders = { error: why(senders) };

  // 3) خدمات الرسائل
  if (services.status === 200 && services.json) {
    const list = services.json.services || [];
    out.services = await Promise.all(list.slice(0, 10).map(async (s) => {
      const n = await get("messaging.twilio.com", "/v1/Services/" + encodeURIComponent(s.sid) + "/PhoneNumbers?PageSize=20");
      const nums = n.status === 200 && n.json ? (n.json.phone_numbers || []).map(p => p.phone_number) : [];
      return { name: s.friendly_name, sid: mask(s.sid), numbers: nums };
    }));
  } else out.services = { error: why(services) };

  // 4) القوالب
  if (content.status === 200 && content.json) {
    const list = content.json.contents || [];
    out.templates = list.map(c => {
      const w = (c.approval_requests && (c.approval_requests.whatsapp || c.approval_requests)) || {};
      return {
        name: c.friendly_name,
        lang: c.language,
        category: w.category || "—",
        status: w.status || "لم يُرسل للموافقة",
        sid: mask(c.sid),
        body: templateBody(c.types).slice(0, 300)
      };
    });
  } else out.templates = { error: why(content) };

  // 5) آخر 5 رسائل واتساب — بلا محتوى، وآخر 4 أرقام فقط
  if (msgs.status === 200 && msgs.json) {
    const wa = (msgs.json.messages || []).filter(m => /^whatsapp:/i.test(m.from || "") || /^whatsapp:/i.test(m.to || ""));
    out.messages = wa.slice(0, 5).map(m => {
      const inbound = /^inbound/i.test(m.direction || "");
      return {
        date: riyadhStamp(m.date_sent || m.date_created),
        direction: inbound ? "واردة" : "صادرة",
        status: m.status,
        error: m.error_code ? String(m.error_code) : "",
        other: last4(inbound ? m.from : m.to)
      };
    });
  } else out.messages = { error: why(msgs) };

  // التوصية
  const sList = Array.isArray(out.senders) ? out.senders : [];
  const online = sList.some(s => /online/i.test(s.status || ""));
  const tList = Array.isArray(out.templates) ? out.templates : [];
  const approved = tList.some(t => /approved/i.test(t.status || ""));
  if (online && approved) out.verdict = "جاهز: فيه رقم Online وقالب Approved.";
  else if (online) out.verdict = "محتاج قالب: فيه رقم Online ومفيش قالب Approved.";
  else if (out.from.sandbox || !sList.length) out.verdict = "Sandbox فقط: مش صالح للتشغيل اليومي.";
  else out.verdict = "الرقم مش Online لسه (" + sList.map(s => s.status).join("، ") + ")، فمش جاهز.";

  return out;
}

function toText(o) {
  const L = [];
  const now = riyadhStamp();
  L.push("بيانات Twilio – " + now, "");

  L.push("1) الحساب");
  if (o.account.error) L.push("   غير متاح: " + o.account.error);
  else {
    L.push("   الاسم: " + o.account.name);
    L.push("   Account SID: " + o.account.sid);
    L.push("   النوع: " + o.account.type + " · الحالة: " + o.account.status);
    L.push("   الرصيد: " + o.account.balance);
  }
  L.push("");

  L.push("2) رقم الواتساب");
  L.push("   رقم الإرسال المستخدم في الموقع: " + o.from.number + (o.from.sandbox ? " (Sandbox)" : ""));
  if (o.senders.error) L.push("   قائمة WhatsApp senders غير متاحة: " + o.senders.error);
  else if (!o.senders.length) L.push("   مفيش أي WhatsApp sender متسجّل" + (o.from.sandbox ? " — Sandbox فقط. كلمة الانضمام (join …) تظهر في الكونسول بس." : "."));
  else o.senders.forEach(s => L.push("   " + s.number + " · " + s.status + " · العرض: " + s.displayName + " · Meta: " + s.waba));
  L.push("");

  L.push("3) خدمة الرسائل");
  if (o.services.error) L.push("   غير متاح: " + o.services.error);
  else if (!o.services.length) L.push("   مفيش خدمات.");
  else o.services.forEach(s => L.push("   " + s.name + " · " + s.sid + " · الأرقام: " + (s.numbers.join("، ") || "—")));
  L.push("");

  L.push("4) القوالب");
  if (o.templates.error) L.push("   غير متاح: " + o.templates.error);
  else if (!o.templates.length) L.push("   مفيش أي قالب. ومحدش عمل قالب.");
  else o.templates.forEach(t => {
    L.push("   " + t.name + " · " + t.lang + " · " + t.category + " · " + t.status + " · " + t.sid);
    if (t.body) L.push("      النص: " + t.body.replace(/\s+/g, " "));
  });
  if (Array.isArray(o.templates) && !o.templates.some(t => /approved/i.test(t.status))) L.push("   مفيش قالب Approved يصلح للتنبيهات.");
  L.push("");

  L.push("5) آخر رسايل واتساب");
  if (o.messages.error) L.push("   غير متاح: " + o.messages.error);
  else if (!o.messages.length) L.push("   مفيش رسايل واتساب في آخر 100 رسالة.");
  else o.messages.forEach(m => L.push("   " + m.date + " · " + m.direction + " · " + m.status + (m.error ? " · خطأ " + m.error : "") + " · " + m.other));
  L.push("");

  L.push("6) Power Automate");
  L.push("   غير متاح: محتاج دخولك على make.powerautomate.com ← Data ← Connections، وSettings ← View my licenses.");
  L.push("");
  L.push("التوصية: " + o.verdict);
  L.push("آخر تحديث: " + now);
  return L.join("\n");
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const given = (req.query && req.query.key) || req.headers["x-audit-key"];
  if (req.method !== "GET" || !keyOk(given)) { res.statusCode = 404; return res.end("Not found"); }
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
    res.statusCode = 500; res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end("مفاتيح Twilio مش مضبوطة في Vercel.");
  }
  try {
    const data = await collect();
    if (req.query && req.query.format === "json") {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(JSON.stringify(data, null, 2));
    }
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(toText(data));
  } catch (e) {
    res.statusCode = 500; res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("حصل خطأ أثناء الفحص: " + String(e.message || e).slice(0, 200));
  }
};
