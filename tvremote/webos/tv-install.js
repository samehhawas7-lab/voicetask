"use strict";
// ============================================================
// تثبيت تطبيق «تلفزيون» على تلفزيون webOS من التابلت، بأمرٍ من السحابة
//
// على التابلت أداة @webosose/ares-cli (لأجهزة webOS المفتوحة لا لتلفزيونات LG)، وهي تمسح
// ‎/media/developer/temp قبل النسخ فيرفض التلفزيون: «Permission denied». أداة التلفزيون الرسمية
// لا تمسحه بل تستعمله إن وُجد. فنشغّل الأداة الموجودة نفسها بذلك السلوك، ولا نغيّر ملفاتها.
//
// الحزمة ثابتة من المستودع: لا يُمرَّر اسم ملف ولا جهاز من خارج البيت.
// ============================================================
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const IPK = path.join(__dirname, "..", "..", "tv-webos", "dist", "com.voicetask.tv_1.0.0_all.ipk");
const DEVICE = "tv";                       // الاسم المعرَّف في ares-setup-device
const WIPES = "'/bin/rm -rf ' + config.tempDirForIpk + ' && /bin/mkdir -p '";
const KEEPS = "'/usr/bin/test -d ' + config.tempDirForIpk + ' || /bin/mkdir -p '";

function findCli() {
  const roots = [process.env.ARES_ROOT, path.join(path.dirname(process.execPath), "..", "lib", "node_modules"),
    process.env.PREFIX && path.join(process.env.PREFIX, "lib", "node_modules")].filter(Boolean);
  for (const r of roots) for (const n of ["@webos-tools/cli", "@webosose/ares-cli"]) {
    const f = path.join(r, n, "bin", "ares-install.js");
    if (fs.existsSync(f)) return f;
  }
  return null;
}

/** يردّ { ok, out } ولا يرمي خطأً أبداً */
function install(timeout) {
  return new Promise((resolve) => {
    const cli = findCli();
    if (!cli) return resolve({ ok: false, out: "أداة ares-install غير موجودة على التابلت" });
    if (!fs.existsSync(IPK)) return resolve({ ok: false, out: "ملف التطبيق غير موجود" });
    let out = "", over = false;
    const end = (ok) => { if (over) return; over = true; clearTimeout(t);
      resolve({ ok, out: out.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "").replace(/\s+/g, " ").trim().slice(-400) }); };
    const p = spawn(process.execPath, [__filename, "--run", cli], { stdio: ["ignore", "pipe", "pipe"] });
    const t = setTimeout(() => { out += " انتهت المهلة"; try { p.kill(); } catch {} end(false); }, timeout || 90000);
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { out += d; });
    p.on("error", (e) => { out += e.message; end(false); });
    p.on("close", (code) => end(code === 0 && /success/i.test(out) && !/ERR!/.test(out)));
  });
}

if (require.main === module && process.argv[2] === "--run") {
  const cli = process.argv[3], target = path.join(path.dirname(path.dirname(fs.realpathSync(cli))), "lib", "install.js");
  const Module = require("module"), load = Module._extensions[".js"];
  Module._extensions[".js"] = function (m, f) {
    if (f !== target) return load(m, f);
    m._compile(fs.readFileSync(f, "utf8").split(WIPES).join(KEEPS), f);
  };
  process.argv = [process.argv[0], cli, "-d", DEVICE, IPK];
  require(cli);
}

module.exports = { install, findCli, IPK };
