# تطبيق أندرويد (APK)

المشروع فيه مجلد `android/` جاهز (Capacitor). نسخة الـ APK بتشتغل **بدون https**، والكاميرا والتخزين المحلي بيشتغلوا، وبتتزامن مع سيرفر الصيدلية على `http://192.168.x.x:8090` عادي.

## البناء (مرة وحدة بتجهّز الأدوات)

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
