// ============================================================
// الثوابت والإعدادات الافتراضية المشتركة للتطبيق
// ============================================================

import type { Settings } from './types';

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
