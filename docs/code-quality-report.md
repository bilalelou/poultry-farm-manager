# تقرير جودة الكود وإجراءات Clean Code — مشروع «دجاجتي»

> **الحالة الحالية:** تم تنفيذ **المرحلة 1 من خطة Clean Code بالكامل** (تشديد معالجة الأخطاء في `db.ts`، إزالة كتل `catch {}` الصامتة في كامل `src/`، إضافة `ToastBanner` و`useActionToast`، وتأمين جميع عمليات الحفظ والحذف في الصفحات الـ 14)، بالإضافة إلى إضافة صفحة المساعد الذكي `/chatbot` المبنية وفق مبادئ توزيع المسؤوليات.

---

## 1. الخلاصة التنفيذية ونتائج الفحص التلقائي

يتمتع المشروع بقاعدة صلبة من حيث **انضباط الأنواع (TypeScript)** و**الأمان الأساسي** و**عزل منطق الأعمال داخل `src/lib/` مع اختبارات وحدة متنامية**، وقد رُفعت موثوقية التشغيل بعد المرحلة 1 بإزالة إخفاء الأخطاء الصامت، بينما تبقى الخطوة المعمارية الأهم التالية هي **تفكيك ملفات الواجهة المتضخمة (Phase 2)** وتبسيط مسار API العمومي (Phase 3).

### نتائج فحوصات البناء والاختبار الحالية
| الفحص | الأمر المنفّذ | النتيجة الفعلية |
| :--- | :--- | :--- |
| فحص الأنواع (`TypeScript`) | `npx tsc --noEmit` | ✅ نجح بدون أخطاء (`exit 0`) |
| مدقق الجودة (`ESLint`) | `npx eslint src --max-warnings=0` | ✅ نجح بصفر تحذيرات وصفر أخطاء (`exit 0`) |
| اختبارات الوحدة (`Vitest`) | `npx vitest run` | ✅ نجح **13** ملف اختبار (**70** اختباراً في `3.34s`) |
| بناء الإنتاج (`Next.js`) | `npm run build` | ✅ نجح بناء **27/27** مساراً |

### مؤشرات الصحة العامة عبر `src/` (`73` ملفاً)
- **السلامة النوعية (`Type Safety`):** `0` استخدام لـ `any` صريح في كامل مجلد `src/`.
- **كتل `catch {}` الصامتة الفارغة:** **`0`** بعد تنظيف `db.ts` و`logger.ts` و`AppShell.tsx` و`api/backup/route.ts` و`api/chat/route.ts`.
- **تجاوز قواعد ESLint (`eslint-disable`):** حالة **واحدة** فقط في [expansion/page.tsx](../src/app/expansion/page.tsx) (`react-hooks/exhaustive-deps`).
- **موثوقية الحفظ والحذف (`Mutations`):** جميع عمليات الكتابة عبر الصفحات الـ **14** محمية بـ `try/catch` مع رسائل نجاح/فشل واضحة للمستخدم، وطبقة [db.ts](../src/lib/db.ts) تعيد رمي أخطاء الخادم والشبكة بدلاً من إخفائها.

---

## 2. لوحة القياس المقارنة لجميع الصفحات (18 مساراً + التخطيط)

| المسار / الملف | الأسطر الفعلية | معالجة أخطاء الكتابة | الحالة الحالية | الأولوية التالية |
| :--- | :---: | :---: | :--- | :--- |
| [production/page.tsx](../src/app/production/page.tsx) | **2370** | ✅ محمية (`useActionToast`) | 3 تبويبات + 6 مودالات في ملف واحد | 🔴 تفكيك عاجل (المرحلة 2) |
| [cooperative/page.tsx](../src/app/cooperative/page.tsx) | **1288** | ✅ محمية (`try/catch` + `showToast`) | 5 تبويبات + 3 مودالات | 🔴 تفكيك (المرحلة 2) |
| [flock/page.tsx](../src/app/flock/page.tsx) | **1226** | ✅ محمية (`useActionToast`) | 3 تبويبات؛ يستعمل `VaccinationScheduleCard` | 🔴 تفكيك (المرحلة 2) |
| [incubator/page.tsx](../src/app/incubator/page.tsx) | **1143** | ✅ محمية (`try/catch` + `showToast`) | المنطق مفصول في `incubator-helpers.ts` | 🟠 فصل بطاقة ومودال الفقس |
| [expansion/page.tsx](../src/app/expansion/page.tsx) | **1003** | ✅ محمية (`useActionToast`) | المنطق مفصول في `expansion-calculator.ts` | 🟠 فصل لوحة الضبط وإزالة `eslint-disable` |
| [expenses/page.tsx](../src/app/expenses/page.tsx) | **1002** | ✅ محمية (`useActionToast`) | يدمج المصاريف مع مخزون الأعلاف | 🔴 فصل `FeedStockTab` |
| [incubator/[id]/page.tsx](../src/app/incubator/%5Bid%5D/page.tsx) | **976** | ✅ محمية (`try/catch` + `savingAction`) | يعيد استخدام جدول التلقيح المشترك | 🟠 فصل المودالات |
| [investors/page.tsx](../src/app/investors/page.tsx) | **792** | ✅ محمية (`useActionToast`) | 3 تبويبات ومودالين | 🟠 فصل تبويبي المستثمرين والتقييم |
| [debts/page.tsx](../src/app/debts/page.tsx) | **713** | ✅ محمية (`useActionToast`) | تسديد وحذف الديون محمي | 🟡 تحويل التسديد لمعاملة ذرية في الخادم |
| [dashboard/page.tsx](../src/app/dashboard/page.tsx) | **706** | ✅ محمية (`useActionToast`) | فلترة زمنية ورسوم بيانية | 🟡 استخراج دوال حسابية نقية |
| [rearing/page.tsx](../src/app/rearing/page.tsx) | **522** | ✅ محمية (`useActionToast`) | النقل التلقائي مفصول | 🟢 جيد |
| [rearing/[id]/page.tsx](../src/app/rearing/%5Bid%5D/page.tsx) | **442** | ✅ محمية (`useActionToast`) | مدمج مع `VaccinationScheduleCard` | 🟢 جيد |
| [settings/page.tsx](../src/app/settings/page.tsx) | **382** | ✅ محمية (`useActionToast`) | إدارة الإعدادات والنسخ الاحتياطي وكلمة المرور | 🟢 جيد |
| [chatbot/page.tsx](../src/app/chatbot/page.tsx) *(جديد)* | **347** | ✅ محمية (`try/catch/finally`) | مفصول عن منطق المحرك ومكوّن الفقاعات | 🟢 ممتاز |
| [logs/page.tsx](../src/app/logs/page.tsx) | **334** | ✅ محمية (`useActionToast`) | عرض وتصفية أخطاء النظام والنسخ المحلي | 🟢 ممتاز |
| [login/page.tsx](../src/app/login/page.tsx) | **252** | ✅ محمية (`try/catch/finally`) | مصادقة محمية وتوجيه آمن | 🟢 ممتاز |
| [app/page.tsx](../src/app/page.tsx) (`/`) | **36** | — | إعادة توجيه لـ `/dashboard` بعد `seedDatabase(false)` | 🟡 إزالة `seedDatabase` من العميل مستقبلاً |
| [layout.tsx](../src/app/layout.tsx) | **22** | — | التخطيط الجذري RTL | 🟢 ممتاز |

---

## 3. ما تم إنجازه في المرحلة 1 من Clean Code

1. **إصلاح موثوقية طبقة البيانات ([db.ts](../src/lib/db.ts) و[error-utils.ts](../src/lib/error-utils.ts)):**
   - إزالة التكرار لـ **15** كائناً وهمياً (كانت ~130 سطراً مكرراً) عبر `createNoopLocalTable` وتمرير `localTable` اختيارياً فقط للجداول ذات النسخة المحلية.
   - إضافة `ApiHttpError` ودالة `extractErrorMessage` بحيث تعيد عمليات `add` و`bulkAdd` و`update` و`delete` و`clear` رمي أخطاء الخادم والشبكة للواجهة بدلاً من إرجاع نجاح وهمي.
   - توثيق هذا السلوك باختبارات آلية جديدة في [db-errors.test.ts](../src/lib/__tests__/db-errors.test.ts).
2. **نظام إشعارات ومعالجة عمليات موحد ([ui.tsx](../src/components/ui.tsx) و[use-action-toast.ts](../src/lib/use-action-toast.ts)):**
   - توحيد المسافات البادئة في `ui.tsx` وإضافة مكوّن `ToastBanner`.
   - إنشاء `useActionToast()` لحماية الحفظ والحذف، وعرض رسالة الخطأ القادمة من الخادم مباشرة، ومنع ضياع البيانات عند فشل الطلب.
3. **حماية جميع الصفحات التفاعلية (14 صفحة):**
   - تم تغليف كل عمليات الحفظ والتعديل والحذف في `dashboard`، `debts`، `expansion`، `investors`، `logs`، `rearing`، `rearing/[id]`، `settings`، `incubator`، `incubator/[id]`، `expenses`، `flock`، `cooperative`، و`production`.
4. **إزالة كتل `catch {}` الصامتة وبدء توحيد الثوابت:**
   - معالجة الاستثناءات بصراحة في [logger.ts](../src/lib/logger.ts)، [AppShell.tsx](../src/components/AppShell.tsx)، [api/backup/route.ts](../src/app/api/backup/route.ts)، و[api/chat/route.ts](../src/app/api/chat/route.ts).
   - استخراج `DEFAULT_SETTINGS` إلى [constants.ts](../src/lib/constants.ts).

---

## 4. المكونات والملفات الكبرى المتبقية للمراحل القادمة

| الملف | الأسطر | التوصية الرئيسية |
| :--- | :---: | :--- |
| [CooperativeDocuments.tsx](../src/components/cooperative/CooperativeDocuments.tsx) | **1897** | نقل قوالب HTML الأربعة إلى `src/lib/` وتقسيم محرر المؤسسين وقائمة القانون 112.12 والعد التنازلي |
| [api/db/route.ts](../src/app/api/db/route.ts) | **914** | استبدال `switch(resource)` بسجل موارد موحد ونقل التسديدات المركبة إلى `prisma.$transaction` |
| [chatbot-engine.ts](../src/lib/chatbot-engine.ts) | **922** | أضفنا فيه محرك تحليل النصوص والنوايا للمزرعة؛ يمكن تقسيم منشئات الردود حسب المجال لاحقاً إذا توسّع |
| [VaccinationModal.tsx](../src/components/VaccinationModal.tsx) | **299** | تجميع الـ 14 `useState` داخل كائن حالة نموذج واحد |
| [seed.ts](../src/lib/seed.ts) و[db-local.ts](../src/lib/db-local.ts) | **337** معاً | تقييم الاستغناء التدريجي عن التهيئة التلقائية في المتصفح ومراجعة إرث Dexie |

---

## 5. خارطة المراحل المتبقية (المرحلة 2–4)

- **المرحلة 2 (تفكيك الملفات العملاقة — SRP):**
  - تقسيم `production/page.tsx` (`2370` سطراً) إلى تبويبات (`ProductionTab`, `SalesTab`, `CustomerDebtsTab`) ونوافذ مستقلة.
  - تقسيم `CooperativeDocuments.tsx` (`1897` سطراً)، و`cooperative/page.tsx` (`1288`)، و`flock/page.tsx` (`1226`)، و`expenses/page.tsx` (`1002`).
- **المرحلة 3 (منع التكرار — DRY):**
  - توحيد جلب البيانات عبر Hook مشترك (`useFarmResource`) وإلغاء `eslint-disable` الوحيد في `expansion/page.tsx`.
  - توحيد جميع مراجع `DEFAULT_SETTINGS` المتبقية (مثل `api/db/route.ts` و`seed.ts`) لتستورد من `constants.ts`.
  - اختصار `api/db/route.ts` وتحويل العمليات متعددة الجداول إلى معاملات ذرية `prisma.$transaction`.
- **المرحلة 4 (توسيع الاختبارات والتنظيف):**
  - تغطية كاملة بـ Vitest لجميع مخططات `validation.ts`، ومسارات `api/db` و`api/auth/*`.
