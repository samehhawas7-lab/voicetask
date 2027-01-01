"use strict";
// يولّد مشروع Xcode بأداة Capacitor ثم يضبط الاسم والأذونات والأيقونة
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const at = (...p) => path.join(__dirname, ...p), app = (...p) => at("ios", "App", "App", ...p);
fs.rmSync(at("ios"), { recursive: true, force: true });
execFileSync("npx", ["cap", "add", "ios"], { cwd: __dirname, stdio: "inherit" });

function edit(file, pairs) {
  let s = fs.readFileSync(file, "utf8");
  for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error("لم أجد في " + path.basename(file) + ": " + a); s = s.split(a).join(b); }
  fs.writeFileSync(file, s);
}
edit(app("Info.plist"), [
  ["<string>en</string>", "<string>ar</string>"],
  ["<string>armv7</string>", "<string>arm64</string>"],
  ["\t<key>LSRequiresIPhoneOS</key>", "\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n" +
    "\t<key>NSLocationWhenInUseUsageDescription</key>\n\t<string>لحساب مواقيت الصلاة واتجاه القبلة في مكانك. الموقع يبقى على جهازك.</string>\n" +
    "\t<key>NSMotionUsageDescription</key>\n\t<string>لتدوير بوصلة القبلة مع حركة الجهاز.</string>\n\t<key>LSRequiresIPhoneOS</key>"],
]);
edit(at("ios", "App", "App.xcodeproj", "project.pbxproj"), [['TARGETED_DEVICE_FAMILY = "1,2";', "TARGETED_DEVICE_FAMILY = 1;"]]);
// التلاوة تُسمع ولو كان زرّ الصامت مفعّلاً
edit(app("AppDelegate.swift"), [["import Capacitor\n", "import Capacitor\nimport AVFoundation\n"],
  ["        // Override point for customization after application launch.\n", "        try? AVAudioSession.sharedInstance().setCategory(.playback)\n"]]);
fs.copyFileSync(at("native", "icon-1024.png"), app("Assets.xcassets", "AppIcon.appiconset", "AppIcon-512@2x.png"));
for (const f of fs.readdirSync(app("Assets.xcassets", "Splash.imageset"))) if (f.endsWith(".png")) fs.copyFileSync(at("native", "splash.png"), app("Assets.xcassets", "Splash.imageset", f));
console.log("مشروع الآيفون جاهز");
