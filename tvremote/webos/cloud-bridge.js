"use strict";
// ============================================================
// جسر السحابة — يجعل خادم البيت يسحب أوامر «التلفزيون كله» من الموقع
//
// الجوال (من أي مكان) يرسل الأمر إلى /api/tv-cmd بالرمز السري، وهذا الجسر
// يسأل السحابة عنه باتصالٍ صادر من البيت — فلا يُفتح أي منفذ في الراوتر —
// ثم ينفّذه على التلفزيون عبر SSAP: تشغيل/إطفاء، صوت النظام، أزرار،
// فتح التطبيقات، وصورة الشاشة حين تكون شاشة العرض مفتوحة في الجوال فقط.
//
// الرمز السري ومفتاح الإقران يُحفظان في secrets.json (صلاحية 600)، لا في المستودع.
// ============================================================

const http = require("http");
const https = require("https");
const { WebSocket } = require("ws");

// بطاقة التعريف الموقّعة نفسها التي يستخدمها ريموت LG الرسمي (انظر probe.js)
const SIGNED = {
  created: "20140509",
  appId: "com.lge.test",
  vendorId: "com.lge",
  localizedAppNames: { "": "LG Remote App", "ko-KR": "리모트 앱", "zxx-XX": "ЛГ Rэмotэ AПП" },
  localizedVendorNames: { "": "LG Electronics" },
  permissions: ["TEST_SECURE","CONTROL_INPUT_TEXT","CONTROL_MOUSE_AND_KEYBOARD",
    "READ_INSTALLED_APPS","READ_LGE_SDX","READ_NOTIFICATIONS","SEARCH","WRITE_SETTINGS",
    "WRITE_NOTIFICATION_ALERT","CONTROL_POWER","READ_CURRENT_CHANNEL","READ_RUNNING_APPS",
    "READ_UPDATE_INFO","UPDATE_FROM_REMOTE_APP","READ_LGE_TV_INPUT_EVENTS","READ_TV_CURRENT_TIME"],
  serial: "2f930e2d2cfe083771f68e4fe7bb07"
};
const PERMS = ["LAUNCH","LAUNCH_WEBAPP","APP_TO_APP","CLOSE","TEST_OPEN","TEST_PROTECTED",
  "CONTROL_AUDIO","CONTROL_DISPLAY","CONTROL_INPUT_JOYSTICK","CONTROL_INPUT_MEDIA_RECORDING",
  "CONTROL_INPUT_MEDIA_PLAYBACK","CONTROL_INPUT_TV","CONTROL_POWER","READ_APP_STATUS",
  "READ_CURRENT_CHANNEL","READ_INPUT_DEVICE_LIST","READ_NETWORK_STATE","READ_RUNNING_APPS",
  "READ_TV_CHANNEL_LIST","WRITE_NOTIFICATION_TOAST","READ_POWER_STATE","READ_COUNTRY_INFO",
  "READ_SETTINGS","CONTROL_TV_SCREEN","CONTROL_TV_STANBY","CONTROL_FAVORITE_GROUP",
  "CONTROL_USER_INFO","CHECK_BLUETOOTH_DEVICE","CONTROL_BLUETOOTH","CONTROL_TIMER_INFO",
  "STB_INTERNAL_CONNECTION","CONTROL_RECORDING","READ_RECORDING_STATE","WRITE_RECORDING_LIST",
  "READ_RECORDING_LIST","READ_RECORDING_SCHEDULE","WRITE_RECORDING_SCHEDULE",
  "READ_STORAGE_DEVICE_LIST","READ_TV_PROGRAM_INFO","CONTROL_BOX_CHANNEL",
  "READ_TV_ACR_AUTH_TOKEN","READ_TV_CONTENT_STATE","READ_TV_CURRENT_TIME",
  "ADD_LAUNCHER_CHANNEL","SET_CHANNEL_SKIP","CONTROL_CHANNEL_BLOCK","DELETE_SELECT_CHANNEL",
  "CONTROL_CHANNEL_GROUP","SCAN_TV_CHANNELS","CONTROL_TV_POWER","CONTROL_WOL"];
const SIGNATURE = "eyJhbGdvcml0aG0iOiJSU0EtU0hBMjU2Iiwia2V5SWQiOiJ0ZXN0LXNpZ25pbmctY2VydCIsInNpZ25hdHVyZVZlcnNpb24iOjF9.hrVRgjCwXVvE2OOSpDZ58hR+59aFNwYDyjQgKk3auukd7pcegmE2CzPCa0bJ0ZsRAcKkCTJrWo5iDzNhMBWRyaMOv5zWSrthlf7G128qvIlpMT0YNY+n/FaOHE73uLrS/g7swl3/qH/BGFG2Hu4RlL48eb3lLKqTt2xKHdCs6Cd4RMfJPYnzgvI4BNrFUKsjkcu+WD4OO2A27Pq1n50cMchmcaXadJhGrOqH5YmHdOCj5NSHzJYrsW0HPlpuAx/ECMeIZYDh6RMqaFM2DXzdKX9NmmyqzJ3o/0lkk/N97gfVRLW5hA29yeAwaCViZNCP8iC9aO0q9fQojoa7NQnAtw==";
// البطاقة الأولى: قائمتا الأذونات فيها مختلفتان، فيمنح هذا التلفزيون أذوناتٍ أضيق بلا بيان
// (صوت وتشغيل فقط، بلا أسهم ولا تطبيقات). تبقى لمن أُقرن بها حتى يُطلب إقرانٌ جديد.
const OLD_CARD = { manifestVersion: 1, appVersion: "1.1", signed: SIGNED, permissions: PERMS,
  signatures: [{ signatureVersion: 1, signature: SIGNATURE }] };
// البطاقة الكاملة: القائمتان متطابقتان — وهي التي فتحت قناة الأزرار على هذا التلفزيون (انظر tv-app.js وTERMUX.md)
const CARD = 2;
const FULL = ["TEST_SECURE","TEST_OPEN","TEST_PROTECTED","CONTROL_INPUT_TEXT",
    "CONTROL_MOUSE_AND_KEYBOARD","CONTROL_INPUT_JOYSTICK","CONTROL_INPUT_TV",
    "CONTROL_INPUT_MEDIA_PLAYBACK","CONTROL_INPUT_MEDIA_RECORDING","READ_INPUT_DEVICE_LIST",
    "READ_INSTALLED_APPS","READ_LGE_SDX","READ_NOTIFICATIONS","SEARCH","WRITE_SETTINGS",
    "WRITE_NOTIFICATION_ALERT","WRITE_NOTIFICATION_TOAST","CONTROL_POWER","CONTROL_TV_POWER",
    "CONTROL_TV_SCREEN","CONTROL_TV_STANBY","CONTROL_AUDIO","CONTROL_DISPLAY","CONTROL_WOL",
    "READ_CURRENT_CHANNEL","READ_RUNNING_APPS","READ_APP_STATUS","READ_UPDATE_INFO",
    "UPDATE_FROM_REMOTE_APP","READ_LGE_TV_INPUT_EVENTS","READ_TV_CURRENT_TIME",
    "READ_TV_CHANNEL_LIST","READ_NETWORK_STATE","READ_POWER_STATE","READ_SETTINGS",
    "LAUNCH","LAUNCH_WEBAPP","APP_TO_APP","CLOSE","READ_COUNTRY_INFO","CONTROL_USER_INFO",
    "CONTROL_BLUETOOTH","CHECK_BLUETOOTH_DEVICE","CONTROL_TIMER_INFO","STB_INTERNAL_CONNECTION"];
const FULL_CARD = { manifestVersion: 1, appVersion: "1.1", signed: Object.assign({}, SIGNED, { permissions: FULL }),
  permissions: FULL, signatures: [{ signatureVersion: 1, signature: SIGNATURE }] };
// webOS الأحدث يحظر شهادة البطاقة الموقّعة (403 blacklisted)، فيُعاد الطلب بلا توقيع
const PLAIN_CARD = { manifestVersion: 1, appVersion: "1.1", permissions: FULL };

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function cleanToken(v) {
  const s = String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length !== 20) return "";
  for (const ch of s) if (ALPHA.indexOf(ch) < 0) return "";
  return s;
}

// طلب JSON بسيط (بلا اعتماد على fetch: نسخ Node القديمة في Termux لا تعرفه)
function postJson(url, body, timeout) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), data = Buffer.from(JSON.stringify(body));
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.request({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": data.length } }, (res) => {
      const parts = []; res.on("data", (c) => parts.push(c));
      res.on("end", () => {
        let j = {}; try { j = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch {}
        j.__status = res.statusCode; resolve(j);
      });
    });
    req.setTimeout(timeout || 15000, () => req.destroy(new Error("timeout")));
    req.on("error", reject); req.write(data); req.end();
  });
}
function getBuffer(url, timeout) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), mod = u.protocol === "https:" ? https : http;
    const req = mod.get({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, rejectUnauthorized: false }, (res) => {
      if (res.statusCode >= 400) { res.resume(); return reject(new Error("HTTP " + res.statusCode)); }
      const parts = []; res.on("data", (c) => parts.push(c));
      res.on("end", () => resolve({ buf: Buffer.concat(parts), type: res.headers["content-type"] || "" }));
    });
    req.setTimeout(timeout || 8000, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/**
 * opts: { site, tvIp(), tvPort, tvUrl?, ensureTv(), powerOn(), store: {get(), set(v)}, log }
 * store.get() يعيد {token, clientKey} المحفوظين؛ store.set يحفظهما.
 */
function createBridge(opts) {
  const log = opts.log || (() => {});
  const SITE = (opts.site || "https://voicetask-swart.vercel.app").replace(/\/+$/, "");
  const API = SITE + "/api/tv-cmd";
  const FAST = 1500, SLOW = 9000;   // أقل من عمر الأمر (10 ثوانٍ) حتى لا ينتهي أول أمر قبل سحبه
  let saved = Object.assign({ token: "", clientKey: "", card: 0 }, opts.store.get() || {});
  let timer = null, running = false, stopped = true, polled = false;
  let ws = null, ready = false, connecting = null, pending = new Map(), seq = 0;
  let pointer = null, pointerOk = null, pointerWhy = "";
  let done = [], lastSt = "", lastStAt = 0, fail = null, waking = false, shot = null, shotBusy = false;
  const status = { linked: false, lastPoll: 0, lastError: "", tv: false, prompt: false };
  const seen = new Map();

  /* ---------- SSAP ---------- */
  function tvUrls() {
    if (opts.tvUrl) return [opts.tvUrl.replace(/\/+$/, "")];
    const ip = opts.tvIp();
    if (!ip) return [];
    return [`wss://${ip}:${opts.tvPort || 3001}`, `ws://${ip}:3000`];
  }
  function retarget(raw) {
    // عنوان قناة الأزرار يأتي من التلفزيون؛ نُبقي المنفذ والمسار ونفرض مضيف التلفزيون
    try {
      const u = new URL(raw);
      if (opts.tvUrl) { const b = new URL(opts.tvUrl); u.hostname = b.hostname; u.port = b.port; u.protocol = b.protocol; }
      else u.hostname = opts.tvIp();
      return u.toString();
    } catch { return null; }
  }
  function connect() {
    if (ready) return Promise.resolve();
    if (connecting) return connecting;
    connecting = (async () => {
      if (!opts.tvUrl && !opts.tvIp() && opts.ensureTv) await opts.ensureTv().catch(() => null);
      const urls = tvUrls();
      if (!urls.length) throw new Error("ما وجدت التلفزيون في الشبكة");
      let last;
      for (const u of urls) {
        try { await open(u); return; } catch (e) { last = e; }
      }
      throw last || new Error("تعذّر الوصول للتلفزيون");
    })().finally(() => { connecting = null; });
    return connecting;
  }
  // عنوان بطاقة التلفزيون: نحتاجه لإيقاظه وهو مطفأ، ولا يُعرف إلا وهو شغّال
  async function learnMacs() {
    if (!opts.onMacs) return;
    try {
      const n = await ask("ssap://com.webos.service.connectionmanager/getinfo", null, 5000);
      const pick = (o) => (o && typeof o.macAddress === "string") ? o.macAddress : "";
      opts.onMacs([pick(n.wifiInfo), pick(n.wifi), pick(n.wiredInfo), pick(n.wired)]);
    } catch (e) { log("cloud bridge: TV did not give its MAC: " + e.message); }
  }
  // fresh: إقرانٌ جديد بالبطاقة الكاملة يظهر طلبُه على الشاشة، والمفتاح القديم يبقى حتى يُوافَق
  function open(url, fresh, plain) {
    const key = fresh ? "" : saved.clientKey;
    const card = plain ? PLAIN_CARD : (key && saved.card !== CARD) ? OLD_CARD : FULL_CARD;
    return new Promise((resolve, reject) => {
      const s = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 6000 });
      // الإقران أول مرة ينتظر موافقة على شاشة التلفزيون
      const t = setTimeout(() => { status.prompt = false; try { s.close(); } catch {} reject(new Error("لم تتم الموافقة على التلفزيون")); }, 60000);
      s.on("open", () => {
        const payload = { forcePairing: false, pairingType: "PROMPT", manifest: card };
        if (key) payload["client-key"] = key;
        s.send(JSON.stringify({ type: "register", id: "reg0", payload }));
      });
      s.on("message", (raw) => {
        let m; try { m = JSON.parse(raw.toString()); } catch { return; }
        if (m.id === "reg0") {
          if (m.type === "response" && m.payload && m.payload.pairingType === "PROMPT") {
            status.prompt = true; log("cloud bridge: accept the pairing prompt on the TV"); return;
          }
          if (m.type === "registered") {
            clearTimeout(t); status.prompt = false;
            const got = m.payload && m.payload["client-key"];
            if (got && (got !== saved.clientKey || !key)) { saved.clientKey = got; if (!key) saved.card = CARD; opts.store.set(saved); }
            ws = s; ready = true; pointer = null; pointerOk = null;
            log("cloud bridge: TV connected at " + url);
            learnMacs();
            return resolve();
          }
          if (m.type === "error") { clearTimeout(t); try { s.close(); } catch {}
            if (!plain && card !== OLD_CARD && /blacklist/i.test(m.error || "")) return open(url, fresh, true).then(resolve, reject);
            return reject(new Error(m.error || "رفض الإقران")); }
          return;
        }
        const p = pending.get(m.id);
        if (p) { pending.delete(m.id); clearTimeout(p.t); m.type === "error" ? p.reject(new Error(m.error || "خطأ")) : p.resolve(m.payload || {}); }
      });
      s.on("error", (e) => { clearTimeout(t); if (!ready) reject(e); });
      s.on("close", () => {
        clearTimeout(t);
        if (ws === s) { ws = null; ready = false; closePointer(); for (const p of pending.values()) { clearTimeout(p.t); p.reject(new Error("انقطع الاتصال بالتلفزيون")); } pending.clear(); }
        reject(new Error("أُغلق الاتصال"));
      });
    });
  }
  // إقرانٌ جديد بأذوناتٍ كاملة — بطلبٍ صريح فقط، لأن السؤال يظهر فوق ما يُعرض على الشاشة
  function repair() {
    if (status.pairing) return;
    status.pairing = true; pairWhy = "";
    const before = connecting || Promise.resolve();
    const job = before.catch(() => {}).then(async () => {
      const urls = tvUrls(), prev = ws;
      ws = null; ready = false; closePointer();
      if (prev) { try { prev.close(); } catch {} }
      let last = new Error("ما وجدت التلفزيون في الشبكة");
      for (const u of urls) {
        try { await open(u, true); apps = null; appsWhy = ""; log("cloud bridge: paired with the full card"); return; }
        catch (e) { last = e; if (!/ECONN|EHOST|ETIMEDOUT|handshake|hang up|TLS|SSL/i.test(e.message)) break; }   // رُفض أو انتهت المهلة: لا نسأل مرتين
      }
      throw last;
    }).catch((e) => { pairWhy = e.message; throw e; })
      .finally(() => { status.pairing = false; status.prompt = false; if (connecting === job) connecting = null; });
    connecting = job; job.catch(() => {});
  }
  function ask(uri, payload, timeout) {
    if (status.pairing) return Promise.reject(new Error("بانتظار الموافقة على شاشة التلفزيون"));
    return connect().then(() => new Promise((resolve, reject) => {
      const id = "b" + (++seq);
      const t = setTimeout(() => { if (pending.delete(id)) reject(new Error("التلفزيون لم يرد")); }, timeout || 6000);
      pending.set(id, { resolve, reject, t });
      const msg = { type: "request", id, uri };
      if (payload) msg.payload = payload;
      ws.send(JSON.stringify(msg));
    })).then((r) => {
      if (r && r.returnValue === false) throw new Error(r.errorText || "رفض التلفزيون الأمر");
      return r;
    });
  }
  function closePointer() { if (pointer) { try { pointer.close(); } catch {} } pointer = null; }
  async function getPointer() {
    if (pointer && pointer.readyState === 1) return pointer;
    if (pointerOk === false && Date.now() - (getPointer.at || 0) < 60000) throw new Error(pointerWhy);
    getPointer.at = Date.now();
    try {
      const r = await ask("ssap://com.webos.service.networkinput/getPointerInputSocket");
      const url = retarget(r.socketPath);
      if (!url) throw new Error("قناة الأزرار بلا عنوان");
      pointer = await new Promise((resolve, reject) => {
        const p = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 5000 });
        p.on("open", () => resolve(p));
        p.on("error", reject);
        p.on("close", () => { if (pointer === p) pointer = null; });
      });
      pointerOk = true; pointerWhy = "";
      return pointer;
    } catch (e) {
      pointerOk = false;
      pointerWhy = /401|permission/i.test(e.message) ? "التلفزيون يمنع أزرار التنقل من هذا الجهاز" : "قناة الأزرار: " + e.message;
      throw new Error(pointerWhy);
    }
  }
  // أزرار لها أوامر SSAP مباشرة تعمل ولو مُنعت قناة الأزرار
  const SSAP_BTN = {
    VOLUMEUP: "ssap://audio/volumeUp", VOLUMEDOWN: "ssap://audio/volumeDown",
    CHANNELUP: "ssap://tv/channelUp", CHANNELDOWN: "ssap://tv/channelDown",
    PLAY: "ssap://media.controls/play", PAUSE: "ssap://media.controls/pause", STOP: "ssap://media.controls/stop",
    REWIND: "ssap://media.controls/rewind", FASTFORWARD: "ssap://media.controls/fastForward"
  };
  const MEDIA = { play: "play", pause: "pause", stop: "stop", rewind: "rewind", forward: "fastForward" };
  async function button(name) {
    try {
      const p = await getPointer();
      p.send("type:button\nname:" + name + "\n\n");
    } catch (e) {
      if (SSAP_BTN[name]) return ask(SSAP_BTN[name]);
      if (name === "MUTE") return toggleMute();
      if (name === "HOME") return ask("ssap://system.launcher/launch", { id: "com.webos.app.home" });
      throw e;
    }
  }
  async function toggleMute() {
    let m = false;
    try { const v = await ask("ssap://audio/getVolume"); m = !!(v.muted || v.mute || (v.volumeStatus && v.volumeStatus.muteStatus)); } catch {}
    return ask("ssap://audio/setMute", { mute: !m });
  }
  let apps = null, appsAt = 0, appsWhy = "", pairWhy = "", inst = null;
  async function launchPoints() {
    if (apps && Date.now() - appsAt < 600000) return apps;
    const r = await ask("ssap://com.webos.applicationManager/listLaunchPoints");
    apps = r.launchPoints || []; appsAt = Date.now();
    return apps;
  }
  const KINDS = { youtube: /youtube/i, netflix: /netflix/i, livetv: /livetv|live\s*tv/i, browser: /browser/i,
    input: /inputcommon|externalinput|hdmi/i, settings: /settings/i };
  async function appId(kind) {
    let list; try { list = await launchPoints(); } catch { list = null; }
    const re = KINDS[kind];
    if (!re && (!list || !list.length)) return kind;      // القائمة ممنوعة: نجرّب المعرّف كما أُرسل
    if (!list) list = [];
    if (list.some((a) => a.id === kind)) return kind;
    const hit = re && list.find((a) => re.test(a.id) || re.test(a.title || ""));
    if (!hit) throw new Error("التطبيق غير موجود على التلفزيون");
    return hit.id;
  }
  async function launch(id, params) {
    const payload = params ? { id, params } : { id };
    try { return await ask("ssap://system.launcher/launch", payload); }
    catch (e) { return ask("ssap://com.webos.applicationManager/launch", payload); }
  }
  async function screenshot() {
    if (shotBusy) return;
    shotBusy = true;
    try {
      const r = await ask("ssap://tv/executeOneShot", {}, 8000);
      if (!r.imageUri) throw new Error("لا صورة");
      const src = retarget(r.imageUri.replace(/^ws/, "http")) || r.imageUri;
      const { buf, type } = await getBuffer(src.replace(/^ws/, "http"));
      if (buf.length > 280000) throw new Error("الصورة كبيرة");
      shot = "data:" + (/png/i.test(type) ? "image/png" : "image/jpeg") + ";base64," + buf.toString("base64");
    } catch (e) {
      fail = fail || ["shot", "صورة الشاشة غير متاحة: " + e.message];
    } finally { shotBusy = false; }
  }

  /* ---------- تنفيذ أوامر السحابة ---------- */
  async function run(cmd) {
    const a = cmd.a || {};
    switch (cmd.c) {
      case "btn": return button(a.k);
      case "vol": return ask(a.d < 0 ? "ssap://audio/volumeDown" : "ssap://audio/volumeUp");
      case "mute": return toggleMute();
      case "app": {
        // فتح رابط في المتصفح (target) أو محتوى داخل تطبيق (contentId)
        const id = await appId(a.id);
        return launch(id, a.u ? { target: a.u } : a.p ? { contentId: a.p } : null);
      }
      case "close": return ask("ssap://system.launcher/close", { id: a.id });
      case "pair": return repair();
      case "install": {
        // تثبيت تطبيق «تلفزيون» — النتيجة تظهر في الحالة (inst)
        if (!opts.install) throw new Error("التثبيت غير متاح على هذا الجهاز");
        if (inst && inst.s === "run") return;
        inst = { s: "run" };
        opts.install().then((r) => { inst = { s: r.ok ? "ok" : "fail", out: r.out }; apps = null; log("cloud bridge: install " + inst.s + " " + r.out); })
          .catch((e) => { inst = { s: "fail", out: e.message }; });
        return;
      }
      case "restart":
        if (!opts.restart) throw new Error("التحديث عن بُعد غير متاح على هذا الجهاز");
        return void opts.restart();
      case "webtv": {
        const list = await launchPoints().catch(() => []);
        if (list.some((x) => x.id === "com.voicetask.tv")) return launch("com.voicetask.tv");
        return launch(await appId("browser").catch(() => "com.webos.app.browser"), { target: SITE + "/watch/?tv=1" });
      }
      case "power":
        if (a.on) {
          if (ready) return;
          const r = await opts.powerOn();
          if (!r || !r.ok) throw new Error((r && r.why) || "لم يستيقظ التلفزيون");
          return;
        }
        return ask("ssap://system/turnOff");
      case "screen":
        return ask(a.on ? "ssap://com.webos.service.tvpower/power/turnOnScreen" : "ssap://com.webos.service.tvpower/power/turnOffScreen");
      case "media": return ask("ssap://media.controls/" + (MEDIA[a.k] || "play"));
      case "ch": return ask(a.d < 0 ? "ssap://tv/channelDown" : "ssap://tv/channelUp");
      case "text": return ask("ssap://com.webos.service.ime/insertText", { text: String(a.s || ""), replace: false });
      case "del": return ask("ssap://com.webos.service.ime/deleteCharacters", { count: a.n || 1 });
      case "enter": return ask("ssap://com.webos.service.ime/sendEnterKey");
      case "move": { const p = await getPointer(); p.send("type:move\ndx:" + (a.dx | 0) + "\ndy:" + (a.dy | 0) + "\ndown:0\n\n"); return; }
      case "click": { const p = await getPointer(); p.send("type:click\n\n"); return; }
      case "ping": return;
    }
    throw new Error("أمر غير معروف");
  }

  async function buildState() {
    const st = { v: 2, on: ready, ptr: pointerOk, full: saved.card === CARD, prompt: status.prompt || undefined, pairing: status.pairing || undefined, pairWhy: pairWhy || undefined, inst: inst || undefined, wake: opts.canWake ? opts.canWake() : undefined, waking: waking || undefined };
    if (ready) {
      try { const f = await ask("ssap://com.webos.applicationManager/getForegroundAppInfo", null, 3000); st.app = f.appId || ""; } catch {}
      try { const v = await ask("ssap://audio/getVolume", null, 3000); st.vol = v.volume != null ? v.volume : (v.volumeStatus && v.volumeStatus.volume); st.mu = !!(v.muted || v.mute); } catch {}
      // تطبيقات التلفزيون لشبكة التطبيقات في ريموت الجوال (الاسم والمعرّف فقط)
      try {
        const list = await launchPoints();
        st.apps = list.filter((x) => x && x.id && x.title).slice(0, 80).map((x) => [String(x.id).slice(0, 80), String(x.title).slice(0, 30)]);
        appsWhy = "";
      } catch (e) { appsWhy = e.message; }
      if (appsWhy) st.appsWhy = appsWhy.slice(0, 80);
    }
    if (fail) st.fail = fail;
    return st;
  }

  async function poll() {
    clearTimeout(timer); timer = null;
    if (stopped || !saved.token) return;
    if (running) return;
    running = true;
    let next = SLOW;
    try {
      // نحاول الاتصال بالتلفزيون بهدوء؛ إن كان مطفأً تبقى أوامر التشغيل ممكنة عبر الإيقاظ
      if (!ready && !connecting) connect().catch((e) => { status.lastError = e.message; });
      const sentFail = fail;
      const st = await buildState();
      const sts = JSON.stringify(st);
      const body = { op: "bridge", k: saved.token, done: done.splice(0) };
      if (sts !== lastSt || Date.now() - lastStAt > 60000) { body.st = st; lastSt = sts; lastStAt = Date.now(); }
      if (shot) { body.shot = shot; shot = null; }
      const j = await postJson(API, body);
      status.lastPoll = Date.now(); status.tv = ready;
      if (j.__status === 401) {
        status.lastError = "الرمز أُلغي — اربط خادم البيت من جديد";
        log("cloud bridge: token rejected, unlinking");
        saved.token = ""; opts.store.set(saved); status.linked = false;
        return;
      }
      if (!j.now) throw new Error("السحابة ردّت " + j.__status);
      status.lastError = "";
      if (fail === sentFail) fail = null;
      for (const cmd of j.cmds || []) {
        if (seen.has(cmd.id) || j.now - cmd.t > 10000) continue;   // الأقدم من 10 ثوانٍ يُتجاهل
        seen.set(cmd.id, Date.now());
        if ((cmd.c === "pair" || cmd.c === "restart" || cmd.c === "install") && !polled) { done.push(cmd.id); continue; }   // بقيّةٌ من قبل إعادة التشغيل: لا يُعاد تنفيذها
        // الإيقاظ قد يطول دقائق: يجري وحده، وإلا سكت الجسر ولم تُعرف حالُ التلفزيون
        if (cmd.c === "power" && cmd.a && cmd.a.on) {
          if (!waking) {
            waking = true;
            run(cmd).then(() => log("cloud bridge: power ok"),
              (e) => { fail = [cmd.id, e.message]; log("cloud bridge: power failed: " + e.message); })
              .then(() => { waking = false; });
          }
          done.push(cmd.id); continue;
        }
        try { await run(cmd); log("cloud bridge: " + cmd.c + " ok"); }
        catch (e) { fail = [cmd.id, e.message]; log("cloud bridge: " + cmd.c + " failed: " + e.message); }
        done.push(cmd.id);
      }
      polled = true;
      for (const [id, t] of seen) if (Date.now() - t > 60000) seen.delete(id);
      if (j.wantShot && ready) await screenshot();
      next = done.length ? 200 : (j.fast || j.wantShot) ? FAST : SLOW;
    } catch (e) {
      status.lastError = e.message;
      next = 20000;
    } finally {
      running = false;
      if (!stopped && saved.token) timer = setTimeout(poll, next);
    }
  }

  return {
    async link(token) {
      const k = cleanToken(token);
      if (!k) throw new Error("الرمز غير صحيح");
      const j = await postJson(API, { op: "bridge", k, st: { v: 1, on: ready } });
      if (j.__status === 401) throw new Error("الرمز غير صحيح أو أُلغي");
      if (!j.now) throw new Error("تعذّر الوصول للسحابة");
      saved.token = k; opts.store.set(saved);
      status.linked = true; stopped = false; poll();
      return "رُبط خادم البيت بالسحابة" + (saved.clientKey ? "" : " — وافق على الإقران إن ظهر على التلفزيون");
    },
    unlink() {
      saved.token = ""; opts.store.set(saved); status.linked = false;
      clearTimeout(timer); timer = null;
    },
    start() { stopped = false; status.linked = !!saved.token; if (saved.token) poll(); },
    stop() { stopped = true; clearTimeout(timer); timer = null; if (ws) { try { ws.close(); } catch {} } },
    status() { return Object.assign({}, status, { linked: !!saved.token, paired: !!saved.clientKey, buttons: pointerOk, site: SITE }); },
    __poll: poll
  };
}

module.exports = { createBridge, cleanToken };
