// ============================================================
// مخططات التحقق الصارم (Zod Allowlists) لجميع موارد /api/db و/api/backup
// تمنع Mass Assignment وتتحقق من الأنواع والنطاقات الرقمية وصحة المعرفات
// ============================================================

import { z } from 'zod';

const nonNegNum = z.number().finite().min(0);
const finiteNum = z.number().finite();
const nonNegInt = z.number().int().min(0);
const posInt = z.number().int().positive();
const str = (max: number = 500) => z.string().max(max);
const nonEmptyStr = (max: number = 500) => z.string().trim().min(1).max(max);
const dateStr = z
  .string()
  .trim()
  .min(4)
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD');
const tempVal = z.number().finite().min(-40).max(65);

export function parsePositiveIntId(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const parsed = Number(raw.trim());
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

const feedByPhaseSchema = z.object({
  starter: nonNegNum,
  grower: nonNegNum,
  preLayer: nonNegNum,
  layer: nonNegNum,
});

const sellingPricesSchema = z.object({
  egg: nonNegNum,
  tray: nonNegNum,
  fertilizedEgg: nonNegNum,
  chick: nonNegNum,
  culledHen: nonNegNum,
  maleBroiler: nonNegNum,
  manure: nonNegNum,
});

const targetRatesSchema = z.object({
  fertility: nonNegNum.max(100),
  hatch: nonNegNum.max(100),
  production: nonNegNum.max(100),
  maxMortality: nonNegNum.max(100),
});

export const settingsCreateSchema = z.object({
  incubatorCapacity: posInt.max(1_000_000),
  feedPrices: feedByPhaseSchema,
  dailyFeedConsumption: feedByPhaseSchema,
  sellingPrices: sellingPricesSchema,
  marketReadyHenPrice: nonNegNum,
  targetRates: targetRatesSchema,
  housingDensity: nonNegNum.max(1000).optional(),
  incubatorElectricityCost: nonNegNum.optional(),
  incubatorCleaningCost: nonNegNum.optional(),
  currency: nonEmptyStr(16),
  currencySymbol: nonEmptyStr(16),
});

const incubatorEggAllocationSchema = z.object({
  productionId: posInt,
  date: dateStr,
  count: nonNegInt,
});

const incubatorEggSourceEntrySchema = z.object({
  sourceType: z.enum(['internal', 'external']),
  sourceName: str(160).optional(),
  eggCount: nonNegInt.max(1_000_000),
  eggCost: nonNegNum.optional(),
  deductedFromProduction: z.boolean().optional(),
  allocatedRows: z.array(incubatorEggAllocationSchema).max(200).optional(),
});

export const incubatorBatchCreateSchema = z.object({
  batchCode: nonEmptyStr(80),
  startDate: dateStr,
  eggCount: nonNegInt.max(1_000_000),
  eggSource: z.enum(['internal', 'external', 'mixed']),
  eggSources: z.array(incubatorEggSourceEntrySchema).max(50).nullish(),
  eggCost: nonNegNum,
  fertilizedCount: nonNegInt.nullish(),
  fertilityRate: nonNegNum.max(100).nullish(),
  hatchedChicks: nonNegInt.nullish(),
  spoiledEggs: nonNegInt.nullish(),
  hatchRate: nonNegNum.max(100).nullish(),
  electricityCost: nonNegNum.optional(),
  cleaningCost: nonNegNum.optional(),
  totalCost: nonNegNum.nullish(),
  costPerChick: nonNegNum.nullish(),
  status: z.enum(['incubating', 'hatched', 'transferred']).optional(),
  linkedRearingBatchId: posInt.nullish(),
  notes: str(2000).nullish(),
});

export const rearingBatchCreateSchema = z.object({
  batchCode: nonEmptyStr(80),
  incubatorBatchId: posInt.nullish(),
  startDate: dateStr,
  initialChickCount: nonNegInt.max(1_000_000),
  initialCostPerChick: nonNegNum,
  currentHealthyCount: nonNegInt.nullish(),
  mortalityCount: nonNegInt.nullish(),
  malesCount: nonNegInt.nullish(),
  currentAgeWeeks: nonNegInt.max(500).nullish(),
  ageReferenceDate: str(40).nullish(),
  status: z.enum(['rearing', 'completed', 'transferred']).optional(),
  autoTransferToProduction: z.boolean().optional(),
  notes: str(2000).nullish(),
});

export const rearingWeeklyLogCreateSchema = z.object({
  rearingBatchId: posInt,
  weekNumber: nonNegInt.max(500),
  feedPhase: z.enum(['starter', 'grower', 'preLayer']),
  remainingCount: nonNegInt,
  weeklyMortality: nonNegInt.optional(),
  cumulativeMortalityRate: nonNegNum.max(100).optional(),
  feedConsumed: nonNegNum.optional(),
  feedCost: nonNegNum.optional(),
  heatingCost: nonNegNum.optional(),
  lightingCost: nonNegNum.optional(),
  beddingCost: nonNegNum.optional(),
  vaccinationCost: nonNegNum.optional(),
  medicineCost: nonNegNum.optional(),
  otherCosts: nonNegNum.optional(),
  totalWeeklyCost: nonNegNum.optional(),
  malesSold: nonNegInt.optional(),
  malesSaleValue: nonNegNum.optional(),
  notes: str(2000).nullish(),
});

export const dailyProductionBaseSchema = z.object({
  date: dateStr,
  activeHenCount: nonNegInt.max(1_000_000),
  dailyMortality: nonNegInt.optional(),
  totalEggsCollected: nonNegInt.max(1_000_000),
  brokenEggs: nonNegInt.optional(),
  incubatorEggs: nonNegInt.optional(),
  personalUse: nonNegInt.optional(),
  netSaleableEggs: nonNegInt.max(1_000_000),
  productionRate: nonNegNum.max(200),
  minTemp: tempVal.nullish(),
  maxTemp: tempVal.nullish(),
  notes: str(2000).nullish(),
});

export const dailyProductionCreateSchema = dailyProductionBaseSchema.refine(
  (d) =>
    d.minTemp === null ||
    d.minTemp === undefined ||
    d.maxTemp === null ||
    d.maxTemp === undefined ||
    d.minTemp <= d.maxTemp,
  { message: 'درجة الحرارة الدنيا لا يمكن أن تتجاوز القصوى' }
);

export const saleCreateSchema = z.object({
  date: dateStr,
  type: z.enum(['eggs', 'fertilizedEggs', 'chicks', 'culledHens', 'manure', 'males']),
  quantity: nonNegNum,
  unitType: z.enum(['unit', 'tray']),
  unitPrice: nonNegNum,
  total: nonNegNum,
  buyerName: str(200).nullish(),
  customerId: posInt.nullish(),
  paidAmount: nonNegNum.nullish(),
  paymentStatus: z.enum(['paid', 'partial', 'unpaid']).optional(),
  notes: str(2000).nullish(),
});

export const customerCreateSchema = z.object({
  name: nonEmptyStr(200),
  phone: str(50).nullish(),
  address: str(400).nullish(),
  notes: str(2000).nullish(),
});

export const debtPaymentCreateSchema = z.object({
  date: dateStr,
  customerId: posInt.nullish(),
  customerName: nonEmptyStr(200),
  saleId: posInt.nullish(),
  amount: nonNegNum,
  paymentMethod: z.enum(['cash', 'bank', 'check']).optional(),
  notes: str(2000).nullish(),
});

export const payableDebtCreateSchema = z.object({
  date: dateStr,
  creditorName: nonEmptyStr(200),
  phone: str(50).nullish(),
  category: z.enum(['feed', 'equipment', 'chicks', 'medicine', 'loan', 'rent', 'other']).optional(),
  description: str(1000),
  totalAmount: nonNegNum,
  paidAmount: nonNegNum.optional(),
  dueDate: str(40).nullish(),
  status: z.enum(['unpaid', 'partial', 'paid']).optional(),
  notes: str(2000).nullish(),
});

export const payablePaymentCreateSchema = z.object({
  debtId: posInt,
  date: dateStr,
  amount: nonNegNum,
  paymentMethod: z.enum(['cash', 'bank', 'check']).optional(),
  notes: str(2000).nullish(),
});

export const feedMovementCreateSchema = z.object({
  date: dateStr,
  movementType: z.enum(['purchase', 'consumption', 'adjustment']),
  feedType: z.enum(['starter', 'grower', 'preLayer', 'layer']).optional(),
  quantityKg: finiteNum.min(-1_000_000).max(1_000_000),
  cost: nonNegNum.optional(),
  expenseId: posInt.nullish(),
  notes: str(2000).nullish(),
});

export const expenseCreateSchema = z.object({
  date: dateStr,
  scope: z.enum(['general', 'batch', 'foundation']),
  batchId: posInt.nullish(),
  batchType: z.enum(['incubator', 'rearing']).nullish(),
  type: z.enum(['operational', 'capital']),
  category: z.enum([
    'feed', 'medicine', 'electricity', 'water', 'heating', 'equipment',
    'bedding', 'transport', 'cleaning', 'vaccination', 'labor', 'rent', 'other',
  ]),
  description: str(1000),
  quantity: nonNegNum.optional(),
  unitPrice: nonNegNum,
  total: nonNegNum,
  notes: str(2000).nullish(),
});

export const flockGroupCreateSchema = z.object({
  name: nonEmptyStr(200),
  category: z.enum(['layers', 'roosters', 'pullets', 'chicks', 'broilers']),
  breed: str(200).optional(),
  headCount: nonNegInt.max(1_000_000),
  malesCount: nonNegInt.optional(),
  femalesCount: nonNegInt.optional(),
  ageWeeks: nonNegInt.max(500).optional(),
  ageReferenceDate: str(40).nullish(),
  housing: str(200).nullish(),
  healthStatus: str(200).optional(),
  notes: str(2000).nullish(),
});

export const flockMovementCreateSchema = z.object({
  date: dateStr,
  flockGroupId: posInt.nullish(),
  flockName: nonEmptyStr(200),
  movementType: z.enum(['transfer', 'addition', 'mortality', 'sale', 'culling']),
  fromLocation: str(200).nullish(),
  toLocation: str(200).nullish(),
  malesCount: nonNegInt.optional(),
  femalesCount: nonNegInt.optional(),
  totalCount: nonNegInt,
  reason: str(500).nullish(),
  notes: str(2000).nullish(),
});

export const investorCreateSchema = z.object({
  name: nonEmptyStr(200),
  phone: str(50).nullish(),
  email: str(200).nullish(),
  investedAmount: nonNegNum,
  ownershipShare: nonNegNum.max(100),
  entryDate: dateStr,
  totalDistributed: nonNegNum.optional(),
  status: z.enum(['active', 'exited']).optional(),
  notes: str(2000).nullish(),
});

export const valuationItemCreateSchema = z.object({
  category: z.enum(['equipment', 'livestock', 'realestate', 'cash', 'other']),
  name: nonEmptyStr(200),
  quantity: nonNegNum.optional(),
  unitValue: nonNegNum,
  totalValue: nonNegNum,
  notes: str(2000).nullish(),
});

const expansionMonthNestedSchema = z.object({
  month: posInt.max(120),
  addedHens: nonNegInt,
  incubatorEggsUsed: nonNegInt.nullish(),
  source: z.enum(['incubator', 'purchased']),
  estimatedMortality: nonNegInt,
  netActiveHens: nonNegInt,
  requiredSpaceM2: nonNegNum,
  monthlyFeedKg: nonNegNum,
  feedCost: nonNegNum,
  rearingCost: nonNegNum.nullish(),
  expectedEggProduction: nonNegInt,
  maleSalesRevenue: nonNegNum.nullish(),
  expectedRevenue: nonNegNum,
  operationalCost: nonNegNum,
  expectedProfit: finiteNum,
  cumulativeProfit: finiteNum,
  selfFinancingGap: finiteNum,
  milestoneNote: str(1000).nullish(),
});

export const expansionPlanMonthCreateSchema = expansionMonthNestedSchema.extend({
  planId: posInt,
});

export const expansionPlanCreateSchema = z.object({
  name: nonEmptyStr(200),
  durationMonths: posInt.max(120).optional(),
  targetMonthlyProfit: nonNegNum.optional(),
  strategy: z
    .enum(['incubator', 'hybrid', 'purchased', 'pullets_100_full_inc', 'staged_3m_learn_full_inc'])
    .optional(),
  description: str(2000).nullish(),
  startDate: dateStr,
  months: z.array(expansionMonthNestedSchema).max(120).optional(),
});

const founderItemSchema = z.object({
  id: nonNegInt,
  fullName: str(200),
  cin: str(60),
  address: str(400),
  shares: nonNegInt,
  subscribedAmount: nonNegNum,
  paidAmount: nonNegNum,
  role: str(120),
});

const foundingDocsConfigSchema = z.object({
  sectorPreset: z.enum(['poultry', 'livestock', 'mixed_agri']).optional(),
  governanceType: z.enum(['manager', 'board']).optional(),
  coopName: str(200).optional(),
  nameCertRef: str(200).optional(),
  nameCertIssueDate: str(40).optional(),
  sessionSecretary: str(200).optional(),
  managerName: str(200).optional(),
  managerCin: str(60).optional(),
  managerMandate: str(100).optional(),
  treasurerName: str(200).optional(),
  treasurerCin: str(60).optional(),
  vicePresidentName: str(200).optional(),
  vicePresidentCin: str(60).optional(),
  assemblyDate: str(100).optional(),
  assemblyDay: str(60).optional(),
  assemblyTimeStart: str(40).optional(),
  assemblyTimeEnd: str(40).optional(),
  cityPlace: str(200).optional(),
  territorialScope: str(300).optional(),
  headquartersAddress: str(400).optional(),
  ownerName: str(200).optional(),
  ownerCin: str(60).optional(),
  ownerAddress: str(400).optional(),
  ownerCapacity: str(200).optional(),
  propertyRef: str(200).optional(),
  totalCapital: nonNegNum.optional(),
  totalShares: nonNegInt.optional(),
  shareValue: nonNegNum.optional(),
  founders: z.array(founderItemSchema).max(100).optional(),
  creationStepsStatus: z.record(z.string().max(80), z.boolean()).optional(),
});

const coopSupportStepSchema = z.object({
  id: nonEmptyStr(80),
  title: nonEmptyStr(400),
  done: z.boolean(),
});

const coopSupportProgramSchema = z.object({
  id: nonEmptyStr(80),
  title: nonEmptyStr(240),
  agency: nonEmptyStr(240),
  supportType: nonEmptyStr(240),
  maxAmountOrRate: str(160),
  status: z.enum(['not_started', 'preparing', 'submitted', 'approved', 'rejected']),
  targetDate: str(40).optional(),
  notes: str(2000).optional(),
  steps: z.array(coopSupportStepSchema).max(30),
});

export const cooperativeProfileCreateSchema = z.object({
  name: nonEmptyStr(200).optional(),
  registrationNo: str(100).nullish(),
  foundedDate: str(40).nullish(),
  headquarters: str(400).nullish(),
  activity: str(1000).optional(),
  bankRib: str(100).nullish(),
  shareUnitValue: nonNegNum.optional(),
  legalReserveRate: nonNegNum.max(100).optional(),
  notes: str(2000).nullish(),
  foundingDocsConfig: foundingDocsConfigSchema.nullish(),
  governmentSupport: z.array(coopSupportProgramSchema).max(40).nullish(),
});

export const cooperativeMemberCreateSchema = z.object({
  fullName: nonEmptyStr(200),
  cin: str(60).nullish(),
  phone: str(50).nullish(),
  role: z.enum(['president', 'vice_president', 'treasurer', 'secretary', 'member']).optional(),
  joinDate: dateStr,
  sharesCount: nonNegInt.optional(),
  paidCapital: nonNegNum.optional(),
  status: z.enum(['active', 'suspended', 'exited']).optional(),
  notes: str(2000).nullish(),
});

export const cooperativeTransactionCreateSchema = z.object({
  date: dateStr,
  type: z.enum([
    'contribution', 'grant', 'coop_sale', 'coop_expense', 'admin_expense', 'profit_distribution',
  ]),
  category: z.enum(['shares', 'feed', 'equipment', 'eggs', 'subsidy', 'admin', 'other']).optional(),
  memberId: posInt.nullish(),
  memberName: str(200).nullish(),
  amount: nonNegNum,
  paymentMethod: z.enum(['cash', 'bank', 'check']).optional(),
  referenceNo: str(120).nullish(),
  description: str(1000),
  notes: str(2000).nullish(),
});

export const cooperativeMeetingCreateSchema = z.object({
  date: dateStr,
  title: nonEmptyStr(300),
  type: z.enum(['general_ordinary', 'general_extraordinary', 'board_meeting']).optional(),
  attendeesCount: nonNegInt.optional(),
  agenda: str(4000),
  decisions: str(4000).nullish(),
  status: z.enum(['scheduled', 'completed']).optional(),
  notes: str(2000).nullish(),
});

export const systemLogCreateSchema = z.object({
  timestamp: nonEmptyStr(60),
  level: z.enum(['error', 'warn', 'info']).optional(),
  source: z.enum(['client', 'api', 'ui', 'db']),
  page: str(300).nullish(),
  message: str(1000),
  details: str(5000).nullish(),
  resolved: z.boolean().optional(),
});

export const vaccinationRecordCreateSchema = z.object({
  date: dateStr,
  recordType: z.enum(['vaccination', 'treatment']).optional(),
  rearingBatchId: posInt.nullish(),
  flockGroupId: posInt.nullish(),
  targetName: nonEmptyStr(200),
  weekNumber: nonNegInt.max(500).nullish(),
  vaccineName: nonEmptyStr(200),
  vaccineType: str(200).nullish(),
  method: str(200).nullish(),
  dose: str(200).nullish(),
  cost: nonNegNum.optional(),
  status: z.enum(['completed', 'scheduled', 'skipped']).optional(),
  nextDueDate: str(40).nullish(),
  notes: str(2000).nullish(),
});

export const alertCreateSchema = z.object({
  date: dateStr,
  type: z.enum(['info', 'warning', 'danger', 'success']),
  category: z.enum(['incubator', 'vaccination', 'production', 'mortality', 'general']),
  title: nonEmptyStr(240),
  message: nonEmptyStr(2000),
  relatedBatchId: posInt.nullish(),
  isRead: z.boolean().optional(),
});

export const chickReservationCreateSchema = z.object({
  date: dateStr,
  customerName: nonEmptyStr(200),
  phone: str(50).nullish(),
  city: str(120).nullish(),
  customerId: posInt.nullish(),
  incubatorBatchId: posInt.nullish(),
  batchCode: str(80).nullish(),
  expectedDate: str(40).nullish(),
  quantity: posInt.max(100_000),
  unitPrice: nonNegNum,
  totalAmount: nonNegNum,
  depositAmount: nonNegNum.optional(),
  status: z.enum(['reserved', 'confirmed', 'delivered', 'cancelled']).optional(),
  deliveredSaleId: posInt.nullish(),
  notes: str(2000).nullish(),
});

export const DB_CREATE_SCHEMAS = {
  settings: settingsCreateSchema,
  incubatorBatches: incubatorBatchCreateSchema,
  rearingBatches: rearingBatchCreateSchema,
  rearingWeeklyLogs: rearingWeeklyLogCreateSchema,
  dailyProduction: dailyProductionCreateSchema,
  sales: saleCreateSchema,
  customers: customerCreateSchema,
  debtPayments: debtPaymentCreateSchema,
  payableDebts: payableDebtCreateSchema,
  payablePayments: payablePaymentCreateSchema,
  feedMovements: feedMovementCreateSchema,
  expenses: expenseCreateSchema,
  flockGroups: flockGroupCreateSchema,
  flockMovements: flockMovementCreateSchema,
  investors: investorCreateSchema,
  valuationItems: valuationItemCreateSchema,
  expansionPlans: expansionPlanCreateSchema,
  expansionPlanMonths: expansionPlanMonthCreateSchema,
  cooperativeProfile: cooperativeProfileCreateSchema,
  cooperativeMembers: cooperativeMemberCreateSchema,
  cooperativeTransactions: cooperativeTransactionCreateSchema,
  cooperativeMeetings: cooperativeMeetingCreateSchema,
  systemLogs: systemLogCreateSchema,
  vaccinationRecords: vaccinationRecordCreateSchema,
  alerts: alertCreateSchema,
  chickReservations: chickReservationCreateSchema,
} as const;

export const DB_UPDATE_SCHEMAS = {
  settings: settingsCreateSchema.partial(),
  incubatorBatches: incubatorBatchCreateSchema.partial(),
  rearingBatches: rearingBatchCreateSchema.partial(),
  rearingWeeklyLogs: rearingWeeklyLogCreateSchema.partial(),
  dailyProduction: dailyProductionBaseSchema.partial().refine(
    (d) =>
      d.minTemp === null ||
      d.minTemp === undefined ||
      d.maxTemp === null ||
      d.maxTemp === undefined ||
      d.minTemp <= d.maxTemp,
    { message: 'درجة الحرارة الدنيا لا يمكن أن تتجاوز القصوى' }
  ),
  sales: saleCreateSchema.partial(),
  customers: customerCreateSchema.partial(),
  debtPayments: debtPaymentCreateSchema.partial(),
  payableDebts: payableDebtCreateSchema.partial(),
  payablePayments: payablePaymentCreateSchema.partial(),
  feedMovements: feedMovementCreateSchema.partial(),
  expenses: expenseCreateSchema.partial(),
  flockGroups: flockGroupCreateSchema.partial(),
  flockMovements: flockMovementCreateSchema.partial(),
  investors: investorCreateSchema.partial(),
  valuationItems: valuationItemCreateSchema.partial(),
  expansionPlans: expansionPlanCreateSchema.partial(),
  expansionPlanMonths: expansionPlanMonthCreateSchema.partial(),
  cooperativeProfile: cooperativeProfileCreateSchema.partial(),
  cooperativeMembers: cooperativeMemberCreateSchema.partial(),
  cooperativeTransactions: cooperativeTransactionCreateSchema.partial(),
  cooperativeMeetings: cooperativeMeetingCreateSchema.partial(),
  systemLogs: systemLogCreateSchema.partial(),
  vaccinationRecords: vaccinationRecordCreateSchema.partial(),
  alerts: alertCreateSchema.partial(),
  chickReservations: chickReservationCreateSchema.partial(),
} as const;

export type DbResourceName = keyof typeof DB_CREATE_SCHEMAS;

function stripReadOnlyMeta(raw: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...raw };
  delete copy.id;
  delete copy.createdAt;
  delete copy.updatedAt;
  return copy;
}

export function validateDbPayload(
  resource: string | null,
  rawBody: unknown,
  mode: 'create' | 'update'
):
  | { ok: true; resource: DbResourceName; data: Record<string, unknown> }
  | { ok: false; status: number; error: string } {
  if (!resource || !(resource in DB_CREATE_SCHEMAS)) {
    return { ok: false, status: 400, error: 'Unknown resource' };
  }
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, status: 400, error: 'صيغة البيانات المرسلة غير صالحة' };
  }

  const key = resource as DbResourceName;
  const schema = mode === 'create' ? DB_CREATE_SCHEMAS[key] : DB_UPDATE_SCHEMAS[key];
  const parsed = schema.safeParse(stripReadOnlyMeta(rawBody as Record<string, unknown>));
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const path = firstIssue?.path?.length ? `${firstIssue.path.join('.')}: ` : '';
    return {
      ok: false,
      status: 400,
      error: `بيانات غير صالحة (${path}${firstIssue?.message || 'خطأ في التحقق'})`,
    };
  }

  return {
    ok: true,
    resource: key,
    data: parsed.data as Record<string, unknown>,
  };
}

export const backupPayloadSchema = z
  .object({
    version: z.string().max(40).optional(),
    exportDate: z.string().max(60).optional(),
    settings: z.array(z.record(z.string(), z.unknown())).optional(),
    incubatorBatches: z.array(z.record(z.string(), z.unknown())).optional(),
    rearingBatches: z.array(z.record(z.string(), z.unknown())).optional(),
    rearingWeeklyLogs: z.array(z.record(z.string(), z.unknown())).optional(),
    dailyProduction: z.array(z.record(z.string(), z.unknown())).optional(),
    sales: z.array(z.record(z.string(), z.unknown())).optional(),
    customers: z.array(z.record(z.string(), z.unknown())).optional(),
    debtPayments: z.array(z.record(z.string(), z.unknown())).optional(),
    payableDebts: z.array(z.record(z.string(), z.unknown())).optional(),
    payablePayments: z.array(z.record(z.string(), z.unknown())).optional(),
    feedMovements: z.array(z.record(z.string(), z.unknown())).optional(),
    expenses: z.array(z.record(z.string(), z.unknown())).optional(),
    expansionPlans: z.array(z.record(z.string(), z.unknown())).optional(),
    expansionPlanMonths: z.array(z.record(z.string(), z.unknown())).optional(),
    alerts: z.array(z.record(z.string(), z.unknown())).optional(),
    flockGroups: z.array(z.record(z.string(), z.unknown())).optional(),
    flockMovements: z.array(z.record(z.string(), z.unknown())).optional(),
    investors: z.array(z.record(z.string(), z.unknown())).optional(),
    valuationItems: z.array(z.record(z.string(), z.unknown())).optional(),
    cooperativeProfile: z.array(z.record(z.string(), z.unknown())).optional(),
    cooperativeMembers: z.array(z.record(z.string(), z.unknown())).optional(),
    cooperativeTransactions: z.array(z.record(z.string(), z.unknown())).optional(),
    cooperativeMeetings: z.array(z.record(z.string(), z.unknown())).optional(),
    systemLogs: z.array(z.record(z.string(), z.unknown())).optional(),
    vaccinationRecords: z.array(z.record(z.string(), z.unknown())).optional(),
    chickReservations: z.array(z.record(z.string(), z.unknown())).optional(),
  })
  .strict();

/**
 * التحقق الصفّي من محتوى كل جدول داخل ملف النسخة الاحتياطية قبل تنفيذ أي حذف في قاعدة البيانات
 */
export function validateBackupRows(
  data: Record<string, unknown>
): { ok: true } | { ok: false; error: string } {
  for (const [tableKey, rawVal] of Object.entries(data)) {
    if (tableKey === 'version' || tableKey === 'exportDate') continue;
    if (!Array.isArray(rawVal)) continue;
    if (!(tableKey in DB_UPDATE_SCHEMAS)) {
      return { ok: false, error: `جدول غير معروف في النسخة الاحتياطية: ${tableKey}` };
    }
    const rowSchema = DB_UPDATE_SCHEMAS[tableKey as DbResourceName];
    for (let i = 0; i < rawVal.length; i++) {
      const rawRow = rawVal[i];
      if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) {
        return { ok: false, error: `صف غير صالح في الجدول ${tableKey} (رقم ${i + 1})` };
      }
      const rowObj = rawRow as Record<string, unknown>;
      if (rowObj.id !== undefined && rowObj.id !== null) {
        const parsedId = Number(rowObj.id);
        if (!Number.isSafeInteger(parsedId) || parsedId <= 0) {
          return { ok: false, error: `معرّف id غير صالح في ${tableKey} (صف ${i + 1})` };
        }
      }
      const cleaned = stripReadOnlyMeta(rowObj);
      delete cleaned.weeklyLogs;
      delete cleaned.months;
      const parsed = rowSchema.safeParse(cleaned);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        const path = firstIssue?.path?.length ? `${firstIssue.path.join('.')}: ` : '';
        return {
          ok: false,
          error: `بيانات غير صالحة في ${tableKey} صف ${i + 1} (${path}${firstIssue?.message || 'خطأ في التحقق'})`,
        };
      }
    }
  }
  return { ok: true };
}
