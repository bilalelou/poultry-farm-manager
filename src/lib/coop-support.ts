import type { CoopSupportProgram, CoopSupportStatus } from './types';

export const COOP_SUPPORT_STATUS_LABELS: Record<CoopSupportStatus, string> = {
  not_started: 'لم يبدأ',
  preparing: 'قيد الإعداد',
  submitted: 'تم الإيداع',
  approved: 'مقبول',
  rejected: 'مرفوض',
};

export const DEFAULT_COOP_SUPPORT_PROGRAMS: CoopSupportProgram[] = [
  {
    id: 'fda_green_generation',
    title: 'صندوق التنمية الفلاحية (FDA) – استراتيجية الجيل الأخضر',
    agency: 'المديرية الإقليمية للفلاحة – مولاي يعقوب / فاس',
    supportType: 'إعانة مالية لتجهيز وحدات الدواجن والفقاسات ومعدات التربية',
    maxAmountOrRate: 'تصل إلى 30% – 50% من قيمة التجهيزات',
    status: 'preparing',
    targetDate: '2027-01-31',
    notes: 'يشترط فواتير تقديرية (Devis) وتفعيل السجل الفلاحي والحساب البنكي للتعاونية.',
    steps: [
      { id: 'fda_1', title: 'إتمام التسجيل بالسجل المحلي للتعاونيات والحصول على وصل الإيداع النهائي', done: false },
      { id: 'fda_2', title: 'تفعيل الحساب البنكي للتعاونية (بنك القرض الفلاحي - RIB)', done: false },
      { id: 'fda_3', title: 'التسجيل في السجل الفلاحي الوطني (RNA) والحصول على رقم الاستغلالية', done: false },
      { id: 'fda_4', title: 'إعداد فواتير تقديرية (Devis) لتجهيزات الفقاسة والحظائر والأعلاف', done: false },
      { id: 'fda_5', title: 'إيداع ملف طلب الموافقة القبلية بالمديرية الإقليمية للفلاحة قبل الشراء الجديد', done: false },
      { id: 'fda_6', title: 'معاينة اللجنة التقنية للمشروع وصرف منحة الدعم في حساب التعاونية', done: false },
    ],
  },
  {
    id: 'indh_youth_income',
    title: 'المبادرة الوطنية للتنمية البشرية (INDH) – برنامج تحسين الدخل',
    agency: 'عمالة إقليم مولاي يعقوب – قسم العمل الاجتماعي',
    supportType: 'تمويل وتجهيز المشاريع المدرة للدخل والتعاونيات الفلاحية الحديثة',
    maxAmountOrRate: 'دعم يصل إلى 60% – 70% من ميزانية المشروع',
    status: 'preparing',
    targetDate: '2027-02-28',
    notes: 'يركز على خلق فرص الشغل والتسيير التعاوني في الوسط القروي وشبه الحضري (عين الشقف).',
    steps: [
      { id: 'indh_1', title: 'الحصول على شهادة المصادقة والنظام الأساسي ووصل التسجيل بمحكمة فاس', done: true },
      { id: 'indh_2', title: 'تجهيز البطاقة التقنية ودراسة الجدوى المالية (متوفرة ضمن تقارير التطبيق)', done: true },
      { id: 'indh_3', title: 'تتبع إعلان طلب المشاريع السنوي بعمالة إقليم مولاي يعقوب أو منصة المبادرة', done: false },
      { id: 'indh_4', title: 'إيداع الملف الإداري والمالي (لائحة الأعضاء، التزام المقر، فواتير التجهيز)', done: false },
      { id: 'indh_5', title: 'العرض أمام اللجنة الإقليمية للتنمية الاقتصادية وتوقيع اتفاقية التمويل', done: false },
    ],
  },
  {
    id: 'odco_accompaniment',
    title: 'برنامج مواكبة ومواساة التعاونيات الحديثة (ODCO)',
    agency: 'مكتب تنمية التعاون – المندوبية الجهوية فاس مكناس',
    supportType: 'تكوين مجاني، مواكبة قانونية ومحاسباتية، ودعم المعارض الجهوية',
    maxAmountOrRate: 'تكوين ومواكبة مجانية 100%',
    status: 'preparing',
    notes: 'يوفر برنامج مرافقة لتقوية قدرات المسيرين وفتح قنوات التسويق.',
    steps: [
      { id: 'odco_1', title: 'الحصول على المصادقة على التسمية "تعاونية مراعي الوادي"', done: true },
      { id: 'odco_2', title: 'إيداع نسخة من ملف التأسيس النهائي لدى مندوبية مكتب تنمية التعاون بفاس', done: false },
      { id: 'odco_3', title: 'التسجيل في دورات برنامج مرافقة للتسيير المالي والتسويق التعاوني', done: false },
      { id: 'odco_4', title: 'طلب المشاركة في المعارض الجهوية والأسواق التضامنية لبيع منتوجات الدواجن', done: false },
    ],
  },
  {
    id: 'ada_onssa_marketing',
    title: 'مواكبة الترخيص الصحي والتسويق الفلاحي (ONSSA / ADA)',
    agency: 'المكتب الوطني للسلامة الصحية ONSSA ووكالة التنمية الفلاحية ADA',
    supportType: 'الحصول على الترخيص الصحي لوحدة الدواجن، ودعم الترقيم والتسويق',
    maxAmountOrRate: 'تأهيل مجاني ودعم التغليف والمشاركة في SIAM',
    status: 'not_started',
    targetDate: '2027-04-30',
    notes: 'ضروري لتسويق البيض والكتاكيت بشكل رسمي لدى المتاجر الكبرى والأسواق المنظمة.',
    steps: [
      { id: 'onssa_1', title: 'تطبيق شروط السلامة الحيوية (التنظيف، التطهير، وسجل التلقيحات الأسبوعي)', done: true },
      { id: 'onssa_2', title: 'تقديم طلب الزيارة التقنية للمصالح البيطرية ONSSA بجهة فاس مكناس', done: false },
      { id: 'onssa_3', title: 'الحصول على رقم الترخيص الصحي وتقديم ملف التأهيل التسويقي لدى ADA', done: false },
    ],
  },
];

export function normalizeCoopSupportPrograms(
  raw?: CoopSupportProgram[] | null
): CoopSupportProgram[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_COOP_SUPPORT_PROGRAMS.map((p) => ({
      ...p,
      steps: p.steps.map((s) => ({ ...s })),
    }));
  }
  return raw.map((p) => ({
    ...p,
    steps: Array.isArray(p.steps) ? p.steps.map((s) => ({ ...s })) : [],
  }));
}
