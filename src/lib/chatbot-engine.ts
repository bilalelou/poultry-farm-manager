// ============================================================
// محرك المساعد الذكي للمزرعة والتعاونية (تحليل البيانات والردود الفورية)
// ============================================================

export type ChatRole = 'user' | 'assistant';

export type ChatIntent =
  | 'greeting_help'
  | 'executive_summary'
  | 'eggs_production'
  | 'incubator'
  | 'vaccination_health'
  | 'flock_rearing'
  | 'feed_stock'
  | 'expenses_finance'
  | 'debts'
  | 'cooperative_legal'
  | 'investors_expansion'
  | 'poultry_advice'
  | 'fallback';

export interface ChatMetricBadge {
  label: string;
  value: string;
  tone?: 'blue' | 'green' | 'amber' | 'red' | 'slate';
}

export interface ChatActionLink {
  label: string;
  href: string;
}

export interface ChatEngineReply {
  text: string;
  intent: ChatIntent;
  metrics: ChatMetricBadge[];
  links: ChatActionLink[];
  suggestions: string[];
}

export interface ChatHistoryTurn {
  role: ChatRole;
  content: string;
}

export interface FarmChatSnapshot {
  generatedAt: string;
  today: string;
  yesterday: string;
  currencySymbol: string;
  flock: {
    totalBirds: number;
    layingHens: number;
    pullets: number;
    roosters: number;
    chicks: number;
    broilers: number;
    groups: Array<{
      id: number;
      name: string;
      category: string;
      headCount: number;
      malesCount: number;
      femalesCount: number;
      ageWeeks: number;
      housing?: string | null;
      healthStatus: string;
    }>;
  };
  production: {
    totalRecords: number;
    yesterdayDate: string;
    yesterdayEggs: number | null;
    yesterdayRate: number | null;
    todayDate: string;
    todayEggs: number | null;
    todayRate: number | null;
    latestDate: string | null;
    latestEggs: number | null;
    totalNetSaleableEggs: number;
    totalSoldEggsUnits: number;
    currentEggsStock: number;
    availableTrays: number;
    availableLooseEggs: number;
    estimatedStockValue: number;
    avgProductionRate: number;
  };
  incubator: {
    capacity: number;
    activeCount: number;
    hatchedCount: number;
    totalEggsInActive: number;
    batches: Array<{
      id: number;
      batchCode: string;
      startDate: string;
      day: number;
      phaseLabel: string;
      status: string;
      eggCount: number;
      fertilizedCount: number | null;
      fertilityRate: number | null;
      hatchedChicks: number | null;
      overallHatchRate: number | null;
      fertileHatchRate: number | null;
      overdueDays: number;
      isOverdue: boolean;
      syncedToFlock: boolean;
      syncedToRearing: boolean;
    }>;
  };
  rearing: {
    activeCount: number;
    completedCount: number;
    totalActiveBirds: number;
    batches: Array<{
      id: number;
      batchCode: string;
      startDate: string;
      ageWeeks: number;
      daysToWeek21: number;
      currentCount: number;
      malesCount: number;
      femalesCount: number;
      status: string;
    }>;
  };
  vaccinations: {
    totalRecords: number;
    completedScheduledCount: number;
    dueCount: number;
    upcomingCount: number;
    dueItems: Array<{
      targetName: string;
      weekNumber: number;
      vaccineName: string;
      scheduledDate: string;
      daysDelta: number;
      state: 'due' | 'upcoming';
    }>;
    recentCompleted: Array<{
      date: string;
      targetName: string;
      vaccineName: string;
      recordType: string;
    }>;
  };
  feed: {
    currentStockKg: number;
    dailyConsumptionKg: number;
    daysRemaining: number | null;
    estimatedStockValue: number;
    stockByType: {
      starter: number;
      grower: number;
      preLayer: number;
      layer: number;
    };
    unloggedDaysTotal: number;
  };
  finance: {
    totalSalesRevenue: number;
    totalExpenses: number;
    foundationExpenses: number;
    operationalExpenses: number;
    capitalExpenses: number;
    netCashPosition: number;
    todayExpensesTotal: number;
    recentExpenses: Array<{
      date: string;
      description: string;
      total: number;
      category: string;
      scope: string;
    }>;
    customerReceivablesTotal: number;
    unpaidSalesCount: number;
    payableRemainingTotal: number;
    unpaidPayablesCount: number;
  };
  investors: {
    count: number;
    totalInvested: number;
    assetsTotalValue: number;
    valuationItemsCount: number;
  };
  cooperative: {
    name: string;
    membersCount: number;
    activeMembersCount: number;
    paidCapitalTotal: number;
    treasuryBalance: number;
    inflowsTotal: number;
    outflowsTotal: number;
    recentTransactions: Array<{
      date: string;
      description: string;
      amount: number;
      type: string;
    }>;
    deadlineCountdown: {
      issueDate: string;
      deadlineDate: string;
      elapsedDays: number;
      remainingDays: number;
      isExpired: boolean;
      isUrgent: boolean;
    } | null;
  };
  expansion: {
    savedPlansCount: number;
    latestPlanName: string | null;
    targetMonthlyProfit: number | null;
    durationMonths: number | null;
  };
  system: {
    unresolvedErrorsCount: number;
  };
}

/**
 * تطبيع النص العربي والدارجة المغربية لتوحيد المطابقة الدلالية
 */
export function normalizeArabicText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fmtMoney(value: number, sym: string): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${sym}`;
}

function fmtInt(value: number): string {
  return Math.round(value || 0).toLocaleString('en-US');
}

const CATEGORY_LABELS: Record<string, string> = {
  layers: 'بياض',
  pullets: 'عتوكة',
  roosters: 'ديوك',
  chicks: 'كتاكيت',
  broilers: 'تسمين',
};

interface IntentRule {
  intent: ChatIntent;
  keywords: string[];
  minScore?: number;
}

const INTENT_RULES: IntentRule[] = [
  {
    intent: 'executive_summary',
    keywords: [
      'ملخص', 'الوضع العام', 'تقرير شامل', 'كلشي', 'نظره عامه', 'حاله المزرعه',
      'الحاله العامه', 'وضعيه المشروع', 'كيف حال', 'تقرير اليوم', 'احصائيات عامه',
    ],
  },
  {
    intent: 'cooperative_legal',
    keywords: [
      'تعاونيه', 'التعاونيه', 'مراعي الوادي', 'تنبر', 'المحكمه', 'خطب التسميه',
      'شهاده التسميه', 'مهله', '60 يوم', 'قانون 112', 'حساب مجمد', 'البنك',
      'المنخرطين', 'تاسيس', 'جمع عام', 'صندوق التعاونيه', 'راس المال التأسيسي',
    ],
  },
  {
    intent: 'vaccination_health',
    keywords: [
      'تلقيح', 'تطعيم', 'لقاح', 'تحصين', 'فكسان', 'دواء', 'ادويه', 'بيطري',
      'علاج', 'صحه', 'مناعه', 'نيوكاسل', 'غامبورو', 'كوكسيديا', 'موعد التلقيح',
    ],
  },
  {
    intent: 'incubator',
    keywords: [
      'فقاسه', 'تفقيس', 'فقس', 'مخصب', 'اخصاب', 'فحص ضوئي', 'نسبه الخروج',
      'نسبه الفقس', 'كتاكيت الفقس', 'f2611', 'رطوبه الفقاسه', 'اليوم 21', 'تقليب',
    ],
  },
  {
    intent: 'eggs_production',
    keywords: [
      'بيض', 'بيضه', 'بيضات', 'انتاج', 'الانتاج', 'صينيه', 'مخزون البيض',
      'البيض المتاح', 'جمع البيض', 'البارحه', 'البارح', 'امس', 'كميه البيض',
    ],
  },
  {
    intent: 'feed_stock',
    keywords: [
      'علف', 'اعلاف', 'ديمارج', 'بادي', 'نامي', 'بياض', 'مخزون العلف',
      'استهلاك العلف', 'كيلو علف', 'شكاره', 'شحال بقا من العلف',
    ],
  },
  {
    intent: 'flock_rearing',
    keywords: [
      'قطيع', 'دجاج', 'كتكوت', 'كتاكيت', 'عتوكه', 'ديوك', 'ديك', 'تربيه',
      'نقل للانتاج', 'اسبوع', 'العمر', 'نفوق', 'حظيره', 'عنبر', 'atk',
    ],
  },
  {
    intent: 'debts',
    keywords: [
      'ديون', 'دين', 'كريدي', 'سلف', 'زبون', 'زبناء', 'دائن', 'مستحقات', 'ذمم',
    ],
  },
  {
    intent: 'expenses_finance',
    keywords: [
      'مصاريف', 'مصروف', 'تكلفه', 'تكاليف', 'مبيعات', 'مداخيل', 'ارباح', 'ربح',
      'خساره', 'صافي', 'ميزانيه', 'فلوس', 'حساب', 'دخل', 'درهم', 'فواتير',
    ],
  },
  {
    intent: 'investors_expansion',
    keywords: [
      'مستثمر', 'مستثمرين', 'شركاء', 'شريك', 'تقييم', 'اصول', 'توسع', 'خطه التوسع',
      'نمو المشروع', 'معدات',
    ],
  },
  {
    intent: 'poultry_advice',
    keywords: [
      'نصيحه', 'نصائح', 'توصيه', 'ارشاد', 'كيف ارفع', 'تحسين الانتاج', 'درجه الحراره',
      'تهويه', 'اضاءه', 'وقايه', 'برد', 'تغذيه', 'امراض',
    ],
  },
  {
    intent: 'greeting_help',
    keywords: [
      'سلام', 'مرحبا', 'اهلا', 'صباح', 'مساء', 'مساعده', 'شنو كدير', 'ماذا تفعل',
      'شكرا', 'تبارك الله', 'بدء',
    ],
  },
];

/**
 * تحديد نية سؤال المستخدم بدقة بناءً على كلمات مفتاحية مطبّعة
 */
export function detectChatIntent(message: string): ChatIntent {
  const norm = normalizeArabicText(message);
  if (!norm) return 'greeting_help';

  let bestIntent: ChatIntent = 'fallback';
  let bestScore = 0;

  for (const rule of INTENT_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      const normKw = normalizeArabicText(kw);
      if (normKw && norm.includes(normKw)) {
        // العبارات الأطول تحصل على وزن أعلى لتفادي الالتباس
        score += normKw.includes(' ') ? 3 : 1;
      }
    }
    if (score > bestScore && score >= (rule.minScore ?? 1)) {
      bestScore = score;
      bestIntent = rule.intent;
    }
  }

  // تمييز دقيق لسؤال "مصروف + تنبر/تعاونية" نحو ملف التعاونية أو المصاريف معاً
  if (norm.includes('تنبر') || norm.includes('تسميه') || norm.includes('تعاونيه')) {
    return 'cooperative_legal';
  }
  if ((norm.includes('مصاريف') || norm.includes('مصروف')) && !norm.includes('علف')) {
    if (bestIntent === 'feed_stock') return 'expenses_finance';
  }
  if (norm.includes('علف') && norm.includes('مخزون')) {
    return 'feed_stock';
  }

  return bestIntent;
}

/**
 * اقتراحات سريعة افتراضية مبنية على حالة المزرعة الحالية
 */
export function getDefaultChatPrompts(snap: FarmChatSnapshot): string[] {
  const prompts = [
    'أعطني ملخص الوضع العام للمزرعة اليوم',
    'كم لدينا من البيض الجاهز للبيع وما إنتاج البارحة؟',
    'ما حالة دفعات الفقاسة ونسبة الفقس؟',
    'هل هناك تلقيحات مستحقة أو متأخرة للقطيع؟',
    'ما وضع مخزون العلف وكم يوماً يكفي؟',
    'ما آخر المصاريف وصافي الحالة المالية؟',
    'ما وضعية التعاونية وعدّاد مهلة التسمية؟',
  ];
  if (snap.vaccinations.dueCount > 0) {
    prompts.unshift(`لدي ${snap.vaccinations.dueCount} تلقيح مستحق، ما التفاصيل؟`);
  }
  return prompts.slice(0, 6);
}

function buildExecutiveSummaryReply(snap: FarmChatSnapshot): ChatEngineReply {
  const s = snap.currencySymbol;
  const lines = [
    `📊 **ملخص الوضع العام للمزرعة (${snap.today}):**`,
    `• **القطيع العام:** ${fmtInt(snap.flock.totalBirds)} طير (${fmtInt(snap.flock.layingHens)} بياض، ${fmtInt(snap.flock.pullets)} عتوكة، ${fmtInt(snap.flock.roosters)} ديوك، ${fmtInt(snap.flock.chicks)} كتاكيت).`,
    `• **البيض والمبيعات:** المخزون المتاح الآن **${fmtInt(snap.production.currentEggsStock)} بيضة** (${snap.production.availableTrays} صينية و${snap.production.availableLooseEggs} بيضة)، بقيمة تقديرية **${fmtMoney(snap.production.estimatedStockValue, s)}**.`,
    `• **إنتاج البارحة (${snapshotHelpers.yesterdayDateLabel(snap)}):** ${snap.production.yesterdayEggs !== null ? `${snap.production.yesterdayEggs} بيضات (نسبة ${snap.production.yesterdayRate}%)` : 'غير مسجل بعد'}.`,
    `• **الفقاسة:** ${snap.incubator.activeCount} دفعة نشطة و${snap.incubator.hatchedCount} دفعة فاقسة.`,
    `• **التلقيحات:** ${snap.vaccinations.dueCount > 0 ? `⚠️ ${snap.vaccinations.dueCount} موعد مستحق/متأخر` : '✅ لا توجد تلقيحات متأخرة حالياً'} (${snap.vaccinations.completedScheduledCount} مكتملة).`,
    `• **مخزون العلف:** ${snap.feed.currentStockKg} كغ (${snap.feed.daysRemaining !== null ? `يكفي تقريباً ${snap.feed.daysRemaining} يوماً` : 'غير محدد الاستهلاك'}).`,
    `• **المالية:** المداخيل ${fmtMoney(snap.finance.totalSalesRevenue, s)} | المصاريف ${fmtMoney(snap.finance.totalExpenses, s)} | التأسيسية ${fmtMoney(snap.finance.foundationExpenses, s)}.`,
  ];

  if (snap.cooperative.deadlineCountdown) {
    const dc = snap.cooperative.deadlineCountdown;
    lines.push(
      `• **التعاونية (${snap.cooperative.name}):** صندوق التعاونية ${fmtMoney(snap.cooperative.treasuryBalance, s)} | مهلة خطب التسمية: متبقي **${dc.remainingDays} يوماً** (حتى ${dc.deadlineDate}).`
    );
  }

  return {
    text: lines.join('\n'),
    intent: 'executive_summary',
    metrics: [
      { label: 'إجمالي الطيور', value: `${fmtInt(snap.flock.totalBirds)} طير`, tone: 'blue' },
      { label: 'مخزون البيض', value: `${fmtInt(snap.production.currentEggsStock)} بيضة`, tone: 'green' },
      {
        label: 'تلقيحات مستحقة',
        value: `${snap.vaccinations.dueCount}`,
        tone: snap.vaccinations.dueCount > 0 ? 'amber' : 'green',
      },
      { label: 'مخزون العلف', value: `${snap.feed.currentStockKg} كغ`, tone: snap.feed.daysRemaining !== null && snap.feed.daysRemaining <= 3 ? 'red' : 'slate' },
    ],
    links: [
      { label: 'لوحة القيادة', href: '/dashboard' },
      { label: 'القطيع والتلقيحات', href: '/flock' },
      { label: 'الإنتاج والمبيعات', href: '/production' },
    ],
    suggestions: [
      'ما تفاصيل التلقيحات المستحقة؟',
      'كم متبقي في مخزون العلف بالتفصيل؟',
      'أعطني تفاصيل مصاريف التعاونية',
    ],
  };
}

// Helper for readable yesterday label without mutating snapshot interface
const snapshotHelpers = {
  yesterdayDateLabel: (snap: FarmChatSnapshot) => snap.production.yesterdayDate || snap.yesterday,
};

declare module './chatbot-engine' {}

function formatYesterdayLine(snap: FarmChatSnapshot): string {
  const yDate = snapshotHelpers.yesterdayDateLabel(snap);
  if (snap.production.yesterdayEggs !== null) {
    return `• **إنتاج البارحة (${yDate}):** ${snap.production.yesterdayEggs} بيضات (بنسبة إنتاج **${snap.production.yesterdayRate}%**).`;
  }
  return `• **إنتاج البارحة (${yDate}):** غير مسجل بعد.`;
}

function formatTodayLine(snap: FarmChatSnapshot): string {
  const tDate = snap.production.todayDate || snap.today;
  if (snap.production.todayEggs !== null) {
    return `• **إنتاج اليوم (${tDate}):** ${snap.production.todayEggs} بيضات (بنسبة إنتاج **${snap.production.todayRate}%**).`;
  }
  return `• **إنتاج اليوم (${tDate}):** لم يُسجّل بعد.`;
}

function buildEggsProductionReply(snap: FarmChatSnapshot): ChatEngineReply {
  const s = snap.currencySymbol;
  const p = snap.production;
  const lines = [
    `🥚 **تقرير الإنتاج ومخزون البيض:**`,
    formatTodayLine(snap),
    formatYesterdayLine(snap),
    p.latestDate
      ? `• **آخر سجل مسجل:** ${p.latestEggs ?? 0} بيضات بتاريخ ${p.latestDate} (متوسط الإنتاج الإجمالي **${p.avgProductionRate}%**).`
      : `• لا توجد سجلات إنتاج مسجلة بعد.`,
    `• **المخزون المتوفر للبيع حالياً:** **${fmtInt(p.currentEggsStock)} بيضة** (${p.availableTrays} صينية و${p.availableLooseEggs} بيضة مفردة).`,
    `• **إجمالي صافي البيض المنتج:** ${fmtInt(p.totalNetSaleableEggs)} بيضة | **المباع:** ${fmtInt(p.totalSoldEggsUnits)} بيضة.`,
    `• **القيمة التقديرية للمخزون الحالي:** **${fmtMoney(p.estimatedStockValue, s)}**.`,
  ];

  return {
    text: lines.join('\n'),
    intent: 'eggs_production',
    metrics: [
      { label: 'المخزون المتاح', value: `${fmtInt(p.currentEggsStock)} بيضة`, tone: 'green' },
      { label: 'الصواني الجاهزة', value: `${p.availableTrays} صينية`, tone: 'blue' },
      { label: 'إنتاج البارحة', value: p.yesterdayEggs !== null ? `${p.yesterdayEggs} بيضة` : 'غير مسجل', tone: 'slate' },
      { label: 'القيمة التقديرية', value: fmtMoney(p.estimatedStockValue, s), tone: 'amber' },
    ],
    links: [{ label: 'فتح صفحة الإنتاج والمبيعات', href: '/production' }],
    suggestions: [
      'كم عدد الدجاج البياض حالياً؟',
      'كيف أحسن نسبة إنتاج البيض؟',
      'كم تبلغ المداخيل والمبيعات الإجمالية؟',
    ],
  };
}

function buildIncubatorReply(snap: FarmChatSnapshot): ChatEngineReply {
  const inc = snap.incubator;
  const lines = [
    `🐣 **حالة الفقاسة (السعة القصوى: ${fmtInt(inc.capacity)} بيضة):**`,
    `• الدفعات قيد الحضن: **${inc.activeCount}** (${fmtInt(inc.totalEggsInActive)} بيضة) | الدفعات التي فقست: **${inc.hatchedCount}**.`,
  ];

  if (inc.batches.length === 0) {
    lines.push('• لا توجد دفعات مسجلة في الفقاسة حالياً.');
  } else {
    for (const b of inc.batches.slice(0, 5)) {
      const ratePart = b.overallHatchRate !== null
        ? ` — خرج **${b.hatchedChicks ?? 0} كتكوت** (نسبة الخروج **${b.overallHatchRate}%** من الإجمالي${b.fertileHatchRate !== null ? ` و${b.fertileHatchRate}% من المخصب` : ''})`
        : ` — اليوم **${b.day} من 21** (${b.phaseLabel})`;
      const syncPart = b.status !== 'incubating'
        ? (b.syncedToFlock ? ' ✅ مضافة للقطيع' : ' ⚠️ لم تُضف بعد للقطيع')
        : '';
      lines.push(`• **${b.batchCode}** (${b.eggCount} بيضة، بداية ${b.startDate})${ratePart}${syncPart}`);
    }
  }

  return {
    text: lines.join('\n'),
    intent: 'incubator',
    metrics: [
      { label: 'الدفعات النشطة', value: `${inc.activeCount}`, tone: inc.activeCount > 0 ? 'blue' : 'slate' },
      { label: 'الدفعات الفاقسة', value: `${inc.hatchedCount}`, tone: 'green' },
      { label: 'سعة الفقاسة', value: `${inc.capacity} بيضة`, tone: 'slate' },
    ],
    links: [{ label: 'الانتقال إلى الفقاسة', href: '/incubator' }],
    suggestions: [
      'ما حالة التلقيحات الخاصة بكتاكيت الفقاسة؟',
      'كم عدد الطيور في القطيع العام حالياً؟',
      'ما شروط الرطوبة والحرارة في الفقاسة؟',
    ],
  };
}

function buildVaccinationReply(snap: FarmChatSnapshot): ChatEngineReply {
  const v = snap.vaccinations;
  const lines = [
    `💉 **حالة التلقيحات والعلاجات البيطرية:**`,
    `• إجمالي السجلات المسجلة: **${v.totalRecords}** | أسابيع جدول مكتملة: **${v.completedScheduledCount}**.`,
    `• مواعيد مستحقة أو متأخرة: **${v.dueCount}** | مواعيد قادمة خلال أسبوع: **${v.upcomingCount}**.`,
  ];

  if (v.dueItems.length > 0) {
    lines.push('\n**أبرز المواعيد المطلوب متابعتها:**');
    for (const item of v.dueItems.slice(0, 6)) {
      const tag = item.state === 'due' ? '🔴 مستحق/متأخر' : '🟡 قادم قريباً';
      lines.push(`• ${tag} — **${item.targetName}** (الأسبوع ${item.weekNumber}): ${item.vaccineName} (${item.scheduledDate})`);
    }
  } else {
    lines.push('✅ جميع جداول التحصين المسجلة محيّنة حالياً دون تأخير.');
  }

  if (v.recentCompleted.length > 0) {
    lines.push('\n**أحدث التلقيحات/العلاجات المنجزة:**');
    for (const rec of v.recentCompleted.slice(0, 3)) {
      lines.push(`• ${rec.date}: **${rec.vaccineName}** لـ ${rec.targetName}`);
    }
  }

  return {
    text: lines.join('\n'),
    intent: 'vaccination_health',
    metrics: [
      { label: 'مستحقة الآن', value: `${v.dueCount}`, tone: v.dueCount > 0 ? 'red' : 'green' },
      { label: 'قادمة قريباً', value: `${v.upcomingCount}`, tone: v.upcomingCount > 0 ? 'amber' : 'slate' },
      { label: 'سجلات التلقيح', value: `${v.totalRecords}`, tone: 'blue' },
    ],
    links: [
      { label: 'جدول تلقيحات القطيع', href: '/flock' },
      { label: 'دفعات التربية', href: '/rearing' },
    ],
    suggestions: [
      'كم عمر الكتاكيت والعتوكة الآن؟',
      'أعطني نصائح لاستقبال الكتاكيت والوقاية',
      'ما حالة مخزون العلف؟',
    ],
  };
}

function buildFlockRearingReply(snap: FarmChatSnapshot): ChatEngineReply {
  const f = snap.flock;
  const r = snap.rearing;
  const lines = [
    `🐔 **تفاصيل القطيع العام (${fmtInt(f.totalBirds)} طير):**`,
    `• بياض: **${fmtInt(f.layingHens)}** | عتوكة: **${fmtInt(f.pullets)}** | ديوك: **${fmtInt(f.roosters)}** | كتاكيت: **${fmtInt(f.chicks)}**`,
  ];

  for (const g of f.groups) {
    lines.push(
      `  - **${g.name}** (${CATEGORY_LABELS[g.category] || g.category}): ${g.headCount} طير (${g.femalesCount} إناث / ${g.malesCount} ذكور) — العمر **${g.ageWeeks} أسبوع** (${g.healthStatus})`
    );
  }

  lines.push(`\n📈 **دفعات التربية النشطة (${r.activeCount}):**`);
  if (r.batches.length === 0) {
    lines.push('• لا توجد دفعات تربية نشطة حالياً.');
  } else {
    for (const b of r.batches.filter(x => x.status === 'rearing').slice(0, 5)) {
      lines.push(
        `• **${b.batchCode}**: ${b.currentCount} طير (${b.femalesCount} إناث / ${b.malesCount} ذكور) — العمر **${b.ageWeeks} أسبوع** (متبقي **${b.daysToWeek21} يوماً** لبلوغ الأسبوع 21).`
      );
    }
  }

  return {
    text: lines.join('\n'),
    intent: 'flock_rearing',
    metrics: [
      { label: 'إجمالي القطيع', value: `${fmtInt(f.totalBirds)} طير`, tone: 'blue' },
      { label: 'الدجاج البياض', value: `${fmtInt(f.layingHens)}`, tone: 'green' },
      { label: 'الكتاكيت والعتوكة', value: `${fmtInt(f.chicks + f.pullets)}`, tone: 'amber' },
      { label: 'الديوك', value: `${fmtInt(f.roosters)}`, tone: 'slate' },
    ],
    links: [
      { label: 'إدارة القطيع العام', href: '/flock' },
      { label: 'قسم التربية', href: '/rearing' },
    ],
    suggestions: [
      'هل هناك تلقيحات مستحقة للقطيع؟',
      'كم يوماً يكفينا مخزون العلف الحالي؟',
      'ما إنتاج البيض المتوقع والجاهز للبيع؟',
    ],
  };
}

function buildFeedStockReply(snap: FarmChatSnapshot): ChatEngineReply {
  const s = snap.currencySymbol;
  const feed = snap.feed;
  const daysText = feed.daysRemaining !== null ? `**${feed.daysRemaining} يوماً**` : 'غير محسوب (تأكد من تسجيل الاستهلاك/القطيع)';

  const lines = [
    `🌾 **مخزون الأعلاف والاستهلاك اليومي:**`,
    `• **إجمالي المخزون الحالي:** **${feed.currentStockKg} كغ** (قيمة تقديرية ${fmtMoney(feed.estimatedStockValue, s)}).`,
    `• **الاستهلاك اليومي المقدر للقطيع:** **${feed.dailyConsumptionKg} كغ/يوم**، مما يكفي تقريباً لمدة ${daysText}.`,
    `• **التفصيل حسب النوع:** بادي (ديمارج) ${feed.stockByType.starter} كغ | نامي ${feed.stockByType.grower} كغ | ما قبل البيض ${feed.stockByType.preLayer} كغ | بياض ${feed.stockByType.layer} كغ.`,
  ];

  if (feed.daysRemaining !== null && feed.daysRemaining <= 3) {
    lines.push('⚠️ **تنبيه:** المخزون منخفض وقد ينفد خلال أيام قليلة، يُنصح بتجديد الشراء قريباً.');
  }
  if (feed.unloggedDaysTotal > 0) {
    lines.push(`ℹ️ يوجد استهلاك تقديري غير مسجل يدوياً لـ ${feed.unloggedDaysTotal} يوماً — يمكنك مراجعته من تبويب مخزون الأعلاف.`);
  }

  return {
    text: lines.join('\n'),
    intent: 'feed_stock',
    metrics: [
      { label: 'إجمالي العلف', value: `${feed.currentStockKg} كغ`, tone: feed.currentStockKg <= 20 ? 'amber' : 'green' },
      { label: 'الاستهلاك اليومي', value: `${feed.dailyConsumptionKg} كغ/يوم`, tone: 'blue' },
      {
        label: 'الكفاية التقديرية',
        value: feed.daysRemaining !== null ? `${feed.daysRemaining} يوم` : '-',
        tone: feed.daysRemaining !== null && feed.daysRemaining <= 3 ? 'red' : 'slate',
      },
    ],
    links: [{ label: 'إدارة المصاريف ومخزون الأعلاف', href: '/expenses' }],
    suggestions: [
      'ما آخر المصاريف المسجلة في المزرعة؟',
      'كم تبلغ الديون المستحقة؟',
      'أعطني ملخص الوضع العام للمزرعة',
    ],
  };
}

function buildExpensesFinanceReply(snap: FarmChatSnapshot): ChatEngineReply {
  const s = snap.currencySymbol;
  const f = snap.finance;
  const lines = [
    `💰 **الملخص المالي والمصاريف:**`,
    `• **إجمالي المداخيل (المبيعات):** **${fmtMoney(f.totalSalesRevenue, s)}**`,
    `• **إجمالي المصاريف المسجلة:** **${fmtMoney(f.totalExpenses, s)}** (تشغيلية: ${fmtMoney(f.operationalExpenses, s)} | رأسمالية/تأسيسية: ${fmtMoney(f.capitalExpenses, s)})`,
    `• **صافي الفرق التشغيلي/المالي:** **${fmtMoney(f.netCashPosition, s)}**`,
    `• **مصاريف اليوم (${snap.today}):** ${fmtMoney(f.todayExpensesTotal, s)}`,
  ];

  if (f.recentExpenses.length > 0) {
    lines.push('\n**أحدث المصاريف المسجلة:**');
    for (const ex of f.recentExpenses.slice(0, 5)) {
      lines.push(`• ${ex.date}: ${ex.description} — **${fmtMoney(ex.total, s)}**`);
    }
  }

  return {
    text: lines.join('\n'),
    intent: 'expenses_finance',
    metrics: [
      { label: 'إجمالي المبيعات', value: fmtMoney(f.totalSalesRevenue, s), tone: 'green' },
      { label: 'إجمالي المصاريف', value: fmtMoney(f.totalExpenses, s), tone: 'red' },
      { label: 'مصاريف التأسيس', value: fmtMoney(f.foundationExpenses, s), tone: 'amber' },
      { label: 'الصافي', value: fmtMoney(f.netCashPosition, s), tone: f.netCashPosition >= 0 ? 'blue' : 'red' },
    ],
    links: [
      { label: 'صفحة المصاريف', href: '/expenses' },
      { label: 'المبيعات والإنتاج', href: '/production' },
    ],
    suggestions: [
      'ما وضعية الديون عند الزبناء والدائنين؟',
      'كم في صندوق التعاونية الآن؟',
      'ما إجمالي استثمارات الشركاء وتقييم الأصول؟',
    ],
  };
}

function buildDebtsReply(snap: FarmChatSnapshot): ChatEngineReply {
  const s = snap.currencySymbol;
  const f = snap.finance;
  const lines = [
    `🤝 **وضع الديون والمستحقات:**`,
    `• **مستحقات لنا عند الزبناء:** **${fmtMoney(f.customerReceivablesTotal, s)}** (ضمن ${f.unpaidSalesCount} فاتورة غير مكتملة السداد).`,
    `• **ديون على المزرعة (للموردين/الدائنين):** **${fmtMoney(f.payableRemainingTotal, s)}** (ضمن ${f.unpaidPayablesCount} التزام غير مسدد بالكامل).`,
  ];

  return {
    text: lines.join('\n'),
    intent: 'debts',
    metrics: [
      { label: 'عند الزبناء (لنا)', value: fmtMoney(f.customerReceivablesTotal, s), tone: f.customerReceivablesTotal > 0 ? 'amber' : 'green' },
      { label: 'علينا للموردين', value: fmtMoney(f.payableRemainingTotal, s), tone: f.payableRemainingTotal > 0 ? 'red' : 'green' },
    ],
    links: [
      { label: 'ديون الزبناء (الإنتاج)', href: '/production' },
      { label: 'الديون التي عليّ', href: '/debts' },
    ],
    suggestions: [
      'ما صافي المداخيل والمصاريف؟',
      'أعطني ملخص الوضع العام للمزرعة',
    ],
  };
}

function buildCooperativeReply(snap: FarmChatSnapshot): ChatEngineReply {
  const s = snap.currencySymbol;
  const c = snap.cooperative;
  const lines = [
    `🏛️ **وضعية التعاونية (${c.name} — قانون 112.12):**`,
    `• **المنخرطون:** ${c.activeMembersCount} نشط من أصل ${c.membersCount} | **رأس المال المكتتب المدفوع:** ${fmtMoney(c.paidCapitalTotal, s)}.`,
    `• **رصيد صندوق التعاونية:** **${fmtMoney(c.treasuryBalance, s)}** (مداخيل/مساهمات: ${fmtMoney(c.inflowsTotal, s)} — مصاريف: ${fmtMoney(c.outflowsTotal, s)}).`,
  ];

  if (c.deadlineCountdown) {
    const dc = c.deadlineCountdown;
    lines.push(
      dc.isExpired
        ? `⚠️ **مهلة خطب التسمية (60 يوماً):** انتهت المهلة منذ ${dc.elapsedDays} يوماً (انتهت بتاريخ ${dc.deadlineDate}).`
        : `⏳ **مهلة خطب التسمية (60 يوماً):** صدرت بتاريخ ${dc.issueDate} — انقضى **${dc.elapsedDays} يوماً** ومتبقي **${dc.remainingDays} يوماً** (تنتهي في ${dc.deadlineDate}).`
    );
  }

  if (c.recentTransactions.length > 0) {
    lines.push('\n**أحدث المعاملات المسجلة في صندوق التعاونية:**');
    for (const tx of c.recentTransactions.slice(0, 5)) {
      lines.push(`• ${tx.date}: ${tx.description} — **${fmtMoney(tx.amount, s)}**`);
    }
  }

  return {
    text: lines.join('\n'),
    intent: 'cooperative_legal',
    metrics: [
      { label: 'رصيد الصندوق', value: fmtMoney(c.treasuryBalance, s), tone: c.treasuryBalance >= 0 ? 'green' : 'red' },
      { label: 'المنخرطون النشطون', value: `${c.activeMembersCount}`, tone: 'blue' },
      {
        label: 'متبقي لمهلة التسمية',
        value: c.deadlineCountdown ? (c.deadlineCountdown.isExpired ? 'منتهية' : `${c.deadlineCountdown.remainingDays} يوم`) : '-',
        tone: c.deadlineCountdown?.isExpired ? 'red' : c.deadlineCountdown?.isUrgent ? 'amber' : 'slate',
      },
    ],
    links: [{ label: 'فتح صفحة التعاونية والوثائق', href: '/cooperative' }],
    suggestions: [
      'ما مجموع المصاريف التأسيسية في المزرعة؟',
      'ما قيمة أصول المشروع والمستثمرين؟',
    ],
  };
}

function buildInvestorsExpansionReply(snap: FarmChatSnapshot): ChatEngineReply {
  const s = snap.currencySymbol;
  const inv = snap.investors;
  const exp = snap.expansion;

  const lines = [
    `💼 **المستثمرون وتقييم المشروع وخطط التوسع:**`,
    `• **المستثمرون المسجلون:** ${inv.count} مستثمر/شريك بإجمالي مساهمات **${fmtMoney(inv.totalInvested, s)}**.`,
    `• **تقييم الأصول والممتلكات:** ${inv.valuationItemsCount} بند بقيمة تقديرية **${fmtMoney(inv.assetsTotalValue, s)}**.`,
    exp.savedPlansCount > 0 && exp.latestPlanName
      ? `• **خطط التوسع المحفوظة:** ${exp.savedPlansCount} خطة — آخرها "**${exp.latestPlanName}**" (هدف الربح الشهري ${fmtMoney(exp.targetMonthlyProfit || 0, s)} على مدى ${exp.durationMonths || 12} شهراً).`
      : `• **خطط التوسع:** لا توجد خطط محفوظة في القاعدة بعد — يمكنك حساب وحفظ خطة جديدة من صفحة التوسع.`,
  ];

  return {
    text: lines.join('\n'),
    intent: 'investors_expansion',
    metrics: [
      { label: 'مساهمات المستثمرين', value: fmtMoney(inv.totalInvested, s), tone: 'blue' },
      { label: 'تقييم الأصول', value: fmtMoney(inv.assetsTotalValue, s), tone: 'green' },
      { label: 'خطط التوسع', value: `${exp.savedPlansCount}`, tone: 'slate' },
    ],
    links: [
      { label: 'المستثمرون وقيمة المشروع', href: '/investors' },
      { label: 'خطة التوسع الاستراتيجية', href: '/expansion' },
    ],
    suggestions: [
      'أعطني ملخص الوضع العام للمزرعة',
      'ما وضعية التعاونية الحالية؟',
    ],
  };
}

function buildPoultryAdviceReply(snap: FarmChatSnapshot): ChatEngineReply {
  const lines = [
    `🩺 **نصائح تقنية مخصصة لحالة مزرعتك الآن:**`,
    `• **إنتاج البيض (${snap.flock.layingHens} بياضة بمتوسط ${snap.production.avgProductionRate}%):** احرص على استقرار الإضاءة بـ 15–16 ساعة يومياً، وتوفير علف بياض متوازن (110غ/طير يومياً = ~${((snap.flock.layingHens * 110) / 1000).toFixed(2)} كغ لقطيعك البياض) مع ماء نظيف وكالسيوم (صدف/جير) لدعم قشرة البيض.`,
    `• **الكتاكيت الحديثة (${snap.flock.chicks} كتكوت):** في الأسبوعين الأولين يجب الحفاظ على التدفئة (32–34°م ثم تخفض 2–3°م أسبوعياً)، وفرشة جافة تماماً مع علف بادي (ديمارج) مطحون وماء مع الفيتامينات، وتطبيق تلقيحات الأيام الأولى والنيوكاسل والغامبورو في موعدها.`,
    `• **إدارة الفقاسة:** حرارة مثالية 37.6–37.8°م ورطوبة 55% من اليوم 1 إلى 18، ثم إيقاف التقليب ورفع الرطوبة إلى 65–75% في الأيام 19–21 قبل التفقيس.`,
  ];

  if (snap.vaccinations.dueCount > 0) {
    lines.push(`• ⚠️ **أولوية حالية:** لديك **${snap.vaccinations.dueCount}** تلقيح مستحق في السجل — يُستحسن إنجازه قبل أي نقل أو إجهاد حراري.`);
  }

  return {
    text: lines.join('\n'),
    intent: 'poultry_advice',
    metrics: [
      { label: 'الدجاج البياض', value: `${snap.flock.layingHens}`, tone: 'green' },
      { label: 'الكتاكيت', value: `${snap.flock.chicks}`, tone: 'blue' },
      { label: 'متوسط الإنتاج', value: `${snap.production.avgProductionRate}%`, tone: 'amber' },
    ],
    links: [
      { label: 'جدول التلقيحات', href: '/flock' },
      { label: 'متابعة الإنتاج والحرارة', href: '/production' },
    ],
    suggestions: [
      'هل هناك تلقيحات مستحقة الآن؟',
      'كم يوماً يكفينا مخزون العلف؟',
      'أعطني ملخص الوضع العام للمزرعة',
    ],
  };
}

function buildGreetingOrFallbackReply(
  intent: 'greeting_help' | 'fallback',
  snap: FarmChatSnapshot
): ChatEngineReply {
  const s = snap.currencySymbol;
  const header =
    intent === 'greeting_help'
      ? `أهلاً بك في **المساعد الذكي لمزرعة «دجاجتي»**! 🐔\nأنا متصل مباشرة ببيانات مزرعتك وتعاونيتك في قاعدة البيانات لحظياً (${snap.today}).`
      : `لم أتمكن من ربط سؤالك بقسم محدد بدقة، لكنني مرتبط بجميع أقسام المزرعة ويمكنني الإجابة فوراً عن أي سؤال حول:`;

  const lines = [
    header,
    `• **الإنتاج والبيض:** المخزون الحالي (${fmtInt(snap.production.currentEggsStock)} بيضة) وإنتاج اليوم والبارحة.`,
    `• **القطيع والتربية:** عدد الطيور (${fmtInt(snap.flock.totalBirds)}) والأعمار والتلقيحات المستحقة (${snap.vaccinations.dueCount}).`,
    `• **الفقاسة:** الدفعات النشطة والفاقسة ونسب الخروج والإخصاب.`,
    `• **المالية والأعلاف:** المبيعات (${fmtMoney(snap.finance.totalSalesRevenue, s)})، المصاريف (${fmtMoney(snap.finance.totalExpenses, s)})، ومخزون العلف (${snap.feed.currentStockKg} كغ).`,
    `• **التعاونية والقانون 112.12:** الصندوق، المنخرطون، وعدّاد مهلة 60 يوماً لخطب التسمية.`,
  ];

  return {
    text: lines.join('\n'),
    intent,
    metrics: [
      { label: 'إجمالي الطيور', value: `${fmtInt(snap.flock.totalBirds)}`, tone: 'blue' },
      { label: 'البيض الجاهز', value: `${fmtInt(snap.production.currentEggsStock)}`, tone: 'green' },
      { label: 'صندوق التعاونية', value: fmtMoney(snap.cooperative.treasuryBalance, s), tone: 'slate' },
    ],
    links: [
      { label: 'لوحة القيادة', href: '/dashboard' },
      { label: 'التعاونية', href: '/cooperative' },
    ],
    suggestions: getDefaultChatPrompts(snap).slice(0, 4),
  };
}

/**
 * توليد رد المساعد الذكي الموثق من لقطة بيانات المزرعة الحية
 */
export function generateFarmChatReply(
  message: string,
  snapshot: FarmChatSnapshot
): ChatEngineReply {
  const intent = detectChatIntent(message);
  switch (intent) {
    case 'executive_summary':
      return buildExecutiveSummaryReply(snapshot);
    case 'eggs_production':
      return buildEggsProductionReply(snapshot);
    case 'incubator':
      return buildIncubatorReply(snapshot);
    case 'vaccination_health':
      return buildVaccinationReply(snapshot);
    case 'flock_rearing':
      return buildFlockRearingReply(snapshot);
    case 'feed_stock':
      return buildFeedStockReply(snapshot);
    case 'expenses_finance':
      return buildExpensesFinanceReply(snapshot);
    case 'debts':
      return buildDebtsReply(snapshot);
    case 'cooperative_legal':
      return buildCooperativeReply(snapshot);
    case 'investors_expansion':
      return buildInvestorsExpansionReply(snapshot);
    case 'poultry_advice':
      return buildPoultryAdviceReply(snapshot);
    case 'greeting_help':
      return buildGreetingOrFallbackReply('greeting_help', snapshot);
    default:
      return buildGreetingOrFallbackReply('fallback', snapshot);
  }
}
