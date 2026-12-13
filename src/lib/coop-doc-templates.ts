// ============================================================
// قوالب الوثائق التأسيسية للتعاونيات المغربية (القانون رقم 112.12)
// تدعم تعاونيات تربية الدواجن أو تربية المواشي أو الفلاحة المختلطة
// ============================================================

import { escapeHtml } from './html-sanitize';
import type { CoopGovernanceType, CoopSectorPreset, FounderMemberItem } from './types';

export interface GovernanceTemplateCopy {
  label: string;
  shortLabel: string;
  legalBasis: string;
}

export const GOVERNANCE_TEMPLATE_MAP: Record<CoopGovernanceType, GovernanceTemplateCopy> = {
  manager: {
    label: 'نظام المسير الوحيد (المادة 47 من القانون 112.12)',
    shortLabel: 'مسير وحيد (المادة 47)',
    legalBasis: 'المادة 47 من القانون رقم 112.12',
  },
  board: {
    label: 'نظام مجلس الإدارة / المكتب المسير — الرئيس ونائبه والأمين والكاتب (المواد 48–65)',
    shortLabel: 'مجلس الإدارة — الرئيس ونائبه (المواد 48–65)',
    legalBasis: 'المواد 48 إلى 65 من القانون رقم 112.12',
  },
};

export interface SectorTemplateCopy {
  label: string;
  shortActivity: string;
  doc1SummaryClause: string;
  statutsMainPurpose: string;
  statutsSecondaryPurpose: string;
  statutsTechRulesPhrase: string;
  internalRulesDomainPhrase: string;
  listSectorLabel: string;
  draftDefaultCoopName: string;
}

export const SECTOR_TEMPLATE_MAP: Record<CoopSectorPreset, SectorTemplateCopy> = {
  poultry: {
    label: 'تربية الدواجن وإنتاج البيض والكتاكيت',
    shortActivity: 'تربية الدواجن',
    doc1SummaryClause:
      'غرضها الرئيسي تربية الدواجن، والأنشطة التكميلية تربية المواشي والأعلاف البديلة والتسويق',
    statutsMainPurpose:
      'تربية الدواجن بمختلف أصنافها وإنتاج وتسويق منتجاتها (البيض، اللحوم البيضاء، والكتاكيت) وفق المعايير الصحية والبيطرية المعتمدة.',
    statutsSecondaryPurpose:
      'تربية المواشي وتسمينها، إنتاج الأعلاف الطبيعية والبديلة وتثمينها وتصنيعها، واقتناء أو كراء المعدات والتجهيزات الفلاحية لفائدة الأعضاء.',
    statutsTechRulesPhrase: 'لتربية الدواجن',
    internalRulesDomainPhrase: 'لتربية الدواجن والتسويق',
    listSectorLabel: 'الفلاحة (تربية الدواجن وتثمين المنتوجات الفلاحية)',
    draftDefaultCoopName: 'مراعي الوادي',
  },
  livestock: {
    label: 'تربية المواشي وتسمينها وإنتاج اللحوم والحليب',
    shortActivity: 'تربية المواشي',
    doc1SummaryClause:
      'غرضها الرئيسي تربية المواشي وتسمينها وتحسين سلالاتها، والأنشطة التكميلية إنتاج الأعلاف وتثمين اللحوم الحمراء والحليب ومشتقاته والتسويق الفلاحي',
    statutsMainPurpose:
      'تربية المواشي (الأبقار، الأغنام، والماعز) وتسمينها وتحسين سلالاتها وإنتاج وتسويق منتجاتها (اللحوم الحمراء، الحليب ومشتقاته، والصوف والجلود) وفق المعايير الصحية والبيطرية المعتمدة.',
    statutsSecondaryPurpose:
      'إنتاج وتخزين وتصنيع الأعلاف الخضراء والجافة والمركبة وتثمينها، التلقيح الاصطناعي والمحافظة على السلالات المحلية، واقتناء أو كراء المعدات والتجهيزات الفلاحية والعلفية لفائدة الأعضاء.',
    statutsTechRulesPhrase: 'لتربية المواشي والقطيع',
    internalRulesDomainPhrase: 'لتربية المواشي وتسمينها وتسويق منتجاتها',
    listSectorLabel: 'الفلاحة (تربية المواشي وتثمين اللحوم والحليب والأعلاف)',
    draftDefaultCoopName: '[اسم تعاونية تربية المواشي]',
  },
  mixed_agri: {
    label: 'الفلاحة وتربية المواشي والدواجن المختلطة',
    shortActivity: 'تربية المواشي والدواجن',
    doc1SummaryClause:
      'غرضها الفلاحي تربية المواشي والدواجن، وإنتاج الأعلاف وتثمين وتسويق المنتجات الفلاحية',
    statutsMainPurpose:
      'تربية المواشي والدواجن بمختلف أصنافها وإنتاج وتسويق منتجاتها الحيوانية والغذائية (اللحوم، الحليب، البيض) وفق المعايير الصحية والبيطرية المعتمدة.',
    statutsSecondaryPurpose:
      'إنتاج وتثمين الأعلاف والمنتجات الفلاحية، وتوفير التجهيزات والمستلزمات الإنتاجية والخدمات اللوجستية لفائدة الأعضاء.',
    statutsTechRulesPhrase: 'لتربية المواشي والدواجن',
    internalRulesDomainPhrase: 'لتربية المواشي والدواجن والتسويق الفلاحي',
    listSectorLabel: 'الفلاحة (تربية المواشي والدواجن وتثمين المنتوجات الفلاحية)',
    draftDefaultCoopName: '[اسم التعاونية الفلاحية]',
  },
};

export interface CoopTemplateInput {
  sectorPreset?: CoopSectorPreset;
  governanceType?: CoopGovernanceType;
  coopName: string;
  nameCertRef?: string;
  nameCertIssueDate?: string;
  sessionSecretary?: string;
  managerName: string;
  managerCin: string;
  managerMandate: string;
  treasurerName?: string;
  treasurerCin?: string;
  vicePresidentName?: string;
  vicePresidentCin?: string;
  assemblyDate: string;
  assemblyDay: string;
  assemblyTimeStart: string;
  assemblyTimeEnd: string;
  cityPlace: string;
  territorialScope: string;
  headquartersAddress: string;
  ownerName: string;
  ownerCin: string;
  ownerAddress: string;
  ownerCapacity: string;
  propertyRef?: string;
  shareValue: number;
  founders: FounderMemberItem[];
}

export function createFriendLivestockDefaults(shareValue: number = 100): CoopTemplateInput {
  const normalizedShare = Math.max(10, Math.round(Number(shareValue) || 100));
  return {
    sectorPreset: 'livestock',
    governanceType: 'board',
    coopName: 'المحبة والنماء',
    nameCertRef: '2026/7332 – فاس — بتاريخ 2026/11/11',
    nameCertIssueDate: '2026-11-11',
    sessionSecretary: 'جواد البوعزاوي',
    managerName: 'عبد القادر الرحموي',
    managerCin: 'C274791',
    managerMandate: '3 سنوات',
    vicePresidentName: 'الرحموي محمد',
    vicePresidentCin: 'C220103',
    treasurerName: 'محمد بنيخلف',
    treasurerCin: 'CD20639',
    assemblyDate: '13 دجنبر 2026',
    assemblyDay: 'الأحد',
    assemblyTimeStart: '11:00',
    assemblyTimeEnd: '13:00',
    cityPlace: 'عين الشقف',
    territorialScope: 'إقليم مولاي يعقوب — جهة فاس-مكناس',
    headquartersAddress: 'دوار الخرابشة الأندلس، عين الشقف، مولاي يعقوب، فاس',
    ownerName: '[الاسم الكامل لصاحب العقار / المقر]',
    ownerCin: '[رقم CIN صاحب العقار]',
    ownerAddress: '[العنوان الشخصي لصاحب العقار]',
    ownerCapacity: 'مالك العقار',
    propertyRef: '',
    shareValue: normalizedShare,
    founders: [
      {
        id: 1,
        fullName: 'عبد القادر الرحموي',
        cin: 'C274791',
        address: 'دوار الخرابشة الأندلس عين الشقف مولاي يعقوب فاس',
        shares: 16,
        subscribedAmount: 16 * normalizedShare,
        paidAmount: 16 * normalizedShare,
        role: 'رئيس التعاونية',
      },
      {
        id: 2,
        fullName: 'الرحموي محمد',
        cin: 'C220103',
        address: 'رقم 59 تجزئة اهلا الطابق 2 شقة 4 المرجة فاس',
        shares: 12,
        subscribedAmount: 12 * normalizedShare,
        paidAmount: 12 * normalizedShare,
        role: 'نائب الرئيس',
      },
      {
        id: 3,
        fullName: 'محمد بنيخلف',
        cin: 'CD20639',
        address: 'دوار الخرابشة الأندلس عين الشقف مولاي يعقوب فاس',
        shares: 12,
        subscribedAmount: 12 * normalizedShare,
        paidAmount: 12 * normalizedShare,
        role: 'أمين المال',
      },
      {
        id: 4,
        fullName: 'بوشتى بنيخلف',
        cin: 'C724766',
        address: 'دوار الخرابشة الأندلس عين الشقف مولاي يعقوب فاس',
        shares: 12,
        subscribedAmount: 12 * normalizedShare,
        paidAmount: 12 * normalizedShare,
        role: 'نائب أمين المال',
      },
      {
        id: 5,
        fullName: 'جواد البوعزاوي',
        cin: 'CC5332',
        address: 'دوار الخرابشة الأندلس عين الشقف مولاي يعقوب فاس',
        shares: 12,
        subscribedAmount: 12 * normalizedShare,
        paidAmount: 12 * normalizedShare,
        role: 'الكاتب العام',
      },
      {
        id: 6,
        fullName: 'محمد البوعزاوي بن طيوح',
        cin: 'C715924',
        address: '59 تجزئة اهلا الطابق 2 شقة 4 المرجة فاس',
        shares: 12,
        subscribedAmount: 12 * normalizedShare,
        paidAmount: 12 * normalizedShare,
        role: 'نائب الكاتب العام',
      },
      {
        id: 7,
        fullName: 'إدريس بنيخلف',
        cin: 'C705662',
        address: 'دوار الخرابشة الأندلس عين الشقف مولاي يعقوب فاس',
        shares: 12,
        subscribedAmount: 12 * normalizedShare,
        paidAmount: 12 * normalizedShare,
        role: 'مستشار',
      },
      {
        id: 8,
        fullName: 'عبد القادر بنيخلف',
        cin: 'C221321',
        address: 'دوار الخرابشة الأندلس عين الشقف مولاي يعقوب فاس',
        shares: 12,
        subscribedAmount: 12 * normalizedShare,
        paidAmount: 12 * normalizedShare,
        role: 'مستشار',
      },
    ],
  };
}

function getNormalizedTemplateContext(input: CoopTemplateInput) {
  const sector = SECTOR_TEMPLATE_MAP[input.sectorPreset || 'poultry'] || SECTOR_TEMPLATE_MAP.poultry;
  const governanceType: CoopGovernanceType = input.governanceType === 'board' ? 'board' : 'manager';
  const isBoard = governanceType === 'board';
  const governance = GOVERNANCE_TEMPLATE_MAP[governanceType];

  const cleanCoopName = input.coopName.replace(/^تعاونية\s*:?\s*/, '').trim() || sector.draftDefaultCoopName;
  const fullCoopTitle = `تعاونية ${cleanCoopName}`;
  const totalShares = input.founders.reduce((acc, cur) => acc + (Number(cur.shares) || 0), 0);
  const totalCapital = input.founders.reduce((acc, cur) => acc + (Number(cur.subscribedAmount) || 0), 0);
  const totalPaidCapital = input.founders.reduce((acc, cur) => acc + (Number(cur.paidAmount) || 0), 0);
  const safeCertRef = escapeHtml((input.nameCertRef || '').trim());
  const certSubtitle = safeCertRef
    ? `<p style="font-size: 12px; color: #334155; margin: 4px 0 0 0;">رقم شهادة المصادقة على التسمية (ODCO): <strong>${safeCertRef}</strong></p>`
    : '';

  // Auto-resolve key board officers from founders list if not explicitly provided
  const treasurerFromList = input.founders.find(
    f => f.role.includes('أمين') && !f.role.includes('نائب')
  );
  const vicePresFromList = input.founders.find(f => f.role.includes('نائب الرئيس'));
  const secretaryFromList = input.founders.find(
    f => f.role.includes('كاتب') && !f.role.includes('نائب')
  );
  const secondFounderName =
    input.founders[1] && !input.founders[1].fullName.includes('[') && input.founders[1].fullName.trim()
      ? input.founders[1].fullName.trim()
      : '';

  const effectiveTreasurerName = (input.treasurerName || treasurerFromList?.fullName || '').trim();
  const effectiveTreasurerCin = (input.treasurerCin || treasurerFromList?.cin || '').trim();
  const effectiveVicePresidentName = (
    input.vicePresidentName ||
    vicePresFromList?.fullName ||
    ''
  ).trim();
  const effectiveSecretaryName =
    (input.sessionSecretary || '').trim() ||
    (isBoard ? secretaryFromList?.fullName.trim() : '') ||
    secondFounderName ||
    '........................';

  const execOrgan = isBoard ? 'مجلس الإدارة' : 'المسير';
  const execHead = isBoard ? 'رئيس مجلس الإدارة' : 'مسير التعاونية';
  const execHeadShort = isBoard ? 'رئيس التعاونية' : 'المسير';

  // المادة 50 من القانون 112.12 تشترط أن يكون عدد أعضاء مجلس الإدارة من 3 إلى 12 وقابلاً للقسمة على 3
  let boardMembers: FounderMemberItem[] = [];
  let advisorFounders: FounderMemberItem[] = [];
  if (isBoard) {
    const nonAdvisors = input.founders.filter(f => !f.role.includes('مستشار'));
    const advisors = input.founders.filter(f => f.role.includes('مستشار'));
    if (
      input.founders.length >= 3 &&
      input.founders.length <= 12 &&
      input.founders.length % 3 === 0
    ) {
      boardMembers = input.founders;
      advisorFounders = [];
    } else if (
      nonAdvisors.length >= 3 &&
      nonAdvisors.length <= 12 &&
      nonAdvisors.length % 3 === 0
    ) {
      boardMembers = nonAdvisors;
      advisorFounders = advisors;
    } else {
      const targetBoardCount = Math.max(
        3,
        Math.min(12, Math.floor(input.founders.length / 3) * 3)
      );
      boardMembers = input.founders.slice(0, targetBoardCount);
      advisorFounders = input.founders.slice(targetBoardCount);
    }
  }

  return {
    sector,
    governanceType,
    isBoard,
    governance,
    boardMembers,
    advisorFounders,
    cleanCoopName,
    fullCoopTitle,
    totalShares,
    totalCapital,
    totalPaidCapital,
    safeCertRef,
    certSubtitle,
    execOrgan,
    execHead,
    execHeadShort,
    eCleanCoopName: escapeHtml(cleanCoopName),
    eFullCoopTitle: escapeHtml(fullCoopTitle),
    eHqAddress: escapeHtml(input.headquartersAddress),
    eTerritorialScope: escapeHtml(input.territorialScope),
    eManagerName: escapeHtml(input.managerName),
    eManagerCin: escapeHtml(input.managerCin),
    eManagerMandate: escapeHtml(input.managerMandate),
    eTreasurerName: escapeHtml(effectiveTreasurerName),
    eTreasurerCin: escapeHtml(effectiveTreasurerCin),
    eVicePresidentName: escapeHtml(effectiveVicePresidentName),
    eEffectiveSecretary: escapeHtml(effectiveSecretaryName),
    eCityPlace: escapeHtml(input.cityPlace),
    eAssemblyDate: escapeHtml(input.assemblyDate),
    eAssemblyDay: escapeHtml(input.assemblyDay),
    eAssemblyStart: escapeHtml(input.assemblyTimeStart),
    eAssemblyEnd: escapeHtml(input.assemblyTimeEnd),
    hasTreasurer: Boolean(effectiveTreasurerName),
  };
}

function buildStatutsChapter5HTML(
  ctx: ReturnType<typeof getNormalizedTemplateContext>
): string {
  if (!ctx.isBoard) {
    return `
        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الخامس: التسيير والإدارة والرقابة</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 24 (طريقة التسيير وتعيين المسير الأول):</strong> طبقاً لمقتضيات المادة 47 من القانون رقم 112.12، يتولى تسيير التعاونية <strong>مسير واحد</strong> يعينه الجمع العام لمدة <strong>${ctx.eManagerMandate}</strong> قابلة للتجديد (على ألا تتجاوز كل مدة انتداب ثلاث سنوات). وبموجب هذا النظام الأساسي ومحضر الجمع العام التأسيسي، عُيّن مسيراً أولاً للتعاونية السيد <strong>${ctx.eManagerName}</strong>، الحامل للبطاقة الوطنية للتعريف رقم <strong>${ctx.eManagerCin}</strong>، الذي يصرح بقبول المهمة وخلوه من أي مانع قانوني.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 25 (صلاحيات المسير وحدودها):</strong> يتمتع المسير بكامل الصلاحيات القانونية والإدارية لإدارة شؤون التعاونية وتمثيلها، ولا سيما: (1) تمثيل التعاونية أمام المحاكم والإدارات العمومية والجماعات ومكتب تنمية التعاون والأغيار؛ (2) فتح وتشغيل وإغلاق الحسابات البنكية والبريدية وتوقيع الشيكات والتحويلات والأوراق التجارية باسم التعاونية؛ (3) إبرام عقود البيع والشراء والتوريد والشراكة وتوظيف المستخدمين؛ (4) إعداد الميزانية السنوية والقوائم التركيبية والتقريرين الأدبي والمالي ومسك السجلات الإلزامية. <strong>القيود:</strong> لا يجوز للمسير بيع أو رهن عقارات التعاونية أو الاقتراض بما يفوق السقف المحدد من الجمع العام أو منح كفالات إلا بإذن مسبق من الجمع العام.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 26 (واجبات المسير، مسؤوليته، المكافأة، والعزل):</strong> يلتزم المسير ببذل عناية الرجل المتبصر في تسيير التعاونية، ويُمنع عليه استغلال أموالها لأغراضه الشخصية أو إبرام اتفاقيات فيها تضارب مصالح دون موافقة الجمع العام، ويسأل مدنياً وجنائياً عن الأخطاء الجسيمة ومخالفات القانون أو النظام الأساسي. وتكون مهمة المسير مجانية مع حقه في استرجاع مصاريف التنقل والمهام المبررة، ما لم يقرر الجمع العام العادي تخصيص تعويض محدد له. ويمكن عزله في أي وقت بقرار معلل من الجمع العام العادي متى أخل بالتزاماته، كما يحق له الاستقالة بإشعار كتابي مسبق بـ 30 يوماً مع تقديم حساب التسيير.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 27 (لجنة الرقابة ومراقبة الحسابات):</strong> يحق للجمع العام العادي انتخاب لجنة للرقابة مكونة من ثلاثة (3) أعضاء من غير المسيرين للتحقق من الجرد والصندوق والسجلات ومراقبة التسيير وتقديم تقرير سنوي للجمع العام. وعند تجاوز التعاونية للسقف القانوني لرقم المعاملات المحدد تطبيقاً للمادة 72 من القانون رقم 112.12 (أو بقرار اختياري من الجمع العام)، يُعيَّن مراقب للحسابات وفق القوانين الجاري بها العمل.
        </p>`;
  }

  const boardListSummary = ctx.boardMembers
    .map(f => `<strong>${escapeHtml(f.role)}</strong>: ${escapeHtml(f.fullName)}`)
    .join('؛ ');
  const advisorsClause =
    ctx.advisorFounders.length > 0
      ? ` ويُواكب أشغال التعاونية بصفة استشارية وتقنية (خارج عضوية المتصرفين بمجلس الإدارة) كل من: ${ctx.advisorFounders
          .map(f => `<strong>${escapeHtml(f.fullName)}</strong> (${escapeHtml(f.role)})`)
          .join(' و')}.`
      : '';

  return `
        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الخامس: مجلس الإدارة، المكتب المسير، والرقابة</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 24 (تكوين مجلس الإدارة، انتخابه، ومدته، وتجديد ثلثه):</strong> طبقاً لمقتضيات المواد 48 إلى 51 من القانون رقم 112.12، يدير التعاونية <strong>مجلس إدارة</strong> يتكون من <strong>${ctx.boardMembers.length} أعضاء</strong> متصرفين (عدد محصور بين 3 و12 وقابل للقسمة على ثلاثة طبقاً للمادة 50) ينتخبهم الجمع العام العادي من بين الأعضاء الذاتيين لمدة <strong>${ctx.eManagerMandate}</strong>، على أن <strong>يتجدد ثلث (1/3) أعضاء مجلس الإدارة كل سنة</strong> (بالقرعة في السنتين الأوليين ثم بالأقدمية)، وتجوز إعادة انتخابهم بأغلبية ثلثي الأعضاء الحاضرين طبقاً للمادة 51. وبموجب محضر الجمع العام التأسيسي، يتكون أول مجلس إدارة من: ${boardListSummary}.${advisorsClause} وتكون مهام أعضاء مجلس الإدارة <strong>مجانية</strong> مع حق استرجاع مصاريف التنقل والمهام المبررة طبقاً للمادة 49 من القانون رقم 112.12.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 25 (تنظيم المكتب المسير، اجتماعات مجلس الإدارة، والنصاب):</strong> طبقاً للمواد 56 إلى 59 من القانون رقم 112.12، ينتخب مجلس الإدارة من بين أعضائه بالاقتراع السري رئيساً ونائباً له ويعين كاتباً (المادة 56)، كما ينظم مهام أمانة المال. يجتمع المجلس بدعوة من رئيسه (أو بطلب ثلث أعضائه) مرتين (2) في السنة على الأقل وكلما استلزمت مصلحة التعاونية ذلك (المادة 57). ولا تكون مداولاته صحيحة إلا بحضور <strong>نصف أعضائه على الأقل حضوراً فعلياً</strong>، وتصدر القرارات بالأغلبية المطلقة للأعضاء الحاضرين، وفي حالة التعادل يُرجّح جانب <strong>رئيس مجلس الإدارة</strong> (المادة 58). وتدون محاضر اجتماعاته في سجل خاص مرقم ومؤشر عليه لدى كتابة الضبط بالمحكمة الابتدائية يوقعه الرئيس والكاتب (المادة 59).
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 26 (صلاحيات مجلس الإدارة، الرئيس، أمين المال، والكاتب العام):</strong> طبقاً للمادتين 60 و61 من القانون رقم 112.12، يتمتع مجلس الإدارة بأوسع الصلاحيات لإدارة شؤون التعاونية في حدود غرضها الاجتماعي، مع حصر صلاحية بيع أو رهن العقارات أو الاقتراضات الكبرى في إذن مسبق من الجمع العام، وله تفويض بعض اختصاصاته أو تعيين مدير عند الاقتضاء (المواد 61–65). ويمارس أعضاء المكتب مهامهم كالتالي: (1) <strong>رئيس مجلس الإدارة</strong> (${ctx.eManagerName} — CIN: ${ctx.eManagerCin}): يمثل التعاونية قانونياً في جميع تصرفاتها أمام المحاكم والإدارات ومكتب تنمية التعاون والأغيار طبقاً للمادة 56، وينفذ مقررات المجلس، ويرأس الجموع العامة، وينوب عنه <strong>نائب الرئيس</strong>${ctx.eVicePresidentName ? ` (${ctx.eVicePresidentName})` : ''} عند غيابه أو تعذر حضوره؛ (2) <strong>أمين المال</strong>${ctx.hasTreasurer ? ` (${ctx.eTreasurerName})` : ''} ونائبه: يتولى حفظ الصندوق والدفاتر المحاسبية وتحصيل الحصص والمداخيل، و<strong>يشترك مع الرئيس في التوقيع البنكي</strong> على فتح وتشغيل الحسابات البنكية والشيكات والتحويلات المالية باسم التعاونية بتفويض من المجلس والجمع العام؛ (3) <strong>الكاتب العام</strong> ونائبه: يحرر محاضر الاجتماعات ويمسك سجل الأعضاء والمراسلات؛ (4) <strong>المستشار(ون)</strong>: يواكبون التأطير التقني وتوجيه مشاريع تربية المواشي.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 27 (العزل، الشغور، المسؤولية، لجنة الرقابة، ومراقب الحسابات):</strong> طبقاً للمواد 52 إلى 55 من القانون رقم 112.12، يعزل الجمع العام العادي أعضاء مجلس الإدارة في أي وقت (المادة 52)، وللمجلس عند الشغور تعيين خلف مؤقت يعرض على أقرب جمع عام عادي (المادة 53). ويُسأل المتصرفون فردياً أو تضامنياً عن أخطاء التسيير ومخالفة القانون والنظام الأساسي (المادة 54)، ويُمنع عليهم الاقتراض من التعاونية أو الاستفادة من كفالتها وتخضع الاتفاقيات معهم لإذن المجلس المسبق (المادة 55). كما يحق للجمع العام انتخاب <strong>لجنة للرقابة</strong> من ثلاثة (3) أعضاء خارج مجلس الإدارة، ويُعيَّن <strong>مراقب للحسابات</strong> وجوباً متى فاق رقم المعاملات السنوي <strong>عشرة (10) ملايين درهم</strong> خلال سنتين محاسبيتين متتاليتين طبقاً للمادة 72 من القانون رقم 112.12.
        </p>`;
}

/**
 * الوثيقة 1: محضر الجمع العام التأسيسي
 */
export function buildCoopDoc1HTML(input: CoopTemplateInput): string {
  const ctx = getNormalizedTemplateContext(input);

  const foundersTableRows = input.founders
    .map(
      (f, idx) => `
      <tr>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${idx + 1}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-weight: bold;">${escapeHtml(f.fullName)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.cin)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.role)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.shares)}</td>
        <td style="border: 1px solid #475569; padding: 6px; width: 130px;"></td>
      </tr>
    `
    )
    .join('');

  const agendaItems34 = ctx.isBoard
    ? `
          <li>انتخاب أعضاء <strong>مجلس الإدارة</strong> وتشكيل المكتب المسير (الرئيس ونائبه، أمين المال ونائبه، الكاتب العام ونائبه، والمستشار) وتحديد مدة الانتداب والصلاحيات طبقاً للمواد 48 إلى 65 من القانون رقم 112.12.</li>
          <li>تفويض رئيس مجلس الإدارة وأمين المال لإيداع الأموال في الحساب البنكي المجمد داخل أجل 5 أيام (المادة 8) وتفويض الرئيس لإتمام إجراءات الإيداع والتسجيل بالسجل المحلي للتعاونيات (المادة 9).</li>`
    : `
          <li>تعيين مسير التعاونية وتحديد مدة انتدابه وصلاحياته الإدارية والمالية والبنكية طبقاً للمادة 47 من القانون رقم 112.12.</li>
          <li>تفويض المسير لإيداع الأموال في الحساب البنكي المجمد داخل أجل 5 أيام (المادة 8) وإتمام إجراءات الإيداع والتسجيل بالسجل المحلي للتعاونيات (المادة 9).</li>`;

  const boardDistributionInline = ctx.boardMembers
    .map(f => `<strong>${escapeHtml(f.role)}</strong>: ${escapeHtml(f.fullName)}`)
    .join(' — ');
  const doc1AdvisorsSentence =
    ctx.advisorFounders.length > 0
      ? ` مع تكليف العضوين المؤسسين ${ctx.advisorFounders
          .map(f => `<strong>${escapeHtml(f.fullName)}</strong>`)
          .join(' و')} بمهام <strong>مستشارين تقنيين مرافقين</strong> (خارج عضوية المتصرفين بالمجلس لضمان مطابقة العدد للمادة 50).`
      : '';

  const bankAuthorityClause = ctx.hasTreasurer
    ? `كما يُخوّل <strong>التوقيع البنكي المشترك</strong> بين رئيس مجلس الإدارة السيد <strong>${ctx.eManagerName}</strong> وأمين المال السيد <strong>${ctx.eTreasurerName}</strong>${ctx.eTreasurerCin ? ` (CIN: <strong>${ctx.eTreasurerCin}</strong>)` : ''} لفتح وتشغيل وإغلاق الحسابات البنكية والبريدية وتوقيع الشيكات والتحويلات المالية باسم التعاونية.`
    : `مع تخويل الرئيس فتح وتشغيل وإغلاق الحسابات البنكية والبريدية وتوقيع الشيكات والتحويلات المالية باسم التعاونية.`;

  const decisions34 = ctx.isBoard
    ? `
          <li><strong>القرار الثالث (انتخاب مجلس الإدارة وتشكيل المكتب المسير وتحديد الصلاحيات):</strong> انتخاب <strong>${ctx.boardMembers.length} أعضاء متصرفين</strong> بمجلس الإدارة (من أصل ${input.founders.length} مؤسسين — عدد قابل للقسمة على ثلاثة طبقاً للمادة 50 من القانون رقم 112.12) لمدة <strong>${ctx.eManagerMandate}</strong> مع مراعاة تجديد الثلث سنوياً طبقاً للمادة 51، والمصادقة بالإجماع على توزيع المهام على النحو التالي: ${boardDistributionInline}.${doc1AdvisorsSentence} وبناءً عليه، يُخوّل رئيس مجلس الإدارة السيد <strong>${ctx.eManagerName}</strong> (CIN: <strong>${ctx.eManagerCin}</strong>) كافة الصلاحيات القانونية والإدارية لتمثيل التعاونية أمام المحاكم والإدارات والأغيار طبقاً للمادة 56 وتنفيذ مقررات المجلس (وينوب عنه نائبه${ctx.eVicePresidentName ? ` السيد <strong>${ctx.eVicePresidentName}</strong>` : ''} عند الغياب). ${bankAuthorityClause} وقد صرح جميع الأعضاء المنتخبين بقبول مهامهم وبخلوهم من أي مانع قانوني.</li>
          <li><strong>القرار الرابع (التجميد البنكي وإجراءات التسجيل والإيداع القانوني):</strong> تفويض رئيس التعاونية السيد <strong>${ctx.eManagerName}</strong>${ctx.hasTreasurer ? ` وأمين المال السيد <strong>${ctx.eTreasurerName}</strong>` : ''} لإيداع المبلغ المحرر (<strong>${escapeHtml(ctx.totalPaidCapital)} درهم</strong>) في <strong>حساب بنكي مجمد</strong> باسم التعاونية في طور التأسيس داخل أجل لا يتعدى <strong>خمسة (5) أيام</strong> من تاريخ تلقي الأموال طبقاً للمادة 8 من القانون 112.12 واستلام شهادة التجميد؛ وتفويض رئيس التعاونية لإيداع ملف التأسيس لدى السلطة المحلية المختصة، وتقييد التعاونية في <strong>السجل المحلي للتعاونيات</strong> بكتابة الضبط بالمحكمة الابتدائية المختصة طبقاً للمادة 9 من القانون 112.12، وإشعار مكتب تنمية التعاون والمصالح المختصة.</li>`
    : `
          <li><strong>القرار الثالث (تعيين المسير وصلاحياته البنكية والإدارية):</strong> تعيين السيد <strong>${ctx.eManagerName}</strong>، الحامل للبطاقة الوطنية للتعريف رقم <strong>${ctx.eManagerCin}</strong>، مسيراً وحيداً للتعاونية لمدة <strong>${ctx.eManagerMandate}</strong> قابلة للتجديد طبقاً للمادة 47 من القانون رقم 112.12، مع تخويله كافة الصلاحيات القانونية والإدارية لإدارة شؤون التعاونية وتمثيلها أمام المحاكم والإدارات والأغيار، و<strong>فتح وتشغيل وإغلاق الحسابات البنكية والبريدية وتوقيع الشيكات والتحويلات المالية والأوراق التجارية بمفرده باسم التعاونية</strong>. وقد صرح المعني بالأمر بقبول هذه المهمة وبخلوه من أي مانع قانوني.</li>
          <li><strong>القرار الرابع (التجميد البنكي وإجراءات التسجيل والإيداع القانوني):</strong> تفويض مسير التعاونية السيد <strong>${ctx.eManagerName}</strong> للقيام بجميع الإجراءات القانونية والإدارية، لا سيما: إيداع المبلغ المحرر (<strong>${escapeHtml(ctx.totalPaidCapital)} درهم</strong>) في <strong>حساب بنكي مجمد</strong> باسم التعاونية في طور التأسيس داخل أجل لا يتعدى <strong>خمسة (5) أيام</strong> من تاريخ تلقي الأموال طبقاً للمادة 8 من القانون 112.12 واستلام شهادة التجميد؛ وإيداع ملف التأسيس لدى السلطة المحلية المختصة؛ وتقييد التعاونية في <strong>السجل المحلي للتعاونيات</strong> بكتابة الضبط بالمحكمة الابتدائية المختصة طبقاً للمادة 9 من القانون 112.12، وإشعار مكتب تنمية التعاون والمصالح المختصة.</li>`;

  const presSignLabel = ctx.isBoard
    ? 'إمضاء رئيس الجلسة ورئيس التعاونية (مصادق عليه)'
    : 'إمضاء رئيس الجلسة / المسير';

  return `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 1.65; color: #0f172a; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 18px;">
          <p style="font-size: 13px; color: #475569; margin: 0;">المملكة المغربية — ملف تأسيس تعاونية وفق القانون رقم 112.12 (الظهير الشريف رقم 1.14.189)</p>
          <h1 style="font-size: 22px; font-weight: 800; color: #1e3a8a; margin: 8px 0 4px 0;">محضر الجمع العام التأسيسي</h1>
          <p style="font-size: 16px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${ctx.eCleanCoopName}</p>
          <p style="font-size: 12.5px; color: #334155; font-weight: bold; margin: 4px 0 0 0;">النشاط: ${ctx.sector.shortActivity}</p>
          ${ctx.certSubtitle}
        </div>

        <p style="text-align: justify; font-size: 13.5px; margin-bottom: 10px;">
          في يوم <strong>${ctx.eAssemblyDay} ${ctx.eAssemblyDate}</strong> على الساعة <strong>${ctx.eAssemblyStart}</strong>، انعقد بمقر <strong>${ctx.eHqAddress}</strong>، الجمع العام التأسيسي لـ <strong>${ctx.eFullCoopTitle}</strong> (في طور التأسيس)، وذلك طبقاً لمقتضيات القانون رقم 112.12 المتعلق بالتعاونيات ونصوصه التطبيقية.
        </p>
        <p style="text-align: justify; font-size: 13.5px; margin-bottom: 14px;">
          حضر هذا الاجتماع كافة الأعضاء المؤسسين البالغ عددهم <strong>${input.founders.length}</strong> أعضاء والمبينة أسماؤهم وتوقيعاتهم في الجدول المرفق أسفله. وبعد التحقق من استيفاء النصاب القانوني، تَرَأَس الجلسة السيد <strong>${ctx.eManagerName}</strong> (CIN: <strong>${ctx.eManagerCin}</strong>) وتولى كتابة محضرها السيد(ة) <strong>${ctx.eEffectiveSecretary}</strong>.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-right: 4px solid #1e3a8a; padding-right: 8px; margin: 16px 0 8px 0;">جدول الأعمال:</h3>
        <ol style="font-size: 13.5px; margin: 0 22px 14px 0; padding: 0; line-height: 1.75;">
          <li>قراءة ومناقشة مشروع النظام الأساسي للتعاونية (8 أبواب، 35 مادة) والمصادقة عليه وتحديد الصنف والغرض والمقر والدائرة الترابية والمدة.</li>
          <li>المصادقة على الاكتتاب الكامل في رأس المال ولائحة الأعضاء المؤسسين المكتتبين والمبلغ المحرر، والتصريح بشأن الحصص العينية.</li>
          ${agendaItems34}
        </ol>

        <h3 style="font-size: 15px; color: #1e3a8a; border-right: 4px solid #1e3a8a; padding-right: 8px; margin: 16px 0 8px 0;">وقائع الجمع العام والقرارات المتخذة:</h3>
        <p style="text-align: justify; font-size: 13.5px; margin-bottom: 8px;">
          بعد افتتاح الجلسة ومناقشة كافة النقط المدرجة بجدول الأعمال، اتخذ الجمع العام التأسيسي بالإجماع القرارات التالية:
        </p>
        <ul style="font-size: 13.5px; margin: 0 22px 14px 0; padding: 0; line-height: 1.8;">
          <li><strong>القرار الأول (المصادقة على التأسيس والنظام الأساسي):</strong> تمت تلاوة مشروع النظام الأساسي لـ <strong>${ctx.eFullCoopTitle}</strong> المتكون من <strong>8 أبواب و35 مادة</strong> بنداً بنداً والمصادقة عليه بالإجماع دون تحفظ وفق مقتضيات القانون رقم 112.12${ctx.safeCertRef ? `، وبناءً على شهادة التسمية الصادرة عن مكتب تنمية التعاون رقم (<strong>${ctx.safeCertRef}</strong>)` : ''}، كتعاونية فلاحية تجمع بين تسويق المنتوجات وتقديم الخدمات وفق المادة 1 (${ctx.sector.doc1SummaryClause})، ومدتها <strong>99 سنة</strong>، ومقرها الاجتماعي بـ <strong>${ctx.eHqAddress}</strong>، ودائرتها الترابية في: <strong>${ctx.eTerritorialScope}</strong>.</li>
          <li><strong>القرار الثاني (رأس المال، الاكتتاب الكامل، والحصص العينية):</strong> المصادقة على لائحة الأعضاء المؤسسين البالغ عددهم <strong>${input.founders.length}</strong> والمكتتبين في <strong>كامل</strong> رأس المال المبدئي القابل للتغيير والمحدد في مبلغ <strong>${escapeHtml(ctx.totalCapital)} درهم</strong>، والمقسم إلى <strong>${escapeHtml(ctx.totalShares)} حصة</strong> اجتماعية اسمية بقيمة <strong>${escapeHtml(input.shareValue)} درهم</strong> لكل حصة. مع تسجيل تحرير مبلغ <strong>${escapeHtml(ctx.totalPaidCapital)} درهم</strong> عند التأسيس (بما لا يقل عن الربع 25% لكل عضو طبقاً للمادة 26) والتزام الأعضاء بتحرير الباقي داخل أجل أقصاه 3 سنوات، والتصريح بعدم تقديم أي <strong>حصص عينية</strong> عند التأسيس طبقاً للمادة 27 من القانون رقم 112.12.</li>
          ${decisions34}
        </ul>

        <p style="font-size: 13.5px; margin-top: 10px;">وإذ لم تبق أي نقطة أخرى في جدول الأعمال، رُفِعَت الجلسة على الساعة <strong>${ctx.eAssemblyEnd}</strong> من نفس اليوم، وحُرّر هذا المحضر ليدلى به عند الاقتضاء.</p>

        <h3 style="font-size: 15px; color: #1e3a8a; margin: 18px 0 8px 0;">توقيعات الأعضاء المؤسسين الحاضرين:</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 18px;">
          <thead>
            <tr style="background-color: #1e3a8a; color: white;">
              <th style="border: 1px solid #475569; padding: 6px; width: 35px;">ر.ت</th>
              <th style="border: 1px solid #475569; padding: 6px;">الاسم الكامل</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 105px;">رقم البطاقة (CIN)</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 115px;">الصفة</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 55px;">الحصص</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 125px;">التوقيع</th>
            </tr>
          </thead>
          <tbody>
            ${foundersTableRows}
          </tbody>
        </table>

        <p style="font-size: 13.5px; font-weight: bold; margin: 14px 0 10px 0;">حرر بـ ${ctx.eCityPlace} في ${ctx.eAssemblyDate}</p>
        <div style="margin-top: 10px; display: flex; justify-content: space-between; gap: 20px; font-size: 13.5px; font-weight: bold;">
          <div style="text-align: center; width: 45%;">
            <p style="margin: 0 0 32px 0;">${presSignLabel}</p>
            <p style="margin: 0; font-weight: normal;">السيد: ${ctx.eManagerName}</p>
          </div>
          <div style="text-align: center; width: 45%;">
            <p style="margin: 0 0 32px 0;">إمضاء كاتب الجلسة</p>
            <p style="margin: 0; font-weight: normal;">السيد(ة): ${ctx.eEffectiveSecretary}</p>
          </div>
        </div>
      </div>
    `;
}

/**
 * الوثيقة 2: النظام الأساسي الكامل (8 أبواب، 35 مادة)
 */
export function buildCoopDoc2HTML(input: CoopTemplateInput): string {
  const ctx = getNormalizedTemplateContext(input);
  const certSnippet = ctx.safeCertRef
    ? `، والمصادق على تسميتها بموجب شهادة التسمية الصادرة عن مكتب تنمية التعاون تحت رقم (<strong>${ctx.safeCertRef}</strong>)`
    : '';

  const foundersSignatures = input.founders
    .map(
      (f, idx) => `
      <tr>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${idx + 1}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-weight: bold;">${escapeHtml(f.fullName)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.cin)}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-size: 12px;">${escapeHtml(f.address)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.shares)}</td>
        <td style="border: 1px solid #475569; padding: 6px; width: 120px;"></td>
      </tr>
    `
    )
    .join('');

  return `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 1.65; color: #0f172a; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 14px; margin-bottom: 18px;">
          <p style="font-size: 13px; color: #475569; margin: 0;">المملكة المغربية — وفق مقتضيات القانون رقم 112.12 المتعلق بالتعاونيات (الظهير الشريف رقم 1.14.189)</p>
          <h1 style="font-size: 22px; font-weight: 800; color: #1e3a8a; margin: 8px 0 4px 0;">النظام الأساسي للتعاونية</h1>
          <p style="font-size: 16px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${ctx.eCleanCoopName}</p>
          <p style="font-size: 12.5px; color: #334155; font-weight: bold; margin: 4px 0 0 0;">النشاط: ${ctx.sector.shortActivity}</p>
          ${ctx.certSubtitle}
        </div>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الأول: التأسيس، التسمية، الصنف، المقر، الدائرة الترابية، المدة، والغرض</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 1 (التأسيس والتسمية):</strong> تؤسس بين الأعضاء المؤسسين الموقعة أسماؤهم والمبينة هوياتهم الكاملة وأرقام بطائقهم الوطنية وعناوينهم الشخصية في الجدول المرفق بآخر هذا النظام الأساسي، وبين كل من سينخرط فيها لاحقاً، تعاونية خاضعة لمقتضيات القانون رقم 112.12 المتعلق بالتعاونيات، تحمل تسمية: <strong>${ctx.eFullCoopTitle}</strong>${certSnippet}.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 2 (الصنف القانوني والمبادئ التعاونية):</strong> تكتسي التعاونية الصبغة الفلاحية وتندرج ضمن التعاونيات التي تجمع بين تثمين وتسويق منتجات أعضائها وتزويدهم بعوامل الإنتاج والخدمات الفلاحية طبقاً للمادة 1 من القانون رقم 112.12. وتزاول نشاطها وفق المبادئ التعاونية العالمية، لا سيما: العضوية الاختيارية والمفتوحة، التسيير الديمقراطي (صوت واحد لكل عضو)، المساهمة الاقتصادية للأعضاء، الاستقلال الذاتي، التربية والتكوين، التعاون بين التعاونيات، والالتزام نحو التنمية المحلية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 3 (المقر الاجتماعي والدائرة الترابية):</strong> يحدد المقر الاجتماعي للتعاونية بـ: <strong>${ctx.eHqAddress}</strong>، وتمتد دائرتها الترابية إلى: <strong>${ctx.eTerritorialScope}</strong>. ويمكن نقل المقر داخل الدائرة الترابية بقرار معلل من ${ctx.execOrgan} بعد إشعار الأعضاء، أما نقله إلى خارج الدائرة الترابية فلا يتم إلا بقرار من الجمع العام غير العادي وتعديل هذا النظام الأساسي.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 4 (المدة):</strong> حددت مدة التعاونية في <strong>99 سنة</strong> تبتدئ من تاريخ تقييدها في السجل المحلي للتعاونيات لدى كتابة الضبط بالمحكمة الابتدائية المختصة، ما لم يتم حلها قبل الأوان أو تمديدها وفق المقتضيات القانونية والنظامية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 5 (الغرض والأنشطة):</strong> تهدف التعاونية إلى تحسين الوضعية الاقتصادية والاجتماعية لأعضائها وتطوير قدراتهم الإنتاجية والتسويقية عبر مزاولة الأنشطة الفلاحية التالية:
        </p>
        <ul style="font-size: 13px; margin: 4px 22px 10px 0; padding: 0; line-height: 1.7;">
          <li><strong>الغرض الرئيسي:</strong> ${ctx.sector.statutsMainPurpose}</li>
          <li><strong>الأنشطة الموازية والتكميلية:</strong> ${ctx.sector.statutsSecondaryPurpose}</li>
          <li>تسويق المنتوجات الفلاحية الخام أو المحولة للأعضاء، وتنظيم دورات للتكوين والتأطير التقني لفائدتهم، وإبرام شراكات التمويل والدعم مع المؤسسات العمومية والخاصة.</li>
          <li>القيام بجميع العمليات التجارية والصناعية والمالية والعقارية المرتبطة بصورة مباشرة أو غير مباشرة بتحقيق غرضها الاجتماعي، مع إمكانية التعامل مع الأغيار في حدود المسموح به قانوناً وبما يخدم مصلحة الأعضاء.</li>
        </ul>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الثاني: رأس المال القابل للتغيير والحصص الاجتماعية</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 6 (رأس المال المبدئي وقابليته للتغيير):</strong> يحدد رأس المال المكتتب به عند التأسيس في مبلغ <strong>${escapeHtml(ctx.totalCapital)} درهم</strong>، مقسم إلى <strong>${escapeHtml(ctx.totalShares)} حصة</strong> اجتماعية اسمية، قيمة كل حصة <strong>${escapeHtml(input.shareValue)} درهم</strong> (بقيمة لا تقل عن 100 درهم للحصة الواحدة ومساهمة لا تقل عن 65% للأشخاص الذاتيين طبقاً للمادة 26). ويُعد رأس مال التعاونية <strong>قابلاً للتغيير</strong>؛ إذ تجوز الزيادة فيه بانضمام أعضاء جدد أو باكتتاب حصص إضافية، كما يجوز تخفيضه نتيجة استرجاع الحصص بسبب الانسحاب أو الفصل أو الوفاة، شريطة ألا يقل بأي حال عن الحد الأدنى القانوني المحدد في <strong>1000 درهم</strong>، وألا ينزل عن ثلاثة أرباع (3/4) أعلى مبلغ بلغه رأس المال منذ التأسيس إلا بقرار استثنائي من الجمع العام غير العادي طبقاً للمادة 26 من القانون رقم 112.12.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 7 (الاكتتاب وتحرير الحصص):</strong> يلتزم كل عضو بالاكتتاب في <strong>حصة اجتماعية واحدة (${escapeHtml(input.shareValue)} درهم) على الأقل</strong> عند التأسيس أو الانخراط. وتُحرر الحصص النقدية بنسبة <strong>ربع قيمتها (25%) على الأقل</strong> عند الاكتتاب، على أن يتم تحرير الباقي بدفعة واحدة أو على دفعات داخل أجل أقصاه <strong>ثلاث (3) سنوات</strong> من تاريخ التقييد بالسجل المحلي أو تاريخ القبول، بناءً على طلب ${ctx.execOrgan}.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 8 (الحصص العينية ومكافأة رأس المال):</strong> يصرح الأعضاء المؤسسون أنه <strong>لم تُقدَّم أي حصص عينية</strong> عند التأسيس؛ وفي حال تقديم حصص عينية لاحقاً (عقارات أو تجهيزات أو منقولات)، يتم وصفها وتقييمها وجوباً وفق مسطرة التقييم المنصوص عليها في القانون رقم 112.12 ومصادقة الجمع العام غير العادي. ولا تمنح أي فائدة قارة على الحصص الاجتماعية ما لم يقرر الجمع العام العادي تخصيص مكافأة محدودة للحصص المحررة بالكامل ضمن السقف القانوني المسموح به.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 9 (طبيعة الحصص وشروط تفويتها):</strong> تكون الحصص الاجتماعية اسمية وغير قابلة للتجزئة ولا للتداول في السوق، وتُقيد ببياناتها في سجل الأعضاء بمقر التعاونية. ولا يجوز تفويتها أو التنازل عنها لأي عضو آخر أو للغير المستوفي لشروط الانخراط إلا بعد موافقة ${ctx.execOrgan} ومصادقة الجمع العام، وبالقيمة الاسمية للحصة دون أي مضاربة.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 10 (نطاق مسؤولية الأعضاء):</strong> تتحدد مسؤولية كل عضو عن ديون التعاونية والتزاماتها في حدود <strong>قيمة الحصص الاجتماعية التي اكتتب بها</strong>، وذلك طبقاً لأحكام المادة 31 من القانون رقم 112.12، ولا يُسأل العضو في ذمته المالية الخاصة خارج حدود اكتتابه.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الثالث: العضوية — القبول، الحقوق، الالتزامات، والجزاءات، والانسحاب</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 11 (شروط الانخراط والقبول):</strong> يقبل عضواً في التعاونية كل شخص ذاتي راشد متمتع بالأهلية المدنية، أو شخص اعتباري تتوفر فيه الشروط القانونية، يمارس نشاطاً يدخل في غرض التعاونية أو له مصلحة مباشرة في الاستفادة من خدماتها داخل الدائرة الترابية، ولا ينتمي لتعاونية منافسة في نفس الغرض. يُودَع طلب الانخراط كتابةً لدى ${ctx.execOrgan} الذي يبت فيه مؤقتاً ويعرضه على أقرب جمع عام عادي للمصادقة النهائية بالأغلبية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 12 (حقوق الأعضاء):</strong> يتمتع كل عضو مقيد بسجل التعاونية بالحقوق التالية: (1) الاستفادة على قدم المساواة من خدمات التعاونية وتجهيزاتها وتسويق منتجاته عبرها؛ (2) حضور الجموع العامة والمشاركة في المداولات والتصويت والترشح لمهام التسيير والرقابة بصوت واحد؛ (3) الاطلاع بمقر التعاونية، خلال الخمسة عشر (15) يوماً السابقة لانعقاد الجمع العام العادي، على سجل الأعضاء والقوائم التركيبية السنوية وتقارير ${ctx.execOrgan} ولجنة الرقابة ومشاريع القرارات؛ (4) استلام نصيبه من الراجع التعاوني عند تحقيقه.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 13 (التزامات الأعضاء وتعهداتهم):</strong> يلتزم كل عضو تجاه التعاونية بما يلي: (1) احترام النظام الأساسي والنظام الداخلي وقرارات الجمع العام؛ (2) الوفاء بالتعهدات المكتتبة عند الانخراط، لا سيما تسليم حصة الإنتاج المتفق عليها أو التزود عبر التعاونية والتقيد بالضوابط التقنية والصحية والبيطرية ${ctx.sector.statutsTechRulesPhrase}؛ (3) تحرير باقي قيمة الحصص داخل الآجال القانونية؛ (4) المحافظة على ممتلكات التعاونية وتجهيزاتها والامتناع عن أي منافسة غير مشروعة أو إفشاء للأسرار المهنية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 14 (الجزاءات المترتبة عن الإخلال بالالتزامات):</strong> في حالة إخلال العضو بالتزاماته أو تعهداته، تطبق في حقه الجزاءات التدرجية التالية: (1) <strong>الإنذار الكتابي</strong> يوجهه ${ctx.execOrgan} مع تحديد أجل لتصحيح الوضعية؛ (2) <strong>تعليق الاستفادة مؤقتاً أو تطبيق الغرامة التعاقدية</strong> المنصوص عليها في النظام الداخلي في حال الإخلال بتعهدات التوريد أو التأخر غير المبرر؛ (3) <strong>الإقالة والفصل النهائي</strong> بقرار معلل من الجمع العام في حالة التكرار أو المخالفة الجسيمة، بعد استدعاء المعني وتمكينه من تقديم دفاعه.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 15 (الانسحاب الاختياري):</strong> يحق لكل عضو الانسحاب من التعاونية بتوجيه إشعار كتابي إلى ${ctx.execHead} بواسطة رسالة مضمونة مع الإشعار بالتوصل أو مقابل وصل إيداع، وذلك قبل اختتام السنة المالية بشهرين على الأقل، مع التزامه بإتمام تعهداته الجارية تجاه التعاونية إلى نهاية السنة المالية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 16 (الفصل، فقدان الأهلية، والوفاة):</strong> يفصل العضو بقرار معلل من الجمع العام متى فقد أحد شروط الانخراط، أو توقف دون مبرر مقبول عن التعامل مع التعاونية لمدة سنتين متتاليتين، أو ارتكب فعلاً يضر بسمعتها وأموالها. وفي حالة الوفاة أو فقدان الأهلية، تنتقل الحقوق المالية للحصص إلى الورثة أو الممثل القانوني، ويجوز لأحد الورثة المستوفي لشروط العضوية طلب الحلول محل مورثه بعد موافقة ${ctx.execOrgan} ومصادقة الجمع العام.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 17 (مسطرة استرجاع الحصص عند انتهاء العضوية):</strong> يسترد العضو المنسحب أو المفصول أو ورثة المتوفى قيمة حصصه المحررة فعلياً، مخصوماً منها عند الاقتضاء نصيبه النسبي من الخسائر المسجلة في ختام السنة المالية التي تم فيها الخروج، وذلك داخل أجل أقصاه <strong>سنة واحدة</strong> من تاريخ مصادقة الجمع العام على حسابات تلك السنة، وبشرط عدم المساس بالحد الأدنى القانوني لرأس المال. وتسقط بالتقادم المبالغ غير المطالب بها بعد مضي خمس (5) سنوات.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الرابع: الجموع العامة</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 18 (تكوين الجمع العام والتصويت والوكالة):</strong> يتكون الجمع العام من جميع الأعضاء المقيدين بسجل التعاونية إلى غاية تاريخ الاستدعاء، وهو أعلى هيئة تقريرية فيها. ولكل عضو <strong>صوت واحد</strong> مهما كان عدد حصصه. ويجوز للعضو الغائب لعذر مقبول أن يوكل كتابةً عضواً آخر لتمثيله والتصويت نيابةً عنه، شريطة ألا يحمل العضو الوكيل أكثر من <strong>وكالة واحدة</strong> في الاجتماع نفسه.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 19 (الاستدعاء وجدول الأعمال):</strong> توجه الدعوة إلى انعقاد الجمع العام من طرف ${ctx.execOrgan} (أو بطلب كتابي من ثلث الأعضاء عند امتناعه أو شغور منصبه) بواسطة رسالة مضمونة أو إشعار كتابي مقابل توقيع بالاستلام، قبل تاريخ الاجتماع بـ <strong>15 يوماً على الأقل</strong>، متضمنةً التاريخ والساعة والمكان وجدول الأعمال الدقيق.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 20 (الجمع العام العادي واختصاصاته):</strong> طبقاً للمادة 41 من القانون رقم 112.12، ينعقد الجمع العام العادي وجوباً مرة في السنة على الأقل خلال الستة أشهر الموالية لاختتام السنة المالية. ويختص بالنظر والمصادقة على التقريرين الأدبي والمالي والحسابات السنوية، وإبراء ذمة ${ctx.execOrgan}، وتوزيع الفائض الصافي أو تغطية العجز، وانتخاب أو عزل ${ctx.execOrgan} وتحديد تعويضاته القانونية إن أُقرت، والمصادقة على قبول الأعضاء وفصلهم والنظام الداخلي، وكل القرارات غير الماسة بتعديل النظام الأساسي.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 21 (نصاب وأغلبية الجمع العام العادي):</strong> طبقاً للمادة 43 من القانون رقم 112.12، يصح انعقاد الجمع العام العادي: (1) في <strong>الدعوة الأولى</strong> بحضور أو تمثيل <strong>نصف الأعضاء (1/2)</strong> على الأقل؛ (2) في <strong>الدعوة الثانية</strong> (داخل أجل لا يقل عن 10 أيام عند تعذر النصاب الأول) بحضور أو تمثيل <strong>ربع الأعضاء (1/4)</strong> على الأقل؛ (3) في <strong>الدعوة الثالثة</strong> بحضور <strong>عُشر الأعضاء (1/10)</strong> على الأقل شريطة ألا يقل العدد عن <strong>عضوين اثنين</strong> متى كان عدد الأعضاء يساوي أو يقل عن عشرين (20) عضواً. وتصدر القرارات بالأغلبية المطلقة للأصوات المعبر عنها، وفي حال تعادل الأصوات يرجح صوت رئيس الجلسة.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 22 (الجمع العام غير العادي، نصابه، وأغلبيته):</strong> يختص الجمع العام غير العادي طبقاً للمادة 42 من القانون رقم 112.12 حصراً بتعديل النظام الأساسي، أو الانضمام لاتحاد تعاونيات، أو الاندماج أو الانفصال أو التحويل، أو تمديد مدة التعاونية أو حلها المسبق، أو تقييم الحصص العينية. وطبقاً للمادة 43 يصح نصابه في <strong>الدعوة الأولى</strong> بحضور <strong>ثلاثة أرباع (3/4)</strong> الأعضاء على الأقل، وفي <strong>الدعوة الثانية</strong> بـ<strong>النصف (1/2)</strong> على الأقل، وفي <strong>الدعوة الثالثة</strong> بـ<strong>العُشر (1/10)</strong> على ألا يقل عن <strong>عضوين</strong> متى بلغ عدد الأعضاء 20 عضواً فأقل. وتتخذ قراراته وجوباً بأغلبية <strong>ثلثي (2/3)</strong> الأصوات المعبر عنها.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 23 (تسيير الجلسة ومحاضر المداولات):</strong> يرأس الجمع العام ${ctx.execHead} أو عضو ينتخبه الجمع عند الاقتضاء، ويساعده كاتب للجلسة، مع توقيع ورقة حضور الأعضاء الحاضرين والممثلين. وتدون جميع المداولات والقرارات في سجل خاص لمحاضر الجموع العامة مرقم ومؤشر عليه لدى كتابة الضبط بالمحكمة الابتدائية، يوقعه رئيس الجلسة والكاتب.
        </p>

        ${buildStatutsChapter5HTML(ctx)}

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب السادس: السنة المالية، المحاسبة، توزيع الفائض، والعجز</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 28 (السنة المالية والسجلات الإلزامية):</strong> تبتدئ السنة المالية في <strong>فاتح يناير</strong> وتنتهي في <strong>31 دجنبر</strong> من كل سنة؛ واستثناءً تبتدئ السنة الأولى من تاريخ التقييد بالسجل المحلي للتعاونيات وتنتهي في 31 دجنبر من نفس السنة. وتُمسك وجوباً بمقر التعاونية السجلات القانونية المرقمة والمؤشر عليها طبقاً للقانون 112.12 والمخطط المحاسبي التعاوني، خاصة سجل الأعضاء وسجل محاضر الجموع العامة والدفاتر المحاسبية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 29 (توزيع الفائض السنوي الصافي):</strong> بعد خصم جميع التكاليف والاستهلاكات والمؤونات، يوزع الفائض السنوي الصافي طبقاً للمادة 69 من القانون رقم 112.12 على الترتيب التالي: (1) اقتطاع <strong>10% على الأقل</strong> لتكوين <strong>الاحتياطي القانوني</strong> إلى أن يعادل مبلغ رأس مال التعاونية؛ (2) تخصيص ما يقرره الجمع العام لاحتياطيات اختيارية أو صندوق التكوين والدعم الاجتماعي أو مكافأة محدودة للحصص المحررة إن تم اعتمادها؛ (3) توزيع الباقي على الأعضاء في شكل <strong>راجع تعاوني (رستورن)</strong> وذلك <strong>بنسبة حجم المعاملات والعمليات</strong> التي أنجزها كل عضو مع التعاونية خلال السنة، وليس بنسبة حصصه في رأس المال.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 30 (تغطية العجز السنوي):</strong> في حالة تسجيل عجز مالي عند اختتام السنة المالية، تتم تغطيته بالأولوية من الاحتياطيات الاختيارية، ثم من الاحتياطي القانوني عند الاقتضاء، أو يُرحَّل للسنوات المقبلة بقرار من الجمع العام لتغطيته من الفوائض المستقبلية.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب السابع: المراقبة، الصلح والتحكيم، وتعديل النظام الأساسي</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 31 (المراقبة والصلح والتحكيم):</strong> تخضع التعاونية للمراقبة الإدارية والمالية المنصوص عليها في القانون رقم 112.12، وتلتزم بموافاة مكتب تنمية التعاون والسلطات المختصة بالوثائق الدورية المستوجبة. وفي حالة نشوب أي نزاع بين الأعضاء أو بينهم وبين ${ctx.execOrgan} بشأن شؤون التعاونية، يُعرض النزاع وجوباً على مسطرة <strong>الصلح الودي والتحكيم الداخلي</strong> خلال أجل 30 يوماً قبل اللجوء إلى المحكمة الابتدائية المختصة التي يقع بدائرتها مقر التعاونية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 32 (النظام الداخلي وتعديل النظام الأساسي):</strong> يضع ${ctx.execOrgan} مشروع نظام داخلي ينظم الجوانب العملية والتقنية اليومية ${ctx.sector.internalRulesDomainPhrase}، ويعرضه على الجمع العام العادي للمصادقة. ولا يجوز إدخال أي تعديل على هذا النظام الأساسي إلا بقرار من الجمع العام غير العادي، مع إيداع التعديلات والتقييدات المعدلة لدى السجل المحلي للتعاونيات داخل الأجل القانوني.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الثامن: التحويل، الاندماج، الحل والتصفية</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 33 (التحويل والاندماج والانفصال):</strong> يجوز للتعاونية بقرار من الجمع العام غير العادي أن تندمج مع تعاونية أو عدة تعاونيات لها نفس الغرض أو غرض مكمل، أو أن تنفصل، أو تنضم إلى اتحاد تعاونيات، أو تتحول وفق الشروط والمساطر المنصوص عليها في الباب الثامن من القانون رقم 112.12.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 34 (أسباب الحل):</strong> تُحل التعاونية بانقضاء مدتها المحددة ما لم يتم تمديدها، أو بتحقيق غرضها أو استحالة تحقيقه، أو بقرار معلل من الجمع العام غير العادي، أو إذا انخفض عدد أعضائها عن الحد الأدنى القانوني (5 أعضاء) ولم تتم تسوية الوضعية خلال سنة واحدة، أو بحكم قضائي نهائي.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 35 (التصفية ومآل صافي الأصول):</strong> عند حل التعاونية، يعين الجمع العام غير العادي مصفياً أو عدة مصفين وتستمر الشخصية المعنوية للتعاونية طيلة فترة التصفية لإنجاز عملياتها. وبعد أداء الديون وتصفية الخصوم واسترجاع الأعضاء لقيمة حصصهم المحررة في حدود المتوفر دون تجاوز القيمة الاسمية، <strong>يُحظر توزيع الاحتياطي القانوني وصافي أصول التصفية على الأعضاء</strong>، بل يؤول وجوباً بقرار من الجمع العام إلى تعاونية أخرى ذات غرض مماثل أو إلى اتحاد تعاونيات أو إلى مكتب تنمية التعاون.
        </p>

        <p style="font-size: 14px; font-weight: bold; margin-top: 18px;">حرر بـ ${ctx.eCityPlace} في ${ctx.eAssemblyDate}</p>

        <h3 style="font-size: 15px; color: #1e3a8a; margin: 15px 0 8px 0;">لائحة وتوقيعات جميع الأعضاء المؤسسين (مصادق عليها):</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 18px;">
          <thead>
            <tr style="background-color: #1e3a8a; color: white;">
              <th style="border: 1px solid #475569; padding: 6px; width: 35px;">ر.ت</th>
              <th style="border: 1px solid #475569; padding: 6px;">الاسم الكامل</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 100px;">رقم البطاقة (CIN)</th>
              <th style="border: 1px solid #475569; padding: 6px;">العنوان الشخصي</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 55px;">الحصص</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 120px;">التوقيع</th>
            </tr>
          </thead>
          <tbody>
            ${foundersSignatures}
          </tbody>
        </table>

        <div style="margin-top: 18px; font-size: 13px;">
          <p style="margin: 0 0 6px 0; font-weight: bold;">${ctx.isBoard ? 'تصريح بقبول المهام — رئيس وأعضاء مجلس الإدارة:' : 'تصريح بقبول المهام — المسير الأول للتعاونية:'}</p>
          <p style="margin: 0 0 28px 0; color: #334155;">أنا الموقع أسفله السيد <strong>${ctx.eManagerName}</strong> (CIN: <strong>${ctx.eManagerCin}</strong>)، أقر بموافقتي الصريحة على تعييني ${ctx.isBoard ? 'رئيساً لمجلس إدارة' : 'مسيراً أولاً لـ'} <strong>${ctx.eFullCoopTitle}</strong> لمدة <strong>${ctx.eManagerMandate}</strong> وألتزم${ctx.isBoard ? ' رفقة باقي أعضاء المكتب المسير' : ''} باحترام مقتضيات هذا النظام الأساسي والقانون رقم 112.12.</p>
          <p style="margin: 0; text-align: left; font-weight: bold;">توقيع ${ctx.execHeadShort} (مصادق عليه): ...........................</p>
        </div>
      </div>
    `;
}

/**
 * الوثيقة 3: لائحة الأعضاء المؤسسين المكتتبين في رأس المال
 */
export function buildCoopDoc3HTML(input: CoopTemplateInput): string {
  const ctx = getNormalizedTemplateContext(input);
  const paidPct = ctx.totalCapital > 0 ? Math.round((ctx.totalPaidCapital / ctx.totalCapital) * 100) : 0;
  const count = input.founders.length;
  const isAiry = count <= 8;
  const isCompact = count >= 12;
  const cellPad = isCompact ? '3px 4px' : isAiry ? '8px 6px' : '5px 5px';
  const tableFont = isCompact ? '10px' : isAiry ? '11.5px' : '10.5px';
  const addrFont = isCompact ? '9.5px' : isAiry ? '11px' : '10px';
  const sigBoxSpace = isCompact ? '22px' : isAiry ? '48px' : '32px';

  const rows = input.founders
    .map(
      (f, idx) => `
      <tr style="page-break-inside: avoid; break-inside: avoid;">
        <td style="text-align: center; border: 1px solid #475569; padding: ${cellPad};">${idx + 1}</td>
        <td style="border: 1px solid #475569; padding: ${cellPad}; line-height: 1.35;">
          <div style="font-weight: bold;">${escapeHtml(f.fullName)}</div>
          ${ctx.isBoard && f.role ? `<div style="font-size: 9.5px; color: #475569; margin-top: 1px;">(${escapeHtml(f.role)})</div>` : ''}
        </td>
        <td style="text-align: center; border: 1px solid #475569; padding: ${cellPad}; font-family: monospace;">${escapeHtml(f.cin)}</td>
        <td style="border: 1px solid #475569; padding: ${cellPad}; font-size: ${addrFont}; line-height: 1.35;">${escapeHtml(f.address)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: ${cellPad}; font-size: ${addrFont};">نقدية</td>
        <td style="text-align: center; border: 1px solid #475569; padding: ${cellPad}; font-weight: bold;">${escapeHtml(f.shares)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: ${cellPad};">${escapeHtml(f.subscribedAmount)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: ${cellPad};">${escapeHtml(f.paidAmount)}</td>
        <td style="border: 1px solid #475569; padding: ${cellPad}; width: 92px;"></td>
      </tr>
    `
    )
    .join('');

  return `
      <div class="doc3-single-page" style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 1.5; color: #0f172a; max-width: 820px; margin: 0 auto; break-inside: avoid; page-break-inside: avoid;">
        <div style="text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px;">
          <p style="font-size: 12px; color: #475569; margin: 0;">المملكة المغربية — ملف تأسيس تعاونية وفق القانون رقم 112.12 (نموذج السجل المحلي للتعاونيات وODCO)</p>
          <h1 style="font-size: 20px; font-weight: 800; color: #1e3a8a; margin: 5px 0 3px 0;">لائحة الأعضاء المؤسسين المكتتبين في رأس المال</h1>
          <p style="font-size: 15px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${ctx.eCleanCoopName}</p>
          ${ctx.safeCertRef ? `<p style="font-size: 11.5px; color: #334155; margin: 4px 0 0 0;">رقم شهادة المصادقة على التسمية (ODCO): <strong>${ctx.safeCertRef}</strong></p>` : ''}
        </div>

        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 9px 12px; margin-bottom: 12px; font-size: 12px; line-height: 1.65;">
          <div><strong>تسمية التعاونية:</strong> ${ctx.eFullCoopTitle} &nbsp;|&nbsp; <strong>القطاع والنشاط:</strong> ${ctx.sector.listSectorLabel}</div>
          <div><strong>نظام التسيير:</strong> ${ctx.governance.shortLabel} &nbsp;|&nbsp; <strong>المقر الاجتماعي:</strong> ${ctx.eHqAddress} &nbsp;|&nbsp; <strong>الإقليم:</strong> ${ctx.eTerritorialScope}</div>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin: 0 0 14px 0; font-size: 12px; background-color: #f1f5f9;">
          <tbody>
            <tr>
              <td style="border: 1px solid #cbd5e1; padding: 7px 6px; text-align: center; font-weight: bold;">الأعضاء المؤسسون: <span style="color: #1e3a8a;">${count}</span></td>
              <td style="border: 1px solid #cbd5e1; padding: 7px 6px; text-align: center; font-weight: bold;">رأس المال المكتتب: <span style="color: #1e3a8a;">${ctx.totalCapital} درهم</span></td>
              <td style="border: 1px solid #cbd5e1; padding: 7px 6px; text-align: center; font-weight: bold;">المحرر: <span style="color: #047857;">${ctx.totalPaidCapital} درهم (${paidPct}%)</span></td>
              <td style="border: 1px solid #cbd5e1; padding: 7px 6px; text-align: center; font-weight: bold;">الحصص: <span style="color: #1e3a8a;">${ctx.totalShares} × ${escapeHtml(input.shareValue)} د.م</span></td>
            </tr>
          </tbody>
        </table>

        <table style="width: 100%; border-collapse: collapse; font-size: ${tableFont}; margin: 0 0 14px 0;">
          <thead>
            <tr style="background-color: #1e3a8a; color: white;">
              <th style="border: 1px solid #475569; padding: 7px 4px; width: 26px; text-align: center;">ر.ت</th>
              <th style="border: 1px solid #475569; padding: 7px 5px; width: 145px;">الاسم الكامل والصفة</th>
              <th style="border: 1px solid #475569; padding: 7px 4px; width: 70px; text-align: center;">رقم CIN</th>
              <th style="border: 1px solid #475569; padding: 7px 5px;">العنوان الشخصي</th>
              <th style="border: 1px solid #475569; padding: 7px 4px; width: 40px; text-align: center;">النوع</th>
              <th style="border: 1px solid #475569; padding: 7px 4px; width: 40px; text-align: center;">الحصص</th>
              <th style="border: 1px solid #475569; padding: 7px 4px; width: 55px; text-align: center;">المكتتب</th>
              <th style="border: 1px solid #475569; padding: 7px 4px; width: 55px; text-align: center;">المحرر</th>
              <th style="border: 1px solid #475569; padding: 7px 4px; width: 92px; text-align: center;">التوقيع</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr style="background-color: #e2e8f0; font-weight: bold;">
              <td colspan="5" style="text-align: center; border: 1px solid #475569; padding: 8px 6px;">المجموع العام للاكتتاب والتحرير (حصص نقدية 100% — دون حصص عينية)</td>
              <td style="text-align: center; border: 1px solid #475569; padding: 8px 4px;">${ctx.totalShares}</td>
              <td style="text-align: center; border: 1px solid #475569; padding: 8px 4px;">${ctx.totalCapital}</td>
              <td style="text-align: center; border: 1px solid #475569; padding: 8px 4px;">${ctx.totalPaidCapital}</td>
              <td style="border: 1px solid #475569; padding: 8px 4px;"></td>
            </tr>
          </tbody>
        </table>

        <p style="font-size: 12px; text-align: justify; color: #334155; margin: 10px 0 18px 0; line-height: 1.6;">
          <strong>إشهاد ومصادقة ${ctx.execHeadShort}:</strong> أشهد بصفتي ${ctx.execHead} لـ <strong>${ctx.eFullCoopTitle}</strong> (في طور التأسيس) بصحة ودقة كافة البيانات الواردة في هذه القائمة، وبأن جميع الأعضاء المؤسسين المذكورين أعلاه مستوفون للشروط القانونية للعضوية طبقاً للقانون رقم 112.12، وأن المبلغ الإجمالي المحرر (<strong>${ctx.totalPaidCapital} درهم</strong>) يمثل ما لا يقل عن ربع رأس المال المكتتب به (25%) ومعدّ للإيداع بالحساب البنكي المجمد باسم التعاونية داخل الأجل القانوني.
        </p>

        <table class="layout-table" style="width: 100%; border-collapse: collapse; margin: 14px 0 0 0; font-size: 12.5px; border: none;">
          <tbody>
            <tr>
              <td style="border: none; padding: 4px; vertical-align: top; font-weight: bold; width: 28%;">
                حرر بـ ${ctx.eCityPlace}<br/>في ${ctx.eAssemblyDate}
              </td>
              <td style="border: none; padding: 4px 4px ${sigBoxSpace} 4px; vertical-align: top; text-align: center;">
                <div style="font-weight: bold;">توقيع ${ctx.execHeadShort}: ${ctx.eManagerName}</div>
                <div style="font-size: 11px; color: #475569; margin-top: 2px;">(CIN: ${ctx.eManagerCin} — مصادق عليه)</div>
              </td>
              ${ctx.isBoard && ctx.hasTreasurer ? `
              <td style="border: none; padding: 4px 4px ${sigBoxSpace} 4px; vertical-align: top; text-align: center;">
                <div style="font-weight: bold;">توقيع أمين المال: ${ctx.eTreasurerName}</div>
                <div style="font-size: 11px; color: #475569; margin-top: 2px;">${ctx.eTreasurerCin ? `(CIN: ${ctx.eTreasurerCin} — مصادق عليه)` : '(مصادق عليه)'}</div>
              </td>` : ''}
            </tr>
          </tbody>
        </table>
      </div>
    `;
}

/**
 * الوثيقة 4: التزام بوضع مقر رهن الإشارة (أبيض وأسود بدون جداول)
 */
export function buildCoopDoc4HTML(input: CoopTemplateInput): string {
  const ctx = getNormalizedTemplateContext(input);
  const safePropRef = escapeHtml((input.propertyRef || '').trim());
  const propertyRefClause = safePropRef
    ? ` (مرجع العقار / الشهادة: <strong>${safePropRef}</strong>)`
    : '';
  const nameCertClause = ctx.safeCertRef
    ? `، شهادة التسمية ODCO رقم: <strong>${ctx.safeCertRef}</strong>`
    : '';

  return `
      <div style="font-family: 'Times New Roman', Times, Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 2.1; color: #000000; background-color: #ffffff; max-width: 750px; margin: 0 auto; padding: 30px 25px;">
        <div style="text-align: center; margin-bottom: 30px;">
          <p style="font-size: 16px; font-weight: bold; color: #000000; margin: 0 0 10px 0;">المملكة المغربية</p>
          <h1 style="font-size: 24px; font-weight: bold; color: #000000; margin: 10px 0; text-decoration: underline; text-underline-offset: 6px;">التزام بوضع مقر رهن الإشارة</h1>
        </div>

        <p style="font-size: 16px; font-weight: bold; color: #000000; margin-bottom: 10px;">أنا الموقع أسفله:</p>
        
        <div style="margin: 0 25px 22px 0; font-size: 15px; line-height: 2.2; color: #000000;">
          <p style="margin: 5px 0;">• <strong>الاسم الكامل:</strong> ${escapeHtml(input.ownerName)}</p>
          <p style="margin: 5px 0;">• <strong>رقم البطاقة الوطنية للتعريف (CIN):</strong> ${escapeHtml(input.ownerCin)}</p>
          <p style="margin: 5px 0;">• <strong>الساكن بـ:</strong> ${escapeHtml(input.ownerAddress)}</p>
          <p style="margin: 5px 0;">• <strong>الصفة القانونية:</strong> ${escapeHtml(input.ownerCapacity)}</p>
        </div>

        <p style="font-size: 15px; text-align: justify; margin-bottom: 22px; line-height: 2.15; color: #000000;">
          أصرح وألتزم على شرفي وتحت كامل مسؤوليتي القانونية، بصفتي <strong>${escapeHtml(input.ownerCapacity)}</strong> للعقار / المحل الكائن بـ: <strong>${ctx.eHqAddress}</strong>${propertyRefClause}، بأنني أضع هذا المحل رهن إشارة <strong>${ctx.eFullCoopTitle}</strong> (في طور التأسيس${nameCertClause})، والممثلة قانوناً من طرف ${ctx.isBoard ? 'رئيس مجلس إدارتها' : 'مسيرها'} السيد <strong>${ctx.eManagerName}</strong> الحامل للبطاقة الوطنية للتعريف رقم <strong>${ctx.eManagerCin}</strong>، وذلك بصفة <strong>مجانية</strong> وابتداءً من تاريخ تأسيسها ولمدة غير محدودة، قصد اتخاذه مقراً اجتماعياً وإدارياً لها ولمراسلاتها، وعقد اجتماعات أجهزتها المسيرة، ومزاولة أنشطتها الفلاحية (${ctx.sector.shortActivity}) المنصوص عليها في نظامها الأساسي.
        </p>

        <p style="font-size: 15px; text-align: justify; margin-bottom: 40px; line-height: 2.15; color: #000000;">
          وقد سُلّم هذا الالتزام للمعني بالأمر للإدلاء به عند الحاجة لدى السلطات المحلية، ومكتب تنمية التعاون (ODCO)، وكتابة الضبط بالمحكمة الابتدائية (السجل المحلي للتعاونيات)، وإدارة الضرائب، وكافة المصالح والإدارات العمومية والمؤسسات البنكية المختصة.
        </p>

        <div style="margin-top: 45px;">
          <div style="float: right; font-size: 15px; font-weight: bold; color: #000000; padding-top: 10px;">
            حرر بـ: ${ctx.eCityPlace} في ${ctx.eAssemblyDate}
          </div>
          <div style="float: left; text-align: center; width: 260px; min-height: 120px; box-sizing: border-box;">
            <p style="font-size: 15px; font-weight: bold; margin: 0 0 8px 0; color: #000000;">إمضاء المصرح (مصادق عليه)</p>
          </div>
          <div style="clear: both;"></div>
        </div>
      </div>
    `;
}

/**
 * تجميع الوثائق الأربع في ملف قانوني كامل واحد
 */
export function buildCompleteCoopDossierHTML(input: CoopTemplateInput): string {
  const ctx = getNormalizedTemplateContext(input);
  return `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right;">
        <div style="text-align: center; border-bottom: 3px double #1e3a8a; padding-bottom: 20px; margin-bottom: 30px;">
          <p style="font-size: 16px; color: #475569; margin: 0;">المملكة المغربية — القانون رقم 112.12 المتعلق بالتعاونيات</p>
          <h1 style="font-size: 28px; font-weight: 900; color: #1e3a8a; margin: 12px 0;">الملف القانوني الكامل لتأسيس التعاونية</h1>
          <p style="font-size: 20px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${ctx.eCleanCoopName}</p>
          <p style="font-size: 15px; font-weight: bold; color: #1e293b; margin: 6px 0 0 0;">النشاط الرئيسي: ${ctx.sector.shortActivity}</p>
          <p style="font-size: 13px; color: #64748b; margin-top: 8px;">يضم: محضر الجمع العام + النظام الأساسي + لائحة المكتتبين + التزام المقر</p>
        </div>

        ${buildCoopDoc1HTML(input)}
        <div style="page-break-after: always; margin: 40px 0; border-top: 2px dashed #94a3b8; padding-top: 20px;"></div>

        ${buildCoopDoc2HTML(input)}
        <div style="page-break-after: always; margin: 40px 0; border-top: 2px dashed #94a3b8; padding-top: 20px;"></div>

        ${buildCoopDoc3HTML(input)}
        <div style="page-break-after: always; margin: 40px 0; border-top: 2px dashed #94a3b8; padding-top: 20px;"></div>

        ${buildCoopDoc4HTML(input)}
      </div>
    `;
}

/**
 * تغليف محتوى HTML بصيغة متوافقة مع Microsoft Word (.doc) مع ترميز UTF-8 BOM
 */
export function wrapWordDocumentHTML(title: string, bodyHtml: string): string {
  return `\ufeff<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset='utf-8'>
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 13mm; }
    @page Section1 { size: 21.0cm 29.7cm; margin: 1.2cm 1.3cm 1.2cm 1.3cm; }
    div.Section1 { page: Section1; }
    body {
      font-family: 'Arial', 'Segoe UI', Tahoma, sans-serif;
      direction: rtl;
      text-align: right;
      padding: 6px;
      margin: 0;
      line-height: 1.5;
      color: #0f172a;
    }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; }
    th, td { border: 1px solid #475569; padding: 4px 6px; text-align: right; }
    th { background-color: #1e3a8a; color: #ffffff; }
    .layout-table, .layout-table td { border: none !important; padding: 2px 4px !important; }
    .doc3-single-page { page-break-inside: avoid; break-inside: avoid; }
    h1, h2, h3 { color: #1e3a8a; }
    ul, ol { margin-right: 20px; }
  </style>
</head>
<body>
  <div class="Section1">
    ${bodyHtml}
  </div>
</body>
</html>`;
}
