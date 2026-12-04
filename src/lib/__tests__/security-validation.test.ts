import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  extractPlainTextFromHtml,
  sanitizeCooperativeHtml,
  sanitizeFilename,
} from '../html-sanitize';
import { parsePositiveIntId, validateDbPayload } from '../validation';

describe('security hardening — تعقيم XSS والتحقق الصارم بـ Zod في /api/db', () => {
  it('يرمّز النصوص الخطرة ويعقم HTML في وثائق التعاونية', () => {
    const xssPayload = '<script>alert("xss")</script><img src=x onerror="steal()">';
    const escaped = escapeHtml(xssPayload);
    expect(escaped).not.toContain('<script>');
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped).toContain('&quot;xss&quot;');

    const cleanedHtml = sanitizeCooperativeHtml(
      '<p>نص آمن</p><script>evil()</script><div onclick="hack()">محتوى</div>'
    );
    expect(cleanedHtml).toContain('نص آمن');
    expect(cleanedHtml).not.toContain('<script>');
    expect(cleanedHtml).not.toContain('onclick=');

    expect(extractPlainTextFromHtml('<p>مرحباً <strong>بكم</strong></p><script>bad()</script>')).toContain(
      'مرحباً بكم'
    );
    expect(sanitizeFilename('doc/..\\evil:name?.doc')).toBe('doc-..-evil-name-.doc');
  });

  it('يتحقق من صحة المعرفات الرقمية الصحيحة الموجبة ويرفض القيم المشوهة', () => {
    expect(parsePositiveIntId('1')).toBe(1);
    expect(parsePositiveIntId(' 42 ')).toBe(42);
    expect(parsePositiveIntId('0')).toBeNull();
    expect(parsePositiveIntId('-3')).toBeNull();
    expect(parsePositiveIntId('1.5')).toBeNull();
    expect(parsePositiveIntId('NaN')).toBeNull();
    expect(parsePositiveIntId('1abc')).toBeNull();
    expect(parsePositiveIntId(null)).toBeNull();
  });

  it('يرفض الموارد غير المعروفة والقيم السالبة ويزيل الحقول غير المسموح بها (Mass Assignment)', () => {
    expect(validateDbPayload('users', { username: 'admin' }, 'create').ok).toBe(false);
    expect(validateDbPayload(null, {}, 'create').ok).toBe(false);

    const invalidSale = validateDbPayload(
      'sales',
      {
        date: '2026-12-04',
        type: 'eggs',
        quantity: 10,
        unitType: 'unit',
        unitPrice: -5,
        total: -50,
      },
      'create'
    );
    expect(invalidSale.ok).toBe(false);

    const validWithExtra = validateDbPayload(
      'customers',
      {
        id: 999,
        createdAt: '2026-01-01',
        name: 'زبون 1',
        phone: '0600000000',
        injectedAdminFlag: true,
      },
      'create'
    );
    expect(validWithExtra.ok).toBe(true);
    if (validWithExtra.ok) {
      expect(validWithExtra.data).toEqual({
        name: 'زبون 1',
        phone: '0600000000',
      });
      expect('id' in validWithExtra.data).toBe(false);
      expect('injectedAdminFlag' in validWithExtra.data).toBe(false);
    }
  });

  it('يتحقق من تناسق درجات الحرارة في dailyProduction ومن تحديثات التعديل الجزئي', () => {
    const badTemp = validateDbPayload(
      'dailyProduction',
      {
        date: '2026-12-04',
        activeHenCount: 10,
        totalEggsCollected: 8,
        netSaleableEggs: 8,
        productionRate: 80,
        minTemp: 30,
        maxTemp: 15,
      },
      'create'
    );
    expect(badTemp.ok).toBe(false);

    const validZeroTemp = validateDbPayload(
      'dailyProduction',
      {
        date: '2026-12-04',
        activeHenCount: 10,
        totalEggsCollected: 8,
        netSaleableEggs: 8,
        productionRate: 80,
        minTemp: 0,
        maxTemp: 12,
      },
      'create'
    );
    expect(validZeroTemp.ok).toBe(true);

    const partialTempUpdate = validateDbPayload(
      'dailyProduction',
      { minTemp: -2.5, maxTemp: 8 },
      'update'
    );
    expect(partialTempUpdate.ok).toBe(true);
  });

  it('يقبل التعديلات السالبة في feedMovements ويرفض الحقول المزورة في cooperativeProfile', () => {
    const validAdj = validateDbPayload(
      'feedMovements',
      {
        date: '2026-12-04',
        movementType: 'adjustment',
        feedType: 'layer',
        quantityKg: -12.5,
        cost: 0,
      },
      'create'
    );
    expect(validAdj.ok).toBe(true);

    const coopUpdate = validateDbPayload(
      'cooperativeProfile',
      {
        foundingDocsConfig: {
          coopName: 'مراعي الوادي',
          totalCapital: 1000,
          creationStepsStatus: {
            name_approval: true,
            docs_preparation: false,
          },
        },
        evilExtra: 'drop table',
      },
      'update'
    );
    expect(coopUpdate.ok).toBe(true);
    if (coopUpdate.ok) {
      expect('evilExtra' in coopUpdate.data).toBe(false);
    }
  });
});
