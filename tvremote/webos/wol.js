"use strict";
// ============================================================
// إيقاظ التلفزيون وهو مطفأ — Wake-on-LAN
//
// حين يُطفأ التلفزيون تبقى بطاقة شبكته مستيقظة تنصت لحزمة واحدة
// بعينها: ستّ بايتات 0xFF يتلوها عنوانُ بطاقته ستَّ عشرةَ مرة.
// فمن أرسلها أيقظه.
//
// وهذا ما عجز عنه المتصفح: لا سبيل له إلى UDP ولا إلى البثّ العام.
// أما الخادم فيرسلها في جزء من الثانية — وهذا وحده يجعل الإطفاء
// الكامل ذا رجعة، بلا حاجة إلى الريموت الأصلي.
//
// شرطه في التلفزيون: الإعدادات ← عام ← الأجهزة ← إعدادات إضافية
//                    ← «تشغيل التلفزيون عبر Wi-Fi» أو Mobile TV On
// ============================================================

const dgram = require("dgram");
const net = require("net");
const os = require("os");
const { exec } = require("child_process");

const PORTS = [9, 7];               // منفذا الإيقاظ المتعارف عليهما

/** الحزمة السحرية: FF×6 ثم عنوان البطاقة ستّ عشرة مرة */
function magicPacket(mac) {
  const hex = String(mac).replace(/[^0-9a-fA-F]/g, "");
  if (hex.length !== 12) throw new Error("عنوان بطاقة غير صالح: " + mac);
  const addr = Buffer.from(hex, "hex");
  const pkt = Buffer.alloc(6 + 16 * 6, 0xff);
  for (let i = 0; i < 16; i++) addr.copy(pkt, 6 + i * 6);
  return pkt;
}

/**
 * أهو عنوانٌ في نطاق Tailscale؟ ‏100.64.0.0/10 — أي 100.64 إلى 100.127
 *
 * ولمَ نسأل؟ لأن Tailscale نفقٌ إلى الخارج لا شبكةٌ فيها أجهزة. ولا
 * يُوقَظ جهازٌ عبر نفق: الحزمة السحرية تُلتقط من بطاقةٍ نائمة على سلكٍ
 * أو هواء، والنفق يبدأ بعد أن يستيقظ الجهاز. فكلّ حزمةٍ ترسل إليه
 * ضائعة، وتُبطئ الدفعات الحقيقية.
 */
function isTailnet(ip) {
  const a = String(ip || "").split(".").map(Number);
  return a.length === 4 && a[0] === 100 && a[1] >= 64 && a[1] <= 127;
}

/** عناوين البثّ لكل شبكة موصولة، مع البثّ العام احتياطاً */
function broadcasts() {
  const out = ["255.255.255.255"];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      const fam = typeof i.family === "string" ? i.family : `IPv${i.family}`;
      if (fam !== "IPv4" || i.internal) continue;
      if (isTailnet(i.address)) continue;
      // بعض الأنظمة لا تعطي i.broadcast، فنحسبه من العنوان والقناع
      let b = i.broadcast;
      if (!b && i.netmask) {
        const a = i.address.split(".").map(Number);
        const m = i.netmask.split(".").map(Number);
        b = a.map((x, n) => (x & m[n]) | (~m[n] & 255)).join(".");
      }
      // قناعٌ /32 يجعل «البثّ» هو العنوان نفسه — وتلك واجهةُ نفقٍ لا
      // مجالَ بثٍّ فيها، فلا تُرسل إليها حزمة
      if (b && b !== i.address && !out.includes(b)) out.push(b);
    }
  }
  return out;
}

/** الواجهة التي تقع في شبكة هذا العنوان — يلزم اسمها لإضافة جار ثابت */
function ifaceFor(ip) {
  const want = ip.split(".").slice(0, 3).join(".");
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) {
      const fam = typeof i.family === "string" ? i.family : `IPv${i.family}`;
      if (fam !== "IPv4" || i.internal) continue;
      if (i.address.split(".").slice(0, 3).join(".") === want) return name;
    }
  }
  return null;
}

/**
 * يزرع جاراً ثابتاً في جدول ARP.
 *
 * لماذا؟ الجهاز المطفأ يسقط من الجدول، فلا يعرف النظام إلى أي بطاقة
 * يرسل حزمةً موجّهة إليه. والبثّ العام بديلٌ لكنه لا يعبر دائماً بين
 * تردّدي الراوتر — والتلفزيون على ٥ جيجاهرتز والخادم على ٢٫٤.
 * فبزرع الجار نستطيع أن نرسل إليه موجَّهاً كأنه حاضر.
 */
function pinNeighbour(ip, mac) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve(false);
    const iface = ifaceFor(ip);
    const dashed = mac.replace(/:/g, "-");
    const tries = [];
    if (iface) tries.push(`netsh interface ipv4 add neighbors "${iface}" ${ip} ${dashed} store=active`);
    tries.push(`arp -s ${ip} ${dashed}`);
    let n = 0;
    const next = () => {
      if (n >= tries.length) return resolve(false);
      exec(tries[n++], { timeout: 4000 }, (err) => (err ? next() : resolve(true)));
    };
    next();
  });
}

/**
 * يوقظ جهازاً بعنوان بطاقته.
 *
 * ثلاث طرق مجتمعة، لأن كلًّا منها تفشل في حال:
 *   • البثّ العام 255.255.255.255 — يحجبه بعض الراوترات
 *   • بثّ الشبكة 192.168.x.255  — لا يعبر دائماً بين التردّدين
 *   • موجَّهاً إلى عنوان الجهاز  — يحتاج جاراً ثابتاً، وهو أوثقها
 *
 * وتُكرَّر دفعاتٍ على مدى ثوانٍ: بطاقةُ الجهاز النائم تستيقظ متقطّعةً
 * لتوفير الطاقة، فقد تفوتها دفعةٌ واحدة وتلتقط التالية.
 *
 * @param {string} mac
 * @param {{ip?:string, bursts?:number}} opts
 */
function wake(mac, opts = {}) {
  const { bursts = 12 } = opts;
  const ip = isTailnet(opts.ip) ? "" : (opts.ip || "");
  // التلفزيون له بطاقتان — سلكية ولاسلكية — ولكلٍّ عنوانها. والحزمة
  // لا توقظ إلا البطاقة التي تحمل عنوانها. فإن أرسلنا إلى السلكية
  // والتلفزيون على الواي‑فاي لم يقع شيء، والصمتُ لا يدلّ على السبب.
  // فتُرسل إلى ما نعرفه منهما جميعاً — والحزمة أرخص من الحيرة.
  const macs = (Array.isArray(mac) ? mac : [mac])
    .map((m) => String(m || "").toLowerCase())
    .filter((m, i, a) => m && a.indexOf(m) === i);
  let pkts;
  try { pkts = macs.map(magicPacket); } catch (e) { return Promise.reject(e); }
  if (!pkts.length) return Promise.reject(new Error("بلا عنوان بطاقة"));

  return (ip ? pinNeighbour(ip, macs[0]) : Promise.resolve(false)).then((pinned) =>
    new Promise((resolve, reject) => {
      const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
      let nets = ["255.255.255.255"];
      try { nets = broadcasts(); } catch {}
      // أندرويد قد يُخفي بطاقات الشبكة عن البرامج، فنستنتج بثّ الشبكة من عنوان التلفزيون
      const near = ip.replace(/\.\d+$/, ".255");
      if (ip && near !== ip && !nets.includes(near)) nets.push(near);
      const targets = nets.concat(ip ? [ip] : []);
      let sent = 0, done = false;

      const finish = () => {
        if (done) return;
        done = true;
        try { sock.close(); } catch {}
        sent ? resolve({ sent, targets, pinned, macs }) : reject(new Error("ما نجح إرسال أي حزمة"));
      };

      sock.once("error", (e) => { if (!done) { done = true; try { sock.close(); } catch {} reject(e); } });

      sock.bind(() => {
        sock.setBroadcast(true);
        let round = 0;
        const fire = () => {
          for (const pkt of pkts) {
            for (const host of targets) {
              for (const port of PORTS) {
                sock.send(pkt, 0, pkt.length, port, host, (err) => { if (!err) sent++; });
              }
            }
          }
          // نمدّ الدفعات إلى نحو نصف دقيقة: بطاقةُ بعض التلفزيونات
          // تستيقظ كل بضع ثوانٍ لتصغي ثم تنام، فقد تفوتها خمس دفعات
          // متقاربة كلها. والحزمة رخيصة، والانتظار أرخص من الفشل.
          if (++round >= bursts) return setTimeout(finish, 600);
          setTimeout(fire, round <= 3 ? 700 : 3000);
        };
        fire();
      });
    })
  );
}

/**
 * يقرأ عنوان بطاقة جهاز من جدول ARP.
 * لا يظهر فيه إلا من خاطبناه حديثاً، فيُستحسن استدعاؤه والتلفزيون شغّال
 * — ولذلك نحفظه في الإعدادات فور معرفته.
 */
function macOf(ip) {
  return new Promise((resolve) => {
    const cmd = process.platform === "win32"
      ? `arp -a ${ip}`
      : `ip neigh show ${ip} 2>/dev/null || arp -n ${ip} 2>/dev/null`;
    exec(cmd, { timeout: 4000 }, (err, out) => {
      const m = String(out || "").match(/([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}/);
      if (!m) return resolve(null);
      const mac = m[0].replace(/-/g, ":").toLowerCase();
      resolve(/^(00:){5}00$/.test(mac) ? null : mac);
    });
  });
}

/** يحذف مدخل الجوار — به نتخلّص من ذاكرةٍ قديمة ومن مدخلٍ ثبّتناه نحن */
function forgetNeighbour(ip) {
  return new Promise((resolve) => {
    const iface = process.platform === "win32" ? ifaceFor(ip) : null;
    const tries = process.platform === "win32"
      ? [iface ? `netsh interface ipv4 delete neighbors "${iface}" ${ip}` : null, `arp -d ${ip}`]
          .filter(Boolean)
      : [`ip neigh del ${ip} dev $(ip route get ${ip} 2>/dev/null | awk '{print $3; exit}') 2>/dev/null`,
         `arp -d ${ip} 2>/dev/null`];
    let n = 0;
    const next = () => {
      if (n >= tries.length) return resolve(false);
      exec(tries[n++], { timeout: 4000 }, (err) => (err ? next() : resolve(true)));
    };
    next();
  });
}

/** يستثير الجوار: محاولة وصلٍ تفشل، لكنها تُرغم البطاقة على الجواب */
function provoke(ip, ms = 1200) {
  return new Promise((resolve) => {
    const s = new net.Socket();
    let done = false;
    const end = () => { if (!done) { done = true; s.destroy(); resolve(); } };
    s.setTimeout(ms);
    s.once("connect", end);
    s.once("timeout", end);
    s.once("error", end);
    try { s.connect(9, ip); } catch { end(); }
  });
}

/**
 * هل بطاقة الجهاز مستيقظة وهو مطفأ؟ وهذا وحده يحسم إمكان الإيقاظ.
 *
 * وفيه فخّان لولاهما لكذب الجواب:
 *
 * ١) جدول الجوار يحتفظ بالأثر دقائقَ بعد نوم الجهاز، فيقول «حيّ» وهو
 *    ميت. فيُحذف المدخل أولاً ثم يُستثار ثم يُقرأ.
 *
 * ٢) و`pinNeighbour` يثبّت مدخلاً **ساكناً** في أثناء الإيقاظ — وهو
 *    من صنعنا لا من الجهاز. فلو قبلناه لرأينا صنع أيدينا وحسبناه
 *    جوابه. فيُشترط `dynamic`، ويُردّ `static` و`permanent`.
 */
async function probeStandby(ip) {
  if (!ip) return { alive: false, mac: null, why: "بلا عنوان" };
  await forgetNeighbour(ip);
  await provoke(ip);
  await new Promise((r) => setTimeout(r, 400));   // الجدول يُحدَّث بعد الردّ

  const cmd = process.platform === "win32"
    ? `arp -a ${ip}`
    : `ip neigh show ${ip} 2>/dev/null || arp -n ${ip} 2>/dev/null`;

  return new Promise((resolve) => {
    exec(cmd, { timeout: 4000 }, (err, out) => {
      const text = String(out || "");
      const line = text.split(/\r?\n/).find((l) => l.includes(ip)) || "";
      const m = line.match(/([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}/);
      if (!m) return resolve({ alive: false, mac: null, why: "لا جواب من بطاقته" });

      const mac = m[0].replace(/-/g, ":").toLowerCase();
      if (/^(00:){5}00$/.test(mac) || /ff:ff:ff:ff:ff:ff/.test(mac)) {
        return resolve({ alive: false, mac: null, why: "لا جواب من بطاقته" });
      }
      // ويندوز: static — ولينكس: PERMANENT. وكلاهما من صنعنا لا منه.
      // والعربية تُفحص بلا \b: حدُّ الكلمة في JavaScript محارفُ ASCII
      // وحدها، فـ \bثابت\b لا يطابق أبداً — وويندوزه معرّب
      if (/\b(static|PERMANENT)\b/i.test(line) || /ثابت|ساكن/.test(line)) {
        return resolve({ alive: false, mac, static: true,
                         why: "المدخل الموجود ثبّتناه نحن، وليس جواباً منه" });
      }
      resolve({ alive: true, mac, why: "بطاقته أجابت وهو مطفأ" });
    });
  });
}

module.exports = { wake, macOf, magicPacket, broadcasts, probeStandby, forgetNeighbour, isTailnet };
