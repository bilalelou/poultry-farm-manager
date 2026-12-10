import { describe, expect, it } from 'vitest';
import {
  detectChatIntent,
  generateFarmChatReply,
  getDefaultChatPrompts,
  normalizeArabicText,
  type FarmChatSnapshot,
} from '../chatbot-engine';

function createMockSnapshot(): FarmChatSnapshot {
  return {
    generatedAt: '2026-12-10T21:00:00.000Z',
    today: '2026-12-10',
    yesterday: '2026-12-09',
    currencySymbol: 'د.م',
    flock: {
      totalBirds: 104,
      layingHens: 10,
      pullets: 22,
      roosters: 5,
      chicks: 67,
      broilers: 0,
      groups: [
        {
          id: 1,
          name: 'القطيع البياض الرئيسي',
          category: 'layers',
          headCount: 10,
          malesCount: 0,
          femalesCount: 10,
          ageWeeks: 26,
          housing: 'عنبر 1',
          healthStatus: 'ممتازة',
        },
        {
          id: 4,
          name: 'كتاكيت فقاسة F2611-01',
          category: 'chicks',
          headCount: 67,
          malesCount: 0,
          femalesCount: 67,
          ageWeeks: 0,
          housing: 'حضّانة الكتاكيت',
          healthStatus: 'ممتازة',
        },
      ],
    },
    production: {
      totalRecords: 16,
      yesterdayDate: '2026-12-09',
      yesterdayEggs: 8,
      yesterdayRate: 80,
      todayDate: '2026-12-10',
      todayEggs: null,
      todayRate: null,
      latestDate: '2026-12-09',
      latestEggs: 8,
      totalNetSaleableEggs: 95,
      totalSoldEggsUnits: 30,
      currentEggsStock: 65,
      availableTrays: 2,
      availableLooseEggs: 5,
      estimatedStockValue: 130,
      avgProductionRate: 62.5,
    },
    incubator: {
      capacity: 605,
      activeCount: 0,
      hatchedCount: 1,
      totalEggsInActive: 0,
      batches: [
        {
          id: 17,
          batchCode: 'F2611-01',
          startDate: '2026-11-18',
          day: 22,
          phaseLabel: 'تم الفقس',
          status: 'hatched',
          eggCount: 71,
          fertilizedCount: 68,
          fertilityRate: 95.8,
          hatchedChicks: 67,
          overallHatchRate: 94.4,
          fertileHatchRate: 98.5,
          overdueDays: 0,
          isOverdue: false,
          syncedToFlock: true,
          syncedToRearing: true,
        },
      ],
    },
    rearing: {
      activeCount: 2,
      completedCount: 0,
      totalActiveBirds: 89,
      batches: [
        {
          id: 1,
          batchCode: 'ATK-2611',
          startDate: '2026-10-20',
          ageWeeks: 20,
          daysToWeek21: 7,
          currentCount: 22,
          malesCount: 2,
          femalesCount: 20,
          status: 'rearing',
        },
      ],
    },
    vaccinations: {
      totalRecords: 1,
      completedScheduledCount: 1,
      dueCount: 1,
      upcomingCount: 1,
      dueItems: [
        {
          targetName: 'كتاكيت فقاسة F2611-01',
          weekNumber: 1,
          vaccineName: 'هيتشنر B1 / نيوكاسل',
          scheduledDate: '2026-12-10',
          daysDelta: 0,
          state: 'due',
        },
      ],
      recentCompleted: [
        {
          date: '2026-12-09',
          targetName: 'كتاكيت فقاسة F2611-01',
          vaccineName: 'أدوية استقبال + فيتامينات',
          recordType: 'treatment',
        },
      ],
    },
    feed: {
      currentStockKg: 60,
      dailyConsumptionKg: 4.5,
      daysRemaining: 13,
      estimatedStockValue: 300,
      stockByType: { starter: 10, grower: 0, preLayer: 0, layer: 50 },
      unloggedDaysTotal: 0,
    },
    finance: {
      totalSalesRevenue: 60,
      totalExpenses: 6600.5,
      foundationExpenses: 4260,
      operationalExpenses: 2340.5,
      capitalExpenses: 4260,
      netCashPosition: -6540.5,
      todayExpensesTotal: 50,
      recentExpenses: [
        {
          date: '2026-12-10',
          description: 'مصاريف تنبر ديال المحكمة',
          total: 50,
          category: 'other',
          scope: 'foundation',
        },
      ],
      customerReceivablesTotal: 0,
      unpaidSalesCount: 0,
      payableRemainingTotal: 0,
      unpaidPayablesCount: 0,
    },
    investors: {
      count: 2,
      totalInvested: 4000,
      assetsTotalValue: 8500,
      valuationItemsCount: 6,
    },
    cooperative: {
      name: 'تعاونية مراعي الوادي',
      membersCount: 5,
      activeMembersCount: 5,
      paidCapitalTotal: 1000,
      treasuryBalance: 840,
      inflowsTotal: 1000,
      outflowsTotal: 160,
      recentTransactions: [
        {
          date: '2026-12-10',
          description: 'مصاريف تنبر ديال المحكمة',
          amount: 50,
          type: 'admin_expense',
        },
      ],
      deadlineCountdown: {
        issueDate: '2026-11-25',
        deadlineDate: '2027-01-24',
        elapsedDays: 15,
        remainingDays: 45,
        isExpired: false,
        isUrgent: false,
      },
    },
    expansion: {
      savedPlansCount: 1,
      latestPlanName: 'خطة 500 دجاجة',
      targetMonthlyProfit: 5000,
      durationMonths: 12,
    },
    system: {
      unresolvedErrorsCount: 0,
    },
  };
}

describe('chatbot-engine — تطبيع النصوص والردود الحية', () => {
  it('يطبع الهمزات والتاء المربوطة والحركات بشكل صحيح', () => {
    expect(normalizeArabicText('إِنْتَاجٌ أَمْسِ للتَّعاوُنيَّةِ')).toBe('انتاج امس للتعاونيه');
  });

  it('يميز النوايا المختلفة للدارجة والعربية الفصحى بدقة', () => {
    expect(detectChatIntent('كم لدينا من البيض وإنتاج البارحة؟')).toBe('eggs_production');
    expect(detectChatIntent('شنو حالة الفقاسة ونسبة الفقس؟')).toBe('incubator');
    expect(detectChatIntent('هل هناك تلقيحات متأخرة؟')).toBe('vaccination_health');
    expect(detectChatIntent('كم بقي في مخزون العلف الديمارج؟')).toBe('feed_stock');
    expect(detectChatIntent('شحال باقي لمهلة التسمية ومصاريف تنبر المحكمة للتعاونية؟')).toBe('cooperative_legal');
    expect(detectChatIntent('أعطني ملخص الوضع العام اليوم')).toBe('executive_summary');
  });

  it('يجيب بأرقام دقيقة عن مخزون البيض وإنتاج البارحة', () => {
    const snap = createMockSnapshot();
    const reply = generateFarmChatReply('كم بيضة جاهزة للبيع وما إنتاج البارحة؟', snap);
    expect(reply.intent).toBe('eggs_production');
    expect(reply.text).toContain('65 بيضة');
    expect(reply.text).toContain('8 بيضات');
    expect(reply.text).toContain('2026-12-09');
    expect(reply.links.some((l) => l.href === '/production')).toBe(true);
  });

  it('يجيب بتفاصيل التعاونية والعد التنازلي ومصاريف التنبر', () => {
    const snap = createMockSnapshot();
    const reply = generateFarmChatReply('ما وضعية التعاونية وعدّاد مهلة التسمية؟', snap);
    expect(reply.intent).toBe('cooperative_legal');
    expect(reply.text).toContain('840 د.م');
    expect(reply.text).toContain('45 يوماً');
    expect(reply.text).toContain('مصاريف تنبر ديال المحكمة');
  });

  it('ينشئ اقتراحات ديناميكية وتبرز تنبيه التلقيح عند وجود مستحقات', () => {
    const snap = createMockSnapshot();
    const prompts = getDefaultChatPrompts(snap);
    expect(prompts.length).toBeGreaterThan(0);
    expect(prompts[0]).toContain('1 تلقيح مستحق');

    const fallbackReply = generateFarmChatReply('كلام غير معروف xyz', snap);
    expect(fallbackReply.intent).toBe('fallback');
    expect(fallbackReply.suggestions.length).toBeGreaterThan(0);
  });
});
