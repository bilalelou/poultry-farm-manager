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
  Alert,
  ChickReservation,
} from './types';
import { db as localDexieDb } from './db-local';
import { logSystemEvent } from './logger';
import { DEFAULT_SETTINGS } from './constants';
import { extractErrorMessage } from './error-utils';

export { DEFAULT_SETTINGS, extractErrorMessage };

export class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class ApiHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export { extractErrorMessage as extractUserErrorMessage } from './error-utils';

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
    let errDetail = res.statusText || `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) errDetail = body.error;
    } catch (parseErr) {
      console.warn(`Non-JSON API error response for ${resource}:`, parseErr);
    }
    if (!resource.startsWith('systemLogs')) {
      logSystemEvent({
        level: 'error',
        source: 'api',
        message: `فشل الاتصال بـ ${resource} (${res.status})`,
        details: errDetail,
      });
    }
    throw new ApiHttpError(errDetail, res.status);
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

function createNoopLocalTable<T>(): DexieTableLike<T> {
  return {
    toArray: async () => [],
    get: async () => undefined,
    add: async () => 0,
    update: async () => undefined,
    delete: async () => undefined,
    clear: async () => undefined,
    count: async () => 0,
  };
}

function canFallbackOfflineRead(err: unknown, hasLocalBackup: boolean): boolean {
  if (!hasLocalBackup) return false;
  return !(err instanceof UnauthorizedError) && !(err instanceof ApiHttpError);
}

function createTableHandler<T extends { id?: number }>(
  resource: string,
  localTable?: DexieTableLike<T>
) {
  const hasLocalBackup = Boolean(localTable);
  const fallbackTable = localTable ?? createNoopLocalTable<T>();

  return {
    toArray: async (): Promise<T[]> => {
      try {
        return await fetchApi<T[]>(resource);
      } catch (err) {
        if (err instanceof UnauthorizedError) return [];
        if (canFallbackOfflineRead(err, hasLocalBackup)) {
          return await fallbackTable.toArray();
        }
        throw err;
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
        if (canFallbackOfflineRead(err, hasLocalBackup) && fallbackTable.get) {
          return await fallbackTable.get(id as never);
        }
        throw err;
      }
    },
    add: async (data: TableRecordInput<T>): Promise<number> => {
      const created = await fetchApi<T>(resource, {
        method: 'POST',
        body: JSON.stringify(data),
      });
      return created.id ?? 0;
    },
    bulkAdd: async (dataArr: Array<TableRecordInput<T>>): Promise<unknown> => {
      for (const item of dataArr) {
        await fetchApi(resource, {
          method: 'POST',
          body: JSON.stringify(item),
        });
      }
      return undefined;
    },
    update: async (id: number | undefined, data: TableRecordInput<T>): Promise<unknown> => {
      if (id === undefined) return undefined;
      return await fetchApi(`${resource}&id=${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    },
    delete: async (id: number): Promise<unknown> => {
      return await fetchApi(`${resource}&id=${id}`, { method: 'DELETE' });
    },
    clear: async (): Promise<unknown> => {
      return await fetchApi(`${resource}&clear=true`, { method: 'DELETE' });
    },
    count: async (): Promise<number> => {
      try {
        const all = await fetchApi<T[]>(resource);
        return all.length;
      } catch (err) {
        if (err instanceof UnauthorizedError) return 0;
        if (canFallbackOfflineRead(err, hasLocalBackup)) {
          return await fallbackTable.count();
        }
        throw err;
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
            if (canFallbackOfflineRead(err, hasLocalBackup) && fallbackTable.orderBy) {
              return await fallbackTable.orderBy(key).reverse().toArray();
            }
            throw err;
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
          if (canFallbackOfflineRead(err, hasLocalBackup) && fallbackTable.orderBy) {
            return await fallbackTable.orderBy(key).toArray();
          }
          throw err;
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
            if (canFallbackOfflineRead(err, hasLocalBackup) && fallbackTable.where) {
              return await fallbackTable.where(key).equals(val as never).sortBy(sortKey);
            }
            throw err;
          }
        },
        delete: async (): Promise<unknown> => {
          return await fetchApi(`${resource}&${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`, {
            method: 'DELETE',
          });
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
          if (canFallbackOfflineRead(err, hasLocalBackup) && fallbackTable.toCollection) {
            return await fallbackTable.toCollection().first();
          }
          throw err;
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
  flockGroups: createTableHandler<FlockGroup>('flockGroups'),
  investors: createTableHandler<Investor>('investors'),
  valuationItems: createTableHandler<ValuationItem>('valuationItems'),
  expansionPlans: createTableHandler<ExpansionPlan>('expansionPlans', localDexieDb.expansionPlans),
  expansionPlanMonths: createTableHandler<ExpansionPlanMonth>('expansionPlanMonths', localDexieDb.expansionPlanMonths),
  cooperativeProfile: createTableHandler<CooperativeProfile>('cooperativeProfile'),
  cooperativeMembers: createTableHandler<CooperativeMember>('cooperativeMembers'),
  cooperativeTransactions: createTableHandler<CooperativeTransaction>('cooperativeTransactions'),
  cooperativeMeetings: createTableHandler<CooperativeMeeting>('cooperativeMeetings'),
  customers: createTableHandler<Customer>('customers'),
  debtPayments: createTableHandler<DebtPayment>('debtPayments'),
  payableDebts: createTableHandler<PayableDebt>('payableDebts'),
  payablePayments: createTableHandler<PayablePayment>('payablePayments'),
  feedMovements: createTableHandler<FeedMovement>('feedMovements'),
  systemLogs: createTableHandler<SystemLog>('systemLogs'),
  flockMovements: createTableHandler<FlockMovement>('flockMovements'),
  vaccinationRecords: createTableHandler<VaccinationRecord>('vaccinationRecords'),
  alerts: createTableHandler<Alert>('alerts', localDexieDb.alerts),
  chickReservations: createTableHandler<ChickReservation>('chickReservations'),
};

export async function getSettings(): Promise<Settings> {
  try {
    const s = await db.settings.toCollection().first();
    if (s) return s;
  } catch (err) {
    console.warn('Failed to fetch settings, falling back to defaults:', err);
  }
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
  } catch (err) {
    console.warn('Failed clearing Dexie offline cache:', err);
  }
  try {
    localStorage.removeItem('dismissed_farm_alerts');
    localStorage.removeItem('farm_local_system_logs');
  } catch (err) {
    console.warn('Failed clearing alert/log keys from localStorage:', err);
  }
}
