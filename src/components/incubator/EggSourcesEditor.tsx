'use client';

import type { DailyProduction, IncubatorEggSourceEntry, Sale } from '@/lib/types';
import { summarizeEggSources } from '@/lib/incubator-helpers';
import { planInternalEggAllocations, computeEggInventorySummary } from '@/lib/flock-sync';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Plus, Trash2 } from 'lucide-react';

interface EggSourcesEditorProps {
  entries: IncubatorEggSourceEntry[];
  onChange: (entries: IncubatorEggSourceEntry[]) => void;
  currencySymbol?: string;
  productions?: DailyProduction[];
  sales?: Sale[];
  batchCode?: string;
  deductionStrategy?: 'newest' | 'oldest';
  onStrategyChange?: (strategy: 'newest' | 'oldest') => void;
}

export default function EggSourcesEditor({
  entries,
  onChange,
  currencySymbol = 'د.م',
  productions,
  sales,
  batchCode = 'الدفعة',
  deductionStrategy = 'newest',
  onStrategyChange,
}: EggSourcesEditorProps) {
  const safeEntries: IncubatorEggSourceEntry[] =
    entries.length > 0
      ? entries
      : [{ sourceType: 'external', sourceName: 'شراء خارجي', eggCount: 0, eggCost: 0 }];

  const summary = summarizeEggSources(safeEntries);
  const pendingInternalNeeded = safeEntries.reduce((sum, e) => {
    if (e.sourceType !== 'internal' || e.eggCount <= 0) return sum;
    const allocated = Array.isArray(e.allocatedRows)
      ? e.allocatedRows.reduce((s, r) => s + (r.count || 0), 0)
      : 0;
    return sum + (e.deductedFromProduction ? Math.max(0, e.eggCount - allocated) : e.eggCount);
  }, 0);

  const eggStockSummary =
    productions && sales ? computeEggInventorySummary(productions, sales) : null;
  const previewPlan =
    productions && sales && pendingInternalNeeded > 0
      ? planInternalEggAllocations(
          productions,
          sales,
          pendingInternalNeeded,
          batchCode,
          deductionStrategy
        )
      : null;

  function updateEntry(index: number, patch: Partial<IncubatorEggSourceEntry>) {
    const next = safeEntries.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
    onChange(next);
  }

  function addEntry() {
    onChange([
      ...safeEntries,
      { sourceType: 'external', sourceName: '', eggCount: 0, eggCost: 0 },
    ]);
  }

  function removeEntry(index: number) {
    if (safeEntries.length <= 1) return;
    onChange(safeEntries.filter((_, idx) => idx !== index));
  }

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="block text-sm font-bold text-slate-800">مصادر البيض الموضوع بالفقاسة</label>
          <p className="text-xs text-slate-500">
            يمكنك إضافة أكثر من مصدر مع تحديد عدد البيض وتكلفته، وعند اختيار «إنتاج داخلي» يُقتطع تلقائياً من مخزون وصفوف الإنتاج
          </p>
        </div>
        <button
          type="button"
          onClick={addEntry}
          className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          إضافة مصدر آخر
        </button>
      </div>

      <div className="space-y-2.5">
        {safeEntries.map((entry, idx) => (
          <div
            key={idx}
            className="grid grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-lg border border-slate-200"
          >
            <div className="col-span-6 sm:col-span-3">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">نوع المصدر</label>
              <select
                value={entry.sourceType}
                onChange={(e) => {
                  const nextType = e.target.value as 'internal' | 'external';
                  const defaultLabel = nextType === 'internal' ? 'إنتاج المزرعة' : 'شراء خارجي';
                  const prevDefault = entry.sourceType === 'internal' ? 'إنتاج المزرعة' : 'شراء خارجي';
                  updateEntry(idx, {
                    sourceType: nextType,
                    sourceName:
                      !entry.sourceName || entry.sourceName === prevDefault
                        ? defaultLabel
                        : entry.sourceName,
                  });
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
              >
                <option value="external">شراء خارجي</option>
                <option value="internal">إنتاج داخلي</option>
              </select>
            </div>

            <div className="col-span-6 sm:col-span-4">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">اسم المصدر / المورد</label>
              <input
                type="text"
                value={entry.sourceName || ''}
                onChange={(e) => updateEntry(idx, { sourceName: e.target.value })}
                placeholder={entry.sourceType === 'internal' ? 'إنتاج المزرعة' : 'مثلاً: سبع عيون / عين شقف'}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            <div className="col-span-5 sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">عدد البيض</label>
              <input
                type="number"
                min={0}
                value={entry.eggCount}
                onChange={(e) => updateEntry(idx, { eggCount: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-bold"
              />
            </div>

            <div className="col-span-5 sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">التكلفة ({currencySymbol})</label>
              <input
                type="number"
                min={0}
                step="0.1"
                value={entry.eggCost ?? 0}
                onChange={(e) => updateEntry(idx, { eggCost: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            <div className="col-span-2 sm:col-span-1 flex justify-end">
              <button
                type="button"
                onClick={() => removeEntry(idx)}
                disabled={safeEntries.length <= 1}
                title="حذف المصدر"
                className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 rounded-lg transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            {Array.isArray(entry.allocatedRows) && entry.allocatedRows.length > 0 && (
              <div className="col-span-12 pt-1.5 border-t border-slate-100 text-[11px] text-purple-800 bg-purple-50/70 rounded px-2 py-1">
                ✓ تم اقتطاعه من الإنتاج: {entry.allocatedRows.map((r) => `${formatDate(r.date)} (${r.count})`).join(' + ')}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Live Preview of Production Deduction when taking Internal Eggs */}
      {eggStockSummary && pendingInternalNeeded > 0 && (
        <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-purple-900">
              🐣 اقتطاع تلقائي من إنتاج المزرعة ({pendingInternalNeeded} بيضة)
            </span>
            {onStrategyChange && (
              <select
                value={deductionStrategy}
                onChange={(e) => onStrategyChange(e.target.value as 'newest' | 'oldest')}
                className="px-2 py-1 border border-purple-300 rounded bg-white text-[11px] font-medium text-purple-900"
              >
                <option value="newest">الأحدث (الأطزج للتفقيس أولاً)</option>
                <option value="oldest">الأقدم أولاً (FIFO)</option>
              </select>
            )}
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-purple-800">
            <span>المتوفر حالياً: <strong>{eggStockSummary.currentEggsStock} بيضة</strong></span>
            {previewPlan && (
              <>
                <span>سيتم اقتطاع: <strong>{previewPlan.allocatedTotal} بيضة</strong></span>
                <span>المتبقي بعد الاقتطاع: <strong>{Math.max(0, eggStockSummary.currentEggsStock - previewPlan.allocatedTotal)} بيضة</strong></span>
              </>
            )}
          </div>
          {previewPlan && previewPlan.allocations.length > 0 && (
            <div className="text-[11px] text-purple-900 bg-white/80 rounded p-2 border border-purple-100">
              <span className="font-bold">الصفوف المحددة للتفقيس: </span>
              {previewPlan.allocations.map((a) => `${formatDate(a.date)} (${a.takenCount})`).join(' + ')}
            </div>
          )}
          {previewPlan && previewPlan.shortfall > 0 && (
            <p className="text-[11px] text-red-700 font-bold">
              ⚠️ المتوفر غير المباع في سجلات الإنتاج أقل بمقدار {previewPlan.shortfall} بيضة.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
        <span className="font-bold text-slate-700">
          إجمالي البيض من المصادر: <span className="text-blue-700">{summary.eggCount} بيضة</span>
        </span>
        <span className="font-bold text-slate-700">
          إجمالي التكلفة: <span className="text-emerald-700">{formatCurrency(summary.eggCost, currencySymbol)}</span>
        </span>
      </div>
    </div>
  );
}
