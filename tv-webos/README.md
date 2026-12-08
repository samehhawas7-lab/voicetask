# تطبيق «تلفزيون» لتلفزيون KMC (webOS)

هذا المجلد هو تطبيق webOS يُثبَّت على التلفزيون، وتظهر له أيقونة في الشاشة الرئيسية.
التطبيق غلاف يفتح صفحة المشاهدة المنشورة `https://voicetask-swart.vercel.app/watch/`،
فتصل كل تحديثات الموقع للتلفزيون تلقائياً، ولا تحتاج إعادة تثبيت.

- `app/`: مصدر التطبيق (`appinfo.json` والصفحة والأيقونات).
- `dist/com.voicetask.tv_1.0.0_all.ipk`: ملف التثبيت الجاهز.

رابط تنزيل ملف التثبيت مباشرة:
`https://voicetask-swart.vercel.app/tv-webos/dist/com.voicetask.tv_1.0.0_all.ipk`

---

## التثبيت (مرة واحدة)

التلفزيونات لا تقبل تطبيقاً من خارج متجرها إلا في **وضع المطوّر**.
تحتاج: التلفزيون، وكمبيوتر على نفس شبكة البيت، وحساب مطوّر مجاني من LG.

### ١) حساب مطوّر LG (مجاني)
سجّل في `https://webostv.developer.lge.com` ← Sign In ← Create Account.

### ٢) وضع المطوّر على التلفزيون
1. افتح متجر التطبيقات في التلفزيون (LG Content Store) وابحث عن **Developer Mode** وثبّته.
2. افتح Developer Mode وسجّل الدخول بحساب المطوّر.
3. فعّل **Dev Mode Status**، ثم أعد تشغيل التلفزيون عندما يطلب ذلك.
4. افتح Developer Mode مرة ثانية وفعّل **Key Server**.
5. دوّن **عنوان IP** و**Passphrase** الظاهرين في الشاشة.

> إن لم يوجد Developer Mode في متجر تلفزيونك، فهذا يعني أن الشركة المصنّعة لا تسمح به،
> وتبقى طريقة المتصفّح: `voicetask-swart.vercel.app/watch/` في تطبيق Web Browser.

### ٣) التثبيت من الكمبيوتر — الطريقة السهلة (برنامج بواجهة)
1. نزّل برنامج **webOS Dev Manager** (مجاني ومفتوح المصدر) من:
   `https://github.com/webosbrew/dev-manager-desktop/releases`
2. افتح البرنامج ← Add Device ← اكتب عنوان IP التلفزيون والـ Passphrase.
3. من تبويب Apps اختر **Install** وحدّد ملف `com.voicetask.tv_1.0.0_all.ipk`.
4. تظهر أيقونة «تلفزيون» في الشاشة الرئيسية للتلفزيون.

### ٣ (بديل) — بسطر الأوامر
<div dir="ltr">

```bash
npm install -g @webos-tools/cli
ares-setup-device --add tv -i "host=192.168.8.77" -i "port=9922" -i "username=prisoner"
ares-novacom --device tv --getkey        # يطلب Passphrase من شاشة Developer Mode
ares-install --device tv tv-webos/dist/com.voicetask.tv_1.0.0_all.ipk
ares-launch  --device tv com.voicetask.tv
```

</div>

---

## ملاحظات مهمة

- **مدّة وضع المطوّر:** جلسة وضع المطوّر تنتهي بعد مدّة (تظهر في تطبيق Developer Mode)،
  وعند انتهائها قد يحذف التلفزيون التطبيقات المثبّتة بهذه الطريقة. افتح Developer Mode
  واضغط **Extend** قبل انتهاء المدّة. برنامج webOS Dev Manager يمدّدها أيضاً بضغطة.
- **القنوات:** تُحفظ داخل التطبيق على التلفزيون، ومستقلّة عن قائمة جوالك. أضفها من
  ＋ ← «قوائم عامة» أو «قنوات جاهزة».
- **الريموت:** الأسهم للتنقّل، OK للتشغيل، CH+/CH− لتغيير القناة، الأرقام للانتقال،
  وزر **الرجوع** يغلق القائمة، وإن لم يكن شيء مفتوحاً يغلق التطبيق.

## إعادة البناء بعد تعديل `app/`
<div dir="ltr">

```bash
npx -p @webos-tools/cli ares-package tv-webos/app -o tv-webos/dist
```

</div>

ارفع رقم `version` في `appinfo.json` قبل البناء.
