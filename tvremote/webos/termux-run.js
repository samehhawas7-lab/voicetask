"use strict";
// ============================================================
// حارس الخادم على تابلت أندرويد (Termux)
//
// التحديث الذاتي يُنهي الخادم وينتظر من يعيده — وعلى ويندوز يعيده run.cmd،
// أما في Termux فلا أحد. فهذا الحارس يجلب آخر نسخة ثم يشغّل الخادم، ويعيده
// كلما خرج. وأمر «restart» من السحابة يكفي لتحديث التابلت بلا كتابةٍ عليه.
// ============================================================
const { spawnSync } = require("child_process");
const path = require("path");

const isTermux = () => /com\.termux/.test(process.env.PREFIX || "") && !process.env.KMC_CHILD;

function supervise(opts) {
  const o = opts || {}, run = o.run || spawnSync;
  const wait = o.wait || ((ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms));
  const root = path.join(__dirname, "..", "..");
  let quick = 0;
  for (;;) {
    // بلا شبكة يفشل الجلب، فيعمل الخادم بالنسخة الموجودة
    run("git", ["-C", root, "pull", "--ff-only", "-q"], { stdio: "inherit", timeout: 60000 });
    const at = Date.now();
    const r = run(process.execPath, [path.join(__dirname, "server.js")],
      { stdio: "inherit", env: Object.assign({}, process.env, { KMC_CHILD: "1" }) });
    if (r.signal === "SIGINT" || r.signal === "SIGTERM" || r.status === 130) return 0;   // أوقفه صاحبه
    // ثلاث وقفات سريعة متتالية: عطلٌ لا تُصلحه الإعادة (منفذٌ مشغول مثلاً)
    quick = r.status !== 0 && Date.now() - at < 15000 ? quick + 1 : 0;
    if (quick >= 3) return 1;
    wait(3000);
  }
}
module.exports = { isTermux, supervise };
