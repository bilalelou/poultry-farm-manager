// ============================================================
// عميل قاعدة البيانات المتوافق بالكامل مع واجهات Dexie والمتصل بـ PostgreSQL
// ============================================================

import type {
  Settings,
  IncubatorBatch,
  RearingBatch,
  RearingWeeklyLog,
  DailyProduction,
  Sale,
  Expense,
  FlockGroup,
  Investor,
  ValuationItem,
  ExpansionPlan,
  ExpansionPlanMonth,
  CooperativeProfile,
  CooperativeMember,
  CooperativeTransaction,
  CooperativeMeeting,
  Customer,
  DebtPayment,
  PayableDebt,
  PayablePayment,
  FeedMovement,
  SystemLog,
  FlockMovement,
  VaccinationRecord,
} from './types';
import { db as localDexieDb } from './db-local';
import { logSystemEvent } from './logger';

class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

async function fetchApi<T>(resource: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`/api/db?resource=${resource}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  if (res.status === 401) {
    void clearLocalOfflineCache();
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace(`/login?next=${next}`);
    }
    throw new UnauthorizedError('غير مصرح — يرجى تسجيل الدخول أولاً');
  }
  if (!res.ok) {
    let errDetail = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) errDetail = body.error;
    } catch { }
    if (!resource.startsWith('systemLogs')) {
      logSystemEvent({
        level: 'error',
        source: 'api',
        message: `فشل الاتصال بـ ${resource} (${res.status})`,
        details: errDetail,
      });
    }
    throw new Error(`API Error: ${errDetail}`);
  }
  return res.json();
}

type TableRecordInput<T> = {
  [K in keyof T]?: NonNullable<T[K]> extends Array<infer U>
  ? Array<{ [P in keyof U]?: U[P] | null }>
  : T[K] | null;
};

interface DexieTableLike<T> {
  toArray: () => Promise<T[]>;
  get?: (id: never) => Promise<T | undefined>;
  add?: (data: never) => Promise<unknown>;
  bulkAdd?: (dataArr: never[]) => Promise<unknown>;
  update?: (id: never, data: never) => Promise<unknown>;
  delete?: (id: never) => Promise<unknown>;
  clear?: () => Promise<unknown>;
  count: () => Promise<number>;
  orderBy?: (key: string) => {
    reverse: () => { toArray: () => Promise<T[]> };
    toArray: () => Promise<T[]>;
  };
  where?: (key: string) => {
    equals: (val: never) => {
      sortBy: (sortKey: string) => Promise<T[]>;
      delete: () => Promise<unknown>;
    };
  };
  toCollection?: () => { first: () => Promise<T | undefined> };
}

function createTableHandler<T extends { id?: number }>(resource: string, localTable: DexieTableLike<T>) {
  return {
    toArray: async (): Promise<T[]> => {
      try {
        return await fetchApi<T[]>(resource);
      } catch (err) {
        if (err instanceof UnauthorizedError) return [];
        return await localTable.toArray();
      }
    },
    get: async (id: number | string): Promise<T | undefined> => {
      try {
        const all = await fetchApi<T[]>(resource);
        return all.find((item) => {
          const rec = item as T & { batchCode?: string; name?: string };
          return rec.id === Number(id) || (typeof id === 'string' && (rec.batchCode === id || rec.name === id));
        });
      } catch (err) {
        if (err instanceof UnauthorizedError) return undefined;
        return localTable.get ? await localTable.get(id as never) : undefined;
      }
    },
    add: async (data: TableRecordInput<T>): Promise<number> => {
      try {
        const created = await fetchApi<T>(resource, {
          method: 'POST',
          body: JSON.stringify(data),
        });
        return created.id ?? 0;
      } catch (err) {
        if (err instanceof UnauthorizedError) throw err;
        return localTable.add ? Number(await localTable.add(data as never)) || 0 : 0;
      }
    },
    bulkAdd: async (dataArr: Array<TableRecordInput<T>>): Promise<unknown> => {
      for (const item of dataArr) {
        await fetchApi(resource, {
          method: 'POST',
          body: JSON.stringify(item),
        }).catch((err) => {
          if (err instanceof UnauthorizedError) throw err;
        });
      }
      return localTable.bulkAdd ? localTable.bulkAdd(dataArr as never[]).catch(() => { }) : undefined;
    },
    update: async (id: number | undefined, data: TableRecordInput<T>): Promise<unknown> => {
      if (id === undefined) return;
      try {
        return await fetchApi(`${resource}&id=${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } catch (err) {
        if (err instanceof UnauthorizedError) throw err;
        return localTable.update ? await localTable.update(id as never, data as never) : undefined;
      }
    },
    delete: async (id: number): Promise<unknown> => {
      try {
        return await fetchApi(`${resource}&id=${id}`, { method: 'DELETE' });
      } catch (err) {
        if (err instanceof UnauthorizedError) throw err;
        return localTable.delete ? await localTable.delete(id as never) : undefined;
      }
    },
    clear: async (): Promise<unknown> => {
      try {
        await fetchApi(`${resource}&clear=true`, { method: 'DELETE' });
      } catch (err) {
        if (err instanceof UnauthorizedError) throw err;
      }
      return localTable.clear ? localTable.clear() : Promise.resolve();
    },
    count: async (): Promise<number> => {
      try {
        const all = await fetchApi<T[]>(resource);
        return all.length;
      } catch (err) {
        if (err instanceof UnauthorizedError) return 0;
        return await localTable.count();
      }
    },
    orderBy: (key: string) => ({
      reverse: () => ({
        toArray: async (): Promise<T[]> => {
          try {
            const all = await fetchApi<T[]>(resource);
            return all.sort((a, b) => {
              const av = (a as Record<string, unknown>)[key];
              const bv = (b as Record<string, unknown>)[key];
              return String(bv ?? '') > String(av ?? '') ? 1 : -1;
            });
          } catch (err) {
            if (err instanceof UnauthorizedError) return [];
            return localTable.orderBy ? await localTable.orderBy(key).reverse().toArray() : [];
          }
        },
      }),
      toArray: async (): Promise<T[]> => {
        try {
          const all = await fetchApi<T[]>(resource);
          return all.sort((a, b) => {
            const av = (a as Record<string, unknown>)[key];
            const bv = (b as Record<string, unknown>)[key];
            return String(av ?? '') > String(bv ?? '') ? 1 : -1;
          });
        } catch (err) {
          if (err instanceof UnauthorizedError) return [];
          return localTable.orderBy ? await localTable.orderBy(key).toArray() : [];
        }
      },
    }),
    where: (key: string) => ({
      equals: (val: unknown) => ({
        sortBy: async (sortKey: string): Promise<T[]> => {
          try {
            return await fetchApi<T[]>(`${resource}&${key}=${val}`);
          } catch (err) {
            if (err instanceof UnauthorizedError) return [];
            return localTable.where ? await localTable.where(key).equals(val as never).sortBy(sortKey) : [];
          }
        },
        delete: async (): Promise<unknown> => {
          try {
            return localTable.where ? await localTable.where(key).equals(val as never).delete() : undefined;
          } catch {
            return undefined;
          }
        },
      }),
    }),
    toCollection: () => ({
      first: async (): Promise<T | undefined> => {
        try {
          const res = await fetchApi<T | T[]>(resource);
          return Array.isArray(res) ? res[0] : res;
        } catch (err) {
          if (err instanceof UnauthorizedError) return undefined;
          return localTable.toCollection ? await localTable.toCollection().first() : undefined;
        }
      },
    }),
  };
}

export const db = {
  settings: createTableHandler<Settings>('settings', localDexieDb.settings),
  incubatorBatches: createTableHandler<IncubatorBatch>('incubatorBatches', localDexieDb.incubatorBatches),
  rearingBatches: createTableHandler<RearingBatch>('rearingBatches', localDexieDb.rearingBatches),
  rearingWeeklyLogs: createTableHandler<RearingWeeklyLog>('rearingWeeklyLogs', localDexieDb.rearingWeeklyLogs),
  dailyProduction: createTableHandler<DailyProduction>('dailyProduction', localDexieDb.dailyProduction),
  sales: createTableHandler<Sale>('sales', localDexieDb.sales),
  expenses: createTableHandler<Expense>('expenses', localDexieDb.expenses),
  flockGroups: createTableHandler<FlockGroup>('flockGroups', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  investors: createTableHandler<Investor>('investors', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  valuationItems: createTableHandler<ValuationItem>('valuationItems', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  expansionPlans: createTableHandler<ExpansionPlan>('expansionPlans', localDexieDb.expansionPlans),
  expansionPlanMonths: createTableHandler<ExpansionPlanMonth>('expansionPlanMonths', localDexieDb.expansionPlanMonths),
  cooperativeProfile: createTableHandler<CooperativeProfile>('cooperativeProfile', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  cooperativeMembers: createTableHandler<CooperativeMember>('cooperativeMembers', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  cooperativeTransactions: createTableHandler<CooperativeTransaction>('cooperativeTransactions', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  cooperativeMeetings: createTableHandler<CooperativeMeeting>('cooperativeMeetings', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  customers: createTableHandler<Customer>('customers', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  debtPayments: createTableHandler<DebtPayment>('debtPayments', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  payableDebts: createTableHandler<PayableDebt>('payableDebts', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  payablePayments: createTableHandler<PayablePayment>('payablePayments', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  feedMovements: createTableHandler<FeedMovement>('feedMovements', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  systemLogs: createTableHandler<SystemLog>('systemLogs', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  flockMovements: createTableHandler<FlockMovement>('flockMovements', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  vaccinationRecords: createTableHandler<VaccinationRecord>('vaccinationRecords', {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 1,
    update: async () => { },
    delete: async () => { },
    clear: async () => { },
    count: async () => 0,
  }),
  alerts: localDexieDb.alerts,
};

export const DEFAULT_SETTINGS: Settings = {
  incubatorCapacity: 605,
  feedPrices: { starter: 5.5, grower: 5.0, preLayer: 5.0, layer: 5.0 },
  dailyFeedConsumption: { starter: 25, grower: 65, preLayer: 90, layer: 110 },
  sellingPrices: { egg: 1.5, tray: 45, fertilizedEgg: 3.5, chick: 7.0, culledHen: 40, maleBroiler: 30, manure: 15 },
  marketReadyHenPrice: 75,
  targetRates: { fertility: 85, hatch: 80, production: 75, maxMortality: 5 },
  housingDensity: 6,
  incubatorElectricityCost: 60,
  incubatorCleaningCost: 20,
  currency: 'MAD',
  currencySymbol: 'د.م',
};

export async function getSettings(): Promise<Settings> {
  const s = await db.settings.toCollection().first();
  if (s) return s;
  return DEFAULT_SETTINGS;
}

export async function updateSettings(updates: Partial<Settings>): Promise<void> {
  const settings = await getSettings();
  if (settings.id) {
    await db.settings.update(settings.id, updates);
  }
}

export async function clearLocalOfflineCache(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await Promise.all([
      localDexieDb.settings.clear(),
      localDexieDb.incubatorBatches.clear(),
      localDexieDb.rearingBatches.clear(),
      localDexieDb.rearingWeeklyLogs.clear(),
      localDexieDb.dailyProduction.clear(),
      localDexieDb.sales.clear(),
      localDexieDb.expenses.clear(),
      localDexieDb.expansionPlans.clear(),
      localDexieDb.expansionPlanMonths.clear(),
      localDexieDb.alerts.clear(),
    ]);
  } catch {}
  try {
    localStorage.removeItem('dismissed_farm_alerts');
    localStorage.removeItem('farm_local_system_logs');
  } catch {}
}
