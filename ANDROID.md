# تطبيق أندرويد (APK)

المشروع فيه مجلد `android/` جاهز (Capacitor). نسخة الـ APK بتشتغل **بدون https**، والكاميرا والتخزين المحلي بيشتغلوا، وبتتزامن مع سيرفر الصيدلية على `http://192.168.x.x:8090` عادي.

## البناء على GitHub (الطريقة المعتمدة، 2026-12-19)

- التطبيق **بيفتح الموقع الحي** (`server.url` بـ `capacitor.config.json`)، فتحديثات الموقع بتوصل لحالها وما بدها APK جديد. APK جديد بس لما يتغيّر شي بمجلد `android/` (أيقونة، صلاحيات، plugin).
- `.github/workflows/android.yml`: بيشتغل يدوي (Actions › Android APK › Run workflow) أو لما يتغيّر `android/**` أو `capacitor.config.json`. بيبني `assembleRelease` وبينشر الملف بالـ release اسمو `android`: `https://github.com/baselalbasha95/yamam-pharmacy/releases/download/android/yamam-pharmacy.apk`.
- **التوقيع:** secret اسمو `ANDROID_KEYSTORE` (ملف المفتاح PKCS12 بـ base64). المفتاح **مش بالـ repo**. لازم نفس المفتاح لكل بناء، وإلا التلفون بيرفض التحديث. بلا الـ secret البناء بيوقف برسالة واضحة.
- الأيقونة: يمامة بيضا وبقلبها إشارة + على أخضر الهوية (`mipmap-*`، مرسومة من نفس `dovePath` تبع الآرمة).
- بدو Node 24 (Capacitor CLI 9) وJava 21.

## حفظ الملفات (v0.39.1)

الـ WebView ما بينزّل روابط `blob:`. `FileSaverPlugin.java` (مسجّل بـ `MainActivity`) بياخد الملف قطع (`write`) وبعدين بيفتح نافذة أندرويد «وين بدك تحفظ» (`save`). الموقع بيستعملو من `src/saveFile.ts`. **بدو APK جديد**؛ التطبيق القديم بيطلع رسالة مع رابط التنزيل.

## البناء على جهازك (بديل)

1. ثبّت **Android Studio** (فيه Java وAndroid SDK).
2. من مجلد المشروع:
   ```bash
   npm install
   npm run android:sync     # بيبني الواجهة وبينسخها لمشروع أندرويد
   npm run android:open     # بيفتح المشروع بـ Android Studio
   ```
3. بـ Android Studio: **Build › Build App Bundle(s) / APK(s) › Build APK(s)**.
   الملف بيطلع بـ `android/app/build/outputs/apk/debug/app-debug.apk`. انقلو للتلفونات وثبّتو (لازم تسمح بـ "تثبيت من مصادر غير معروفة").
4. لنسخة موقّعة للتوزيع: **Build › Generate Signed Bundle / APK** واعمل مفتاح توقيع. **احتفظ بالمفتاح**، لأن بدونه ما بتقدر تحدّث التطبيق بعدين.

بعد أي تعديل بالكود: `npm run android:sync` وبعدين ابني من جديد.

## ملاحظات

- **الأيقونة:** حط صورة 1024×1024 واستعمل `npx @capacitor/assets generate --android` (أو Image Asset بـ Android Studio).
- **الطباعة الحرارية بلوتوث:** `window.print()` ما بيشتغل جوّا تطبيق أندرويد. بدها plugin طباعة بلوتوث (ESC/POS). هي الخطوة الجاية إذا بدك طباعة من التلفون؛ على الكمبيوتر الطباعة شغّالة من المتصفح.
- **إشعار الصبح** جوّا تطبيق أندرويد بدو plugin إشعارات محلية (Local Notifications)، وهاد بينضاف بالخطوة الجاية.
- **مسح الباركود بالكاميرا** بيعتمد على BarcodeDetector بالـ WebView. إذا ما اشتغل على جهاز معيّن، منضيف plugin مسح (ML Kit).
- رقم التطبيق `com.yamam.pharmacy` بـ `capacitor.config.json`.
