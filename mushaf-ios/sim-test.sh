#!/bin/bash
# يفتح التطبيق في محاكي آيفون، ويفحصه من داخله، ويصوّره
set -euo pipefail
APP=$1; OUT=$2; ID=com.voicetask.mushaf; mkdir -p "$OUT"
UDID=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=json.load(sys.stdin)['devices']; c=[x for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')]
p=[x for x in c if 'Pro Max' in x['name']] or c; print(p[-1]['udid'])")
xcrun simctl boot "$UDID" || true; xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 || true
xcrun simctl location "$UDID" set 30.0444,31.2357 || true   # القاهرة
probe() { # الاسم، والشيفرة التي تُنفَّذ بعد الفتح
  rm -rf /tmp/p.app; cp -R "$APP" /tmp/p.app
  JS="$2" python3 - <<'P'
import os
f='/tmp/p.app/public/index.html'; s=open(f,encoding='utf-8').read()
open(f,'w',encoding='utf-8').write(s.replace('</body>','<script>setTimeout(async()=>{try{'+os.environ['JS']+'}catch(e){console.log("PROBE error "+e)}},4000)</script></body>',1))
P
  grep -q "setTimeout(async" /tmp/p.app/public/index.html || { echo "no probe"; exit 1; }
  xcrun simctl terminate "$UDID" $ID 2>/dev/null || true
  xcrun simctl install "$UDID" /tmp/p.app; xcrun simctl privacy "$UDID" grant location $ID || true
  (xcrun simctl launch --console-pty "$UDID" $ID > "$OUT/$1.log" 2>&1 &) ; sleep 24
  xcrun simctl io "$UDID" screenshot "$OUT/$1.png" >/dev/null
  sips -Z 900 -s format jpeg -s formatOptions 55 "$OUT/$1.png" --out "/tmp/$1.jpg" >/dev/null
  python3 -c "
import base64,sys; d=base64.b64encode(open(sys.argv[2],'rb').read()).decode()
for k in range(0,len(d),3000): print('@@'+sys.argv[1]+' '+d[k:k+3000])" "$1" "/tmp/$1.jpg"
  grep -a "PROBE" "$OUT/$1.log" || echo "$1: no probe line"
}
probe page 'const g=document.getElementById("qGo");g.value="3";g.onchange();const f=await fetch("data/quran.json").then(r=>r.json());console.log("PROBE ayahs "+f.quran.length+" secure "+isSecureContext+" caches "+(typeof caches)+" geo "+(!!navigator.geolocation)+" orient "+(typeof DeviceOrientationEvent));'
probe times 'document.querySelector("[data-go=islam-times]").click();setTimeout(()=>console.log("PROBE times "+document.getElementById("tPlace").textContent+" | "+document.getElementById("tList").textContent.replace(/\s+/g," ")+" | "+document.querySelector(".ios-place").textContent),15000);'
probe qibla 'document.querySelector("[data-go=islam-qibla]").click();setTimeout(()=>console.log("PROBE qibla "+document.getElementById("qibDeg").textContent+" "+document.getElementById("qibWord").textContent+" start "+!document.getElementById("qibStart").hidden),15000);'
