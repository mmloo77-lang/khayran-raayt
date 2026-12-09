# خيراً رأيت

يشغّل هذا المستودع تطبيق الويب وخادمه، ويضم مشروع iPhone وإعداد بناء TestFlight على macOS عبر Codemagic.

## تشغيل خادم الويب

يتطلب Node.js 24. شغّل `node app/server.mjs` من جذر المستودع. يستمع الخادم على المنفذ 3000 افتراضيًا، ويمكن تغييره عبر `APP_PORT`. عيّن `APP_DATABASE` إلى ملف SQLite على مساحة تخزين دائمة عند نشر الخادم. يحتاج تطبيق iPhone إلى عنوان HTTPS يستطيع المختبرون الوصول إليه.

## نسخة TestFlight

اربط هذا المستودع في Codemagic، وسمّ تكامل App Store Connect باسم `khayran-app-store`. خزّن مفاتيح Apple في إعدادات التكامل. أضف مجموعة متغيرات باسم `khayran-testflight` تتضمن `APP_BACKEND_HOST` باسم المضيف فقط، ثم شغّل سير العمل **Khayran Raayt TestFlight**. معرّف الحزمة `app.tastekin.beta` ورقم التطبيق `6844977919`.

يرفع سير العمل النسخة الموقّعة إلى App Store Connect بعد البناء. إدارة المختبرين ومراجعة الاختبار الخارجي تتم في TestFlight. راجع ملف `ios/README.md` لإعداد Xcode اليدوي.
