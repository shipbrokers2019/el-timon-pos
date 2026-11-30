import type {
  Ingredient,
  InventoryMovement,
  Order,
  PaymentMethod,
  Unit,
  UserProfile,
} from '../types/pos';
import { roundMoney, summarizePaymentsByMethod } from './currency';

export interface DishStat {
  menuItemId: string;
  name: string;
  quantitySold: number;
  revenueUsd: number;
}

export interface ZoneStat {
  ordersCount: number;
  revenueUsd: number;
  averageTicketUsd: number;
}

export interface HourStat {
  hour: number;
  label: string;
  ordersCount: number;
  revenueUsd: number;
}

export interface WaiterStat {
  waiterId: string;
  waiterName: string;
  ordersCount: number;
  revenueUsd: number;
}

export interface IngredientUsageStat {
  ingredientId: string;
  ingredientName: string;
  unit: Unit;
  consumedQuantity: number;
  currentStock: number;
  minStock: number;
  needsRestock: boolean;
}

export interface AnalyticsReport {
  totalRevenueUsd: number;
  totalRevenueBs: number;
  ordersCount: number;
  averageTicketUsd: number;
  topDishes: DishStat[];
  bottomDishes: DishStat[];
  byZone: {
    mesas: ZoneStat;
    toldos: ZoneStat;
  };
  byHour: HourStat[];
  byPaymentMethod: Record<PaymentMethod, { count: number; totalUsd: number; totalBs: number }>;
  byWaiter: WaiterStat[];
  ingredientUsage: IngredientUsageStat[];
}

export type ReportGranularity = 'day' | 'week' | 'month' | 'period';

export interface SalesPeriodTotals {
  ordersCount: number;
  exchangeRateAvg: number;
  subtotalUsd: number;
  ivaUsd: number;
  ivaBs: number;
  totalUsd: number;
  totalBs: number;
  averageTicketUsd: number;
  byPaymentMethod: Record<PaymentMethod, { count: number; totalUsd: number; totalBs: number }>;
}

export interface SalesPeriodRow extends SalesPeriodTotals {
  key: string;
  label: string;
}

export interface SalesPeriodReport {
  granularity: ReportGranularity;
  fromIso: string;
  toIso: string;
  rows: SalesPeriodRow[];
  totals: SalesPeriodTotals;
}

function roundQuantity(value: number): number {
  return Math.round((value + 1e-9) * 1000) / 1000;
}

function isWithinRange(iso: string | undefined, fromMs: number, toMs: number): boolean {
  if (!iso) {
    return false;
  }
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && ts >= fromMs && ts <= toMs;
}

/**
 * Computes management analytics for Caja/Admin over an inclusive ISO date range.
 */
export function computeAnalytics(
  orders: Order[],
  movements: InventoryMovement[],
  ingredients: Ingredient[],
  users: UserProfile[],
  range: { fromIso: string; toIso: string },
): AnalyticsReport {
  const fromMs = Date.parse(range.fromIso);
  const toMs = Date.parse(range.toIso);

  const closedOrders = orders.filter(
    (order) => order.status === 'cerrada' && isWithinRange(order.closedAt, fromMs, toMs),
  );

  const totalRevenueUsd = roundMoney(
    closedOrders.reduce((sum, order) => sum + order.totalUsd, 0),
  );
  const totalRevenueBs = roundMoney(
    closedOrders.reduce((sum, order) => sum + order.totalBs, 0),
  );
  const ordersCount = closedOrders.length;
  const averageTicketUsd = ordersCount > 0 ? roundMoney(totalRevenueUsd / ordersCount) : 0;

  const dishMap = new Map<string, DishStat>();
  const zoneAccum = {
    mesas: { ordersCount: 0, revenueUsd: 0 },
    toldos: { ordersCount: 0, revenueUsd: 0 },
  };
  const hours: HourStat[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    ordersCount: 0,
    revenueUsd: 0,
  }));
  const userNameById = new Map(users.map((user) => [user.id, user.name]));
  const waiterMap = new Map<string, WaiterStat>();

  for (const order of closedOrders) {
    // Zone aggregation
    const zoneBucket = zoneAccum[order.zone];
    zoneBucket.ordersCount += 1;
    zoneBucket.revenueUsd += order.totalUsd;

    // Hour aggregation (local hour of closedAt)
    if (order.closedAt) {
      const hour = new Date(order.closedAt).getHours();
      const hourBucket = hours[hour];
      if (hourBucket) {
        hourBucket.ordersCount += 1;
        hourBucket.revenueUsd += order.totalUsd;
      }
    }

    // Waiter aggregation
    const existingWaiter = waiterMap.get(order.waiterId);
    if (existingWaiter) {
      existingWaiter.ordersCount += 1;
      existingWaiter.revenueUsd += order.totalUsd;
    } else {
      waiterMap.set(order.waiterId, {
        waiterId: order.waiterId,
        waiterName: userNameById.get(order.waiterId) ?? order.waiterName,
        ordersCount: 1,
        revenueUsd: order.totalUsd,
      });
    }

    // Dish aggregation (excluding voided items)
    for (const item of order.items) {
      if (item.voided === true) {
        continue;
      }
      const lineRevenue = item.quantity * item.unitPriceUsd;
      const existingDish = dishMap.get(item.menuItemId);
      if (existingDish) {
        existingDish.quantitySold += item.quantity;
        existingDish.revenueUsd += lineRevenue;
      } else {
        dishMap.set(item.menuItemId, {
          menuItemId: item.menuItemId,
          name: item.name,
          quantitySold: item.quantity,
          revenueUsd: lineRevenue,
        });
      }
    }
  }

  const dishes = Array.from(dishMap.values()).map((dish) => ({
    ...dish,
    revenueUsd: roundMoney(dish.revenueUsd),
  }));

  const topDishes = dishes.slice().sort((a, b) => {
    if (b.quantitySold !== a.quantitySold) {
      return b.quantitySold - a.quantitySold;
    }
    if (b.revenueUsd !== a.revenueUsd) {
      return b.revenueUsd - a.revenueUsd;
    }
    return a.name.localeCompare(b.name);
  });

  const bottomDishes = dishes.slice().sort((a, b) => {
    if (a.quantitySold !== b.quantitySold) {
      return a.quantitySold - b.quantitySold;
    }
    if (a.revenueUsd !== b.revenueUsd) {
      return a.revenueUsd - b.revenueUsd;
    }
    return a.name.localeCompare(b.name);
  });

  const mesasRevenue = roundMoney(zoneAccum.mesas.revenueUsd);
  const toldosRevenue = roundMoney(zoneAccum.toldos.revenueUsd);
  const byZone = {
    mesas: {
      ordersCount: zoneAccum.mesas.ordersCount,
      revenueUsd: mesasRevenue,
      averageTicketUsd:
        zoneAccum.mesas.ordersCount > 0
          ? roundMoney(mesasRevenue / zoneAccum.mesas.ordersCount)
          : 0,
    },
    toldos: {
      ordersCount: zoneAccum.toldos.ordersCount,
      revenueUsd: toldosRevenue,
      averageTicketUsd:
        zoneAccum.toldos.ordersCount > 0
          ? roundMoney(toldosRevenue / zoneAccum.toldos.ordersCount)
          : 0,
    },
  };

  const byHour = hours.map((entry) => ({
    ...entry,
    revenueUsd: roundMoney(entry.revenueUsd),
  }));

  const byPaymentMethod = summarizePaymentsByMethod(closedOrders);

  const byWaiter = Array.from(waiterMap.values())
    .map((waiter) => ({
      ...waiter,
      revenueUsd: roundMoney(waiter.revenueUsd),
    }))
    .sort((a, b) => b.revenueUsd - a.revenueUsd || b.ordersCount - a.ordersCount);

  // Ingredient consumption from venta movements within [fromIso, toIso]
  const ingredientById = new Map(ingredients.map((ing) => [ing.id, ing]));
  const usageMap = new Map<string, IngredientUsageStat>();

  for (const movement of movements) {
    if (movement.type !== 'venta' || !isWithinRange(movement.createdAt, fromMs, toMs)) {
      continue;
    }

    const qty = Math.abs(movement.delta);
    const existing = usageMap.get(movement.ingredientId);
    if (existing) {
      existing.consumedQuantity += qty;
    } else {
      const ing = ingredientById.get(movement.ingredientId);
      const currentStock = ing?.stock ?? 0;
      const minStock = ing?.minStock ?? 0;
      usageMap.set(movement.ingredientId, {
        ingredientId: movement.ingredientId,
        ingredientName: ing?.name ?? movement.ingredientName,
        unit: ing?.unit ?? movement.unit,
        consumedQuantity: qty,
        currentStock,
        minStock,
        needsRestock: currentStock <= minStock,
      });
    }
  }

  const ingredientUsage = Array.from(usageMap.values())
    .map((entry) => ({
      ...entry,
      consumedQuantity: roundQuantity(entry.consumedQuantity),
    }))
    .sort((a, b) => b.consumedQuantity - a.consumedQuantity);

  return {
    totalRevenueUsd,
    totalRevenueBs,
    ordersCount,
    averageTicketUsd,
    topDishes,
    bottomDishes,
    byZone,
    byHour,
    byPaymentMethod,
    byWaiter,
    ingredientUsage,
  };
}

const SPANISH_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getPeriodBucket(
  date: Date,
  granularity: ReportGranularity,
): { key: string; label: string } {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();

  if (granularity === 'day') {
    const key = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    const label = `${pad2(day)}/${pad2(month + 1)}/${year}`;
    return { key, label };
  }

  if (granularity === 'week') {
    // Monday-based calendar week (Mon–Sun)
    const dayOfWeek = date.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(year, month, day + diffToMonday);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const key = `${monday.getFullYear()}-${pad2(monday.getMonth() + 1)}-${pad2(monday.getDate())}`;
    const label = `${pad2(monday.getDate())}/${pad2(monday.getMonth() + 1)} – ${pad2(sunday.getDate())}/${pad2(sunday.getMonth() + 1)}/${sunday.getFullYear()}`;
    return { key, label };
  }

  // granularity === 'month'
  const key = `${year}-${pad2(month + 1)}`;
  const label = `${SPANISH_MONTHS[month]} ${year}`;
  return { key, label };
}

function extractOrderTaxBreakdown(order: Order): {
  subtotalUsd: number;
  ivaUsd: number;
  ivaBs: number;
} {
  if (order.subtotalUsd !== undefined && order.ivaUsd !== undefined) {
    const ivaBs =
      order.ivaBs !== undefined
        ? order.ivaBs
        : order.exchangeRate > 0
          ? roundMoney(order.ivaUsd * order.exchangeRate)
          : 0;
    return {
      subtotalUsd: order.subtotalUsd,
      ivaUsd: order.ivaUsd,
      ivaBs,
    };
  }
  return {
    subtotalUsd: order.totalUsd,
    ivaUsd: 0,
    ivaBs: 0,
  };
}

function aggregateOrdersToTotals(orders: Order[]): SalesPeriodTotals {
  let subtotalUsdRaw = 0;
  let ivaUsdRaw = 0;
  let ivaBsRaw = 0;
  let totalUsdRaw = 0;
  let totalBsRaw = 0;

  for (const order of orders) {
    const tax = extractOrderTaxBreakdown(order);
    subtotalUsdRaw += tax.subtotalUsd;
    ivaUsdRaw += tax.ivaUsd;
    ivaBsRaw += tax.ivaBs;
    totalUsdRaw += order.totalUsd;
    totalBsRaw += order.totalBs;
  }

  const ordersCount = orders.length;
  const totalUsd = roundMoney(totalUsdRaw);
  const totalBs = roundMoney(totalBsRaw);
  const exchangeRateAvg =
    totalUsd > 0
      ? roundMoney(totalBs / totalUsd)
      : ordersCount > 0
        ? roundMoney(orders.reduce((s, o) => s + o.exchangeRate, 0) / ordersCount)
        : 0;
  const subtotalUsd = roundMoney(subtotalUsdRaw);
  const ivaUsd = roundMoney(ivaUsdRaw);
  const ivaBs = roundMoney(ivaBsRaw);
  const averageTicketUsd = ordersCount > 0 ? roundMoney(totalUsd / ordersCount) : 0;
  const byPaymentMethod = summarizePaymentsByMethod(orders);

  return {
    ordersCount,
    exchangeRateAvg,
    subtotalUsd,
    ivaUsd,
    ivaBs,
    totalUsd,
    totalBs,
    averageTicketUsd,
    byPaymentMethod,
  };
}

/**
 * Computes a chronological sales report grouped by day, week, or month
 * over an inclusive ISO date range, including IVA and payment method breakdowns.
 */
export function computeSalesPeriodReport(
  orders: Order[],
  range: { fromIso: string; toIso: string },
  granularity: ReportGranularity,
): SalesPeriodReport {
  const fromMs = Date.parse(range.fromIso);
  const toMs = Date.parse(range.toIso);

  const closedOrders = orders.filter(
    (order) => order.status === 'cerrada' && isWithinRange(order.closedAt, fromMs, toMs),
  );

  const totals = aggregateOrdersToTotals(closedOrders);

  if (granularity === 'period') {
    if (closedOrders.length === 0) {
      return {
        granularity,
        fromIso: range.fromIso,
        toIso: range.toIso,
        rows: [],
        totals,
      };
    }
    const fromD = new Date(fromMs);
    const toD = new Date(toMs);
    const fromLabel = `${pad2(fromD.getDate())}/${pad2(fromD.getMonth() + 1)}/${fromD.getFullYear()}`;
    const toLabel = `${pad2(toD.getDate())}/${pad2(toD.getMonth() + 1)}/${toD.getFullYear()}`;
    const label = fromLabel === toLabel ? fromLabel : `${fromLabel} – ${toLabel}`;
    return {
      granularity,
      fromIso: range.fromIso,
      toIso: range.toIso,
      rows: [
        {
          key: `${range.fromIso}_${range.toIso}`,
          label,
          ...totals,
        },
      ],
      totals,
    };
  }

  const bucketMap = new Map<string, { label: string; orders: Order[] }>();

  for (const order of closedOrders) {
    if (!order.closedAt) {
      continue;
    }
    const closedDate = new Date(order.closedAt);
    const { key, label } = getPeriodBucket(closedDate, granularity);
    const existing = bucketMap.get(key);
    if (existing) {
      existing.orders.push(order);
    } else {
      bucketMap.set(key, { label, orders: [order] });
    }
  }

  const rows: SalesPeriodRow[] = Array.from(bucketMap.entries())
    .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      ...aggregateOrdersToTotals(bucket.orders),
    }));

  return {
    granularity,
    fromIso: range.fromIso,
    toIso: range.toIso,
    rows,
    totals,
  };
}
