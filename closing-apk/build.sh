#!/usr/bin/env bash
# يبني APK غلاف صفحة الإقفال بلا Gradle ولا Android SDK كامل.
# المتطلبات (Ubuntu): apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 + JDK
# الاستعمال: KEYSTORE=/path/key.jks KS_PASS=... ./build.sh  → out/closing.apk
set -euo pipefail
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
: "${KEYSTORE:?حدّد مسار ملف التوقيع في KEYSTORE}"; : "${KS_PASS:?حدّد كلمة السر في KS_PASS}"
OUT=out; rm -f "$OUT"/*.apk "$OUT"/classes.dex; mkdir -p "$OUT/classes"
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d "$OUT/classes" $(find src -name '*.java')
dalvik-exchange --dex --output="$OUT/classes.dex" "$OUT/classes"
# resources.arsc غير مضغوط: شرط التثبيت للتطبيقات التي تستهدف أندرويد 11 فأحدث
aapt package -f -0 arsc -M AndroidManifest.xml -S res -I "$JAR" -F "$OUT/unsigned.apk"
(cd "$OUT" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --min-sdk-version 23 --out "$OUT/closing.apk" "$OUT/aligned.apk"
apksigner verify --print-certs "$OUT/closing.apk" | grep SHA-256
