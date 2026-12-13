import { describe, expect, it } from 'vitest';
import {
  buildCoopDoc1HTML,
  buildCoopDoc2HTML,
  buildCoopDoc3HTML,
  buildCoopDoc4HTML,
  buildCompleteCoopDossierHTML,
  createFriendLivestockDefaults,
  wrapWordDocumentHTML,
} from '../coop-doc-templates';

describe('coop-doc-templates — قوالب وثائق تأسيس التعاونيات (القانون 112.12)', () => {
  it('ينشئ مسودة افتراضية نظيفة لتعاونية تربية المواشي بنظام مجلس الإدارة ورأس مال 10000 درهم لـ 7 أعضاء', () => {
    const draft = createFriendLivestockDefaults(100);
    expect(draft.sectorPreset).toBe('livestock');
    expect(draft.governanceType).toBe('board');
    expect(draft.coopName).toBe('المحبة والنماء');
    expect(draft.nameCertRef).toBe('2026/7332 – فاس — بتاريخ 2026/11/11');
    expect(draft.nameCertIssueDate).toBe('2026-11-11');
    expect(draft.assemblyDay).toBe('الأحد');
    expect(draft.assemblyDate).toBe('13 دجنبر 2026');
    expect(draft.assemblyTimeStart).toBe('11:00');
    expect(draft.assemblyTimeEnd).toBe('13:00');
    expect(draft.cityPlace).toBe('عين الشقف');
    expect(draft.territorialScope).toBe('إقليم مولاي يعقوب — جهة فاس-مكناس');
    expect(draft.headquartersAddress).toBe('دوار الخرابشة الأندلس، عين الشقف، مولاي يعقوب، فاس');
    expect(draft.managerCin).toBe('C274791');
    expect(draft.treasurerCin).toBe('CD20639');
    expect(draft.founders).toHaveLength(8);

    const totalShares = draft.founders.reduce((sum, f) => sum + f.shares, 0);
    const totalCapital = draft.founders.reduce((sum, f) => sum + f.subscribedAmount, 0);
    expect(totalShares).toBe(100);
    expect(totalCapital).toBe(10000);

    const names = draft.founders.map(f => f.fullName);
    expect(names).toEqual([
      'عبد القادر الرحموي',
      'الرحموي محمد',
      'محمد بنيخلف',
      'بوشتى بنيخلف',
      'جواد البوعزاوي',
      'محمد البوعزاوي بن طيوح',
      'إدريس بنيخلف',
      'عبد القادر بنيخلف',
    ]);

    const combined = JSON.stringify(draft);
    expect(combined).not.toContain('مراعي الوادي');
    expect(combined).not.toContain('بلال الوادي');
    expect(combined).not.toContain('CD916618');
    expect(combined).not.toContain('تربية الدواجن');
  });

  it('يولّد ملف تربية المواشي بنظام الرئيس ونائبه والأمين والكاتب والمستشار وخالٍ من مسير واحد والدواجن', () => {
    const draft = createFriendLivestockDefaults(100);
    draft.coopName = 'الخير لتربية المواشي';
    draft.managerCin = 'AB123456';
    draft.cityPlace = 'أزرو';
    draft.headquartersAddress = 'دوار أيت علي، جماعة سيدي عدي، إفران';
    draft.territorialScope = 'إقليم إفران — جهة فاس-مكناس';
    draft.ownerName = 'الحسن الإدريسي';
    draft.ownerCin = 'C987654';
    draft.propertyRef = 'رسم عقاري 4512/إ';

    const doc1 = buildCoopDoc1HTML(draft);
    const doc2 = buildCoopDoc2HTML(draft);
    const doc3 = buildCoopDoc3HTML(draft);
    const doc4 = buildCoopDoc4HTML(draft);
    const full = buildCompleteCoopDossierHTML(draft);

    expect(doc1).toContain('تعاونية الخير لتربية المواشي');
    expect(doc1).toContain('تربية المواشي وتسمينها وتحسين سلالاتها');
    expect(doc1).toContain('انتخاب <strong>6 أعضاء متصرفين</strong> بمجلس الإدارة (من أصل 8 مؤسسين — عدد قابل للقسمة على ثلاثة طبقاً للمادة 50');
    expect(doc1).toContain('عبد القادر بنيخلف');
    expect(doc1).toContain('التوقيع البنكي المشترك');
    expect(doc1).toContain('السيد(ة): جواد البوعزاوي');

    expect(doc2).toContain('الأبقار، الأغنام، والماعز');
    expect(doc2).toContain('اللحوم الحمراء، الحليب ومشتقاته');
    expect(doc2).toContain('المواد 48 إلى 51 من القانون رقم 112.12');
    expect(doc2).toContain('يتجدد ثلث (1/3) أعضاء مجلس الإدارة كل سنة');
    expect(doc2).toContain('رئيس وأعضاء مجلس الإدارة');

    for (let art = 1; art <= 35; art += 1) {
      expect(doc2).toContain(`المادة ${art} `);
    }

    expect(doc3).toContain('الفلاحة (تربية المواشي وتثمين اللحوم والحليب والأعلاف)');
    expect(doc3).toContain('مجلس الإدارة — الرئيس ونائبه (المواد 48–65)');
    expect(doc3).toContain('10000 درهم');
    expect(doc3).toContain('100%');
    expect(doc3).toContain('توقيع أمين المال: محمد بنيخلف');
    expect(doc3).toContain('doc3-single-page');
    expect(doc3).toContain('layout-table');
    expect(doc3).not.toContain('display: flex');

    const wrappedDoc3 = wrapWordDocumentHTML('لائحة الأعضاء', doc3);
    expect(wrappedDoc3).toContain('@page Section1');
    expect(wrappedDoc3).toContain('div class="Section1"');

    expect(doc4).toContain('الممثلة قانوناً من طرف رئيس مجلس إدارتها السيد <strong>عبد القادر الرحموي</strong>');
    expect(doc4).toContain('رسم عقاري 4512/إ');
    expect(doc4).toContain('تربية المواشي');

    expect(full).not.toContain('مسير واحد');
    expect(full).not.toContain('مسيراً وحيداً');
    expect(full).not.toContain('تربية الدواجن');
    expect(full).not.toContain('الكتاكيت');
    expect(full).not.toContain('مراعي الوادي');
  });

  it('يحافظ على قالب تربية الدواجن ونظام المسير الوحيد (المادة 47) عند اختيار manager وpoultry', () => {
    const draft = createFriendLivestockDefaults(100);
    draft.sectorPreset = 'poultry';
    draft.governanceType = 'manager';
    draft.coopName = 'مراعي الوادي';
    draft.managerName = 'بلال الوادي';

    const full = buildCompleteCoopDossierHTML(draft);
    expect(full).toContain('تربية الدواجن بمختلف أصنافها');
    expect(full).toContain('البيض، اللحوم البيضاء، والكتاكيت');
    expect(full).toContain('تعاونية مراعي الوادي');
    expect(full).toContain('مسيراً وحيداً للتعاونية');
    expect(full).toContain('المادة 47 من القانون رقم 112.12');
  });

  it('يعقّم المدخلات لمنع حقن HTML أو XSS داخل الوثائق وملف Word', () => {
    const draft = createFriendLivestockDefaults(100);
    draft.coopName = '<script>alert("xss")</script>المواشي';
    draft.ownerName = '<img src=x onerror=alert(1)>';
    draft.founders[0].fullName = '<b>عضو</b><script>evil()</script>';

    const full = buildCompleteCoopDossierHTML(draft);
    expect(full).not.toContain('<script>');
    expect(full).not.toContain('<img src=x');
    expect(full).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');

    const wordDoc = wrapWordDocumentHTML('ملف <script>test</script>', full);
    expect(wordDoc.startsWith('\ufeff<html')).toBe(true);
    expect(wordDoc).toContain('direction: rtl;');
    expect(wordDoc).not.toContain('<title>ملف <script>');
  });
});
