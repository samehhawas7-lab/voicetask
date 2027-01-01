"use strict";
// يجهّز www من المصحف المنشور (فرع gh-pages) لتطبيق الآيفون. ولا يُبنى نصٌّ لم يُقَس.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const islam = require("../tvremote/webos/islam.js");
const src = path.resolve(process.argv[2] || path.join(__dirname, "pages")), out = path.join(__dirname, "www");
const readJ = (f) => JSON.parse(fs.readFileSync(path.join(src, "data", f), "utf8"));

islam.verifyQuran(readJ("quran.json"));
islam.verifyTafsir(readJ("tafsir-muyassar.json"));
islam.verifyTafsir(readJ("tafsir-jalalayn.json"));
if (readJ("pages.json").length !== 604) throw new Error("الصفحات ليست ٦٠٤");
// بصمات ما رُوجع في 2027-01-01: نصُّ القرآن على نصّ المجمّع (UthmanicHafs v3.0)،
// والأسطرُ على quran.com وعروض الخطوط، والتفسيران والأذكار على مصادرها
const SHA = { "quran.json": "5a5545feddbf2a3cdd258c644b094d9f2c2859fbe2ab60c57e70029c4367f561",
  "tafsir-muyassar.json": "aa94adab346e18f7dab9e5df08058abd6a61d74554676e7c3c4eed5cfc449d59",
  "tafsir-jalalayn.json": "088730319f32ee210dc917a3c1339593e46d5b93663cea75dc2cf74b68c4fcc9",
  "suras.json": "def399d444e37c74a0cd5e7b8d8b83dcb879396866e3224588d2b17ff80fc5c4",
  "pages.json": "3e61e1c3acd444ac7bc497c893509d827105389c40d99ce4f6a4126991fd2636",
  "azkar.json": "d7973bc5d3ecd862e127f232fa1abdc3e5857ed8a56a525868c70ac06e351bff",
  "mushaf-pages.json": "9d6f85b910f9188d9abba4ba4753dc00c6dd999f654370640c9023aabad39736" };
for (const f in SHA) {
  const h = crypto.createHash("sha256").update(fs.readFileSync(path.join(src, "data", f))).digest("hex");
  if (h !== SHA[f]) throw new Error("تغيّر النصّ المراجَع: " + f);
}
const qcf = readJ("mushaf-pages.json").pages.filter((p) => p.mode === "qcf");
if (qcf.length !== 604) throw new Error("الصفحات المصوَّرة ليست ٦٠٤");
for (const p of qcf) if (!fs.existsSync(path.join(src, "data", "qcf", p.font))) throw new Error("خطٌّ ناقص: " + p.font);
// كلّ آيةٍ يجب أن تظهر في صفحتها: مصوَّرةً بأشكالها أو نصّاً، بلا ناقصٍ ولا مكرَّر
{
  const quran = readJ("quran.json").quran, ranges = readJ("pages.json"), at = new Map(quran.map((a, i) => [a.chapter * 1000 + a.verse, i]));
  for (const p of qcf) {
    const r = ranges[p.p - 1], want = quran.slice(at.get(r[0] * 1000 + r[1]), at.get(r[2] * 1000 + r[3]) + 1).map((a) => a.chapter + ":" + a.verse), got = [];
    for (const l of p.lines) for (const g of l.g || []) { const k = g.s + ":" + g.a; if (got[got.length - 1] !== k) got.push(k); }
    if (got.join() !== want.join()) throw new Error("آياتُ الصفحة " + p.p + " لا توافق المصحف");
  }
}

let html = fs.readFileSync(path.join(src, "index.html"), "utf8");
function swap(a, b) { if (html.split(a).length !== 2) throw new Error("موضعٌ غير منتظر (" + (html.split(a).length - 1) + "): " + a.slice(0, 60)); html = html.replace(a, () => b); }
swap('<link rel="manifest" href="manifest.webmanifest">\n', "");
swap('<script>if("serviceWorker" in navigator)addEventListener("load",function(){navigator.serviceWorker.register("sw.js").catch(function(){});});</script>\n',
     "<script>\n" + fs.readFileSync(path.join(__dirname, "place.js"), "utf8") + "</script>\n");
html = html.replace(/const PLACE = \{[^}]*\};/, () => "const PLACE = MushafPlace;");
if (!html.includes("const PLACE = MushafPlace;")) throw new Error("لم يُبدَّل الموضع");
swap("PLACE.lat, PLACE.lon, PLACE.tz, { hanafi })", "PLACE.lat, PLACE.lon, PLACE.tz, { hanafi, method: PLACE.method() })");
swap('  window.__islamTimes = () => {\n', '  window.__islamTimes = () => {\n    if (!PLACE.ready()) return;\n');
swap('  window.__islamQibla = () => {\n', '  window.__islamQibla = () => {\n    if (!PLACE.ready()) return;\n');
swap("<small>أمّ القرى</small>", "<small>حسب موضعك</small>");
html = html.replace(/والإذن يُعاد من: إعدادات "\s*\+ "سفاري ← الحركة واتجاه الجهاز\."/, () => 'أغلق التطبيق وافتحه ليُطلب الإذن من جديد."');
if (html.includes("سفاري ← الحركة")) throw new Error("بقي ذكرُ سفاري في البوصلة");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(src, "data"), path.join(out, "data"), { recursive: true });
fs.writeFileSync(path.join(out, "index.html"), html);
console.log("www جاهز: ٦٢٣٦ آية مطابقة · " + qcf.length + " صفحة مصوّرة");
