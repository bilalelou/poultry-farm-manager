'use client';

import type { IncubatorEggSourceEntry } from '@/lib/types';
import { summarizeEggSources } from '@/lib/incubator-helpers';
import { formatCurrency } from '@/lib/utils';
import { Plus, Trash2 } from 'lucide-react';

interface EggSourcesEditorProps {
  entries: IncubatorEggSourceEntry[];
  onChange: (entries: IncubatorEggSourceEntry[]) => void;
  currencySymbol?: string;
}

export default function EggSourcesEditor({
  entries,
  onChange,
  currencySymbol = 'د.م',
}: EggSourcesEditorProps) {
  const safeEntries: IncubatorEggSourceEntry[] =
    entries.length > 0
      ? entries
      : [{ sourceType: 'external', sourceName: 'شراء خارجي', eggCount: 0, eggCost: 0 }];

  const summary = summarizeEggSources(safeEntries);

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
            يمكنك إضافة أكثر من مصدر مع تحديد عدد البيض وتكلفته لكل مصدر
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
                placeholder={entry.sourceType === 'internal' ? 'إنتاج المزرعة' : 'مثلاً: مورد سيدي قاسم'}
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
          </div>
        ))}
      </div>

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
