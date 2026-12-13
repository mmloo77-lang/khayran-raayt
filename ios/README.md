# بناء iPhone وTestFlight

هذا تطبيق SwiftUI/WebKit مستقل. الهوية المسجّلة هي `app.tastekin.beta`، واسم
App Store Connect هو `khairaright`، ورقم Apple ID هو `6844977919`.

المعرّف ثابت في إعدادات Debug وRelease داخل مشروع Xcode حتى تتعرف عليه خدمة
Xcode Cloud عند اختيار المنتج. المخطط المشترك `KhayranRaayt` يدعم Archive.

## إعداد Apple مرة واحدة

- افتح المشروع في Xcode 15 أو أحدث على Mac، وسجّل الدخول بحساب Apple المصرّح له بالتطبيق.
- اختَر الفريق الصحيح وفعّل **Automatically manage signing**. لا تضف ملفات Provisioning يدويًا لهذا المسار.
- أنشئ Workflow من **Product → Xcode Cloud → Create Workflow**، واربط مستودع هذا المشروع والفرع `main`.
- أضف متغير `APP_BACKEND_HOST` باسم مضيف الخادم العام الذي يشغّل هذا الإصدار من التطبيق، دون بروتوكول أو مسار. يحتاج الخادم إلى HTTPS وتخزين SQLite دائم.
- أضف Archive للـiOS وتوزيع TestFlight لمجموعة الاختبار المطلوبة. اجعل رقم البناء التالي أعلى من آخر رقم بناء مرفوع إلى التطبيق الحالي.

يتولى Xcode Cloud شهادات وملفات التوقيع عبر Apple. يستخدم سكربت ما بعد الاستنساخ
`CI_TEAM_ID` و`CI_BUILD_NUMBER` و`CI_BUNDLE_ID` من Apple، ويرفض البناء إذا اختير
منتج آخر أو لم يكن الخادم العام جاهزًا. لا ترفع مفاتيح Apple إلى المستودع.

## الإعدادات المولّدة

`TestFlight.xcconfig` يتضمن اختياريًا `Build.generated.xcconfig`. ينشئ Xcode Cloud
الملف الأخير أثناء البناء، وهو مستثنى من Git. يحتوي فقط على الفريق واسم المضيف
ورقم البناء، ولا يحتوي مفاتيح توقيع أو كلمات مرور.

للبناء اليدوي المحلي يمكن إعداد القيم نفسها داخل الملف الخاص، ثم اختيار جهاز
iOS عام واستخدام **Product → Archive** ورفع الأرشيف من Organizer إلى التطبيق
الصحيح في App Store Connect.

فحص GitHub Actions يجمع نسخة Simulator غير موقّعة فقط. النسخة الموقّعة والرفع
إلى TestFlight يحتاجان نجاح Xcode Cloud. بعد الرفع، اختبر الدخول والميكروفون
والتسجيل والمكالمة والرجوع وحذف الحساب على iPhone فعلي قبل أي نشر عام.

## المراجع الرسمية

- [متطلبات Xcode Cloud](https://developer.apple.com/documentation/xcode/setting-up-your-project-to-use-xcode-cloud)
- [إعداد أول Workflow](https://developer.apple.com/documentation/xcode/configuring-your-first-xcode-cloud-workflow)
- [سكربتات البناء](https://developer.apple.com/documentation/xcode/writing-custom-build-scripts)
- [متغيرات Xcode Cloud](https://developer.apple.com/documentation/xcode/environment-variable-reference)
