# خيراً رأيت

تطبيق **خيراً رأيت** وخادمه في هذا المستودع، ومشروع iPhone الأصلي داخل `ios/`.

## هوية التطبيق

| البيان | القيمة |
| --- | --- |
| اسم App Store Connect | `khairaright` |
| Apple ID | `6844977919` |
| Bundle ID | `app.tastekin.beta` |
| مشروع Xcode | `ios/KhayranRaayt.xcodeproj` |
| Scheme | `KhayranRaayt` |

## تشغيل الخادم

يتطلب Node.js 24. شغّل `node app/server.mjs` من جذر المستودع. المنفذ الافتراضي
`3000` ويمكن تغييره بواسطة `APP_PORT`. عند النشر، اضبط `APP_DATABASE` على ملف
SQLite في مساحة تخزين دائمة، واستخدم نسخة خادم واحدة مع الملف نفسه.

يمكن بناء الحاوية بواسطة `docker build -t khayran-raayt .`. اربط مساحة تخزين
دائمة قابلة للكتابة لمستخدم الحاوية بالمسار `/srv/khayran/data`، ووجّه HTTPS إلى
منفذ التطبيق `3000`.

بعد النشر يجب أن يعيد `/api/health`:

```json
{"app":"khayran-raayt","bundleId":"app.tastekin.beta","status":"ok"}
```

ويعيد `/api/account` للطلب غير المسجّل:

```json
{"account":null}
```

## TestFlight بدون Codemagic

المسار المعتمد هو **Xcode Cloud**، مع توقيع تديره Apple. لا يحتاج المستودع إلى
مفاتيح `.p8` أو شهادات `.p12` أو ملفات Provisioning Profile.

التفعيل الأول يتم داخل Xcode على Mac بحساب Apple الذي يملك التطبيق:

1. افتح `ios/KhayranRaayt.xcodeproj`، واختر فريق Apple الصحيح مع **Automatically manage signing**. أبقِ Bundle ID الحالي `app.tastekin.beta`.
2. من **Product → Xcode Cloud → Create Workflow** اختَر `KhayranRaayt` واربط مستودع GitHub هذا والفرع `main`.
3. أضف متغير `APP_BACKEND_HOST` في إعدادات Workflow، باسم مضيف الخادم العام فقط، مثل `app.your-company.com`، دون `https://` أو مسار.
4. استخدم Archive للـiOS، وأضف إجراء توزيع إلى مجموعة المختبرين الداخليين في TestFlight. اضبط رقم البناء التالي ليكون أعلى من آخر رقم موجود في التطبيق على App Store Connect.
5. شغّل البناء. بعد التفعيل الأول يمكن إدارة البناء وWorkflow من تبويب Xcode Cloud داخل App Store Connect.

يشغّل Xcode Cloud الملف `ios/ci_scripts/ci_post_clone.sh` تلقائيًا. يتحقق السكربت
من هوية المنتج والفريق وعنوان الخادم قبل إنشاء `ios/Build.generated.xcconfig`.
ويستخدم رقم البناء والفريق اللذين توفرهما Apple، دون حفظ أسرار توقيع.

راجع [تعليمات iOS](ios/README.md) للتفاصيل. ربط حساب Apple ونجاح Archive والرفع
إلى TestFlight وتثبيت النسخة على جهاز فعلي مراحل منفصلة؛ تجهيز الكود أو نجاح
الفحص غير الموقّع لا يعني وصول نسخة إلى TestFlight.

## الفحوص

```sh
python3 -m unittest discover -s tests -p 'test_*.py'
node --test tests/backend-health.test.mjs
```

يفحص GitHub Actions هوية التطبيق والخادم، ويجمع تطبيق iPhone على macOS بدون
توقيع وبدون مفاتيح Apple. لا يشغّل هذا الفحص نشرًا أو إرسالًا إلى App Review.
