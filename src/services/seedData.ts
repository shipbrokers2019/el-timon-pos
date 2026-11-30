import {
  calculateOrderBreakdown,
  createPaymentEntry,
  roundMoney,
  summarizePaymentsByMethod,
} from '../domain/currency';
import type {
  Ingredient,
  Location,
  MenuItem,
  Order,
  OrderItem,
  PaymentEntry,
  PaymentMethod,
  PosState,
  Shift,
  UserProfile,
} from '../types/pos';

export function createEmptyPaymentMethodTotals(): Record<
  PaymentMethod,
  { count: number; totalUsd: number; totalBs: number }
> {
  return {
    zelle: { count: 0, totalUsd: 0, totalBs: 0 },
    efectivo_usd: { count: 0, totalUsd: 0, totalBs: 0 },
    pago_movil: { count: 0, totalUsd: 0, totalBs: 0 },
    debito_punto: { count: 0, totalUsd: 0, totalBs: 0 },
    efectivo_bs: { count: 0, totalUsd: 0, totalBs: 0 },
  };
}

function createLocations(): Location[] {
  const mesas: Location[] = Array.from({ length: 10 }, (_, idx) => {
    const number = idx + 1;
    return {
      id: `mesa-${number}`,
      zone: 'mesas',
      number,
      label: `Mesa ${number}`,
      status: 'libre',
      activeOrderId: null,
      pendingSync: false,
      kitchenReadyAlert: false,
    };
  });

  const toldos: Location[] = Array.from({ length: 18 }, (_, idx) => {
    const number = idx + 1;
    return {
      id: `toldo-${number}`,
      zone: 'toldos',
      number,
      label: `Toldo ${number}`,
      status: 'libre',
      activeOrderId: null,
      pendingSync: false,
      kitchenReadyAlert: false,
    };
  });

  return [...mesas, ...toldos];
}

function createIngredients(): Ingredient[] {
  return [
    {
      id: 'ing-carne-molida',
      name: 'Carne molida',
      unit: 'kg',
      stock: 5,
      minStock: 1.5,
      unitCostUsd: 6.5,
    },
    {
      id: 'ing-pan-hamburguesa',
      name: 'Pan de hamburguesa',
      unit: 'unidad',
      stock: 40,
      minStock: 12,
      unitCostUsd: 0.45,
    },
    {
      id: 'ing-queso-amarillo',
      name: 'Queso amarillo',
      unit: 'kg',
      stock: 2,
      minStock: 0.6,
      unitCostUsd: 8.5,
    },
    {
      id: 'ing-pescado-pargo',
      name: 'Pescado pargo',
      unit: 'unidad',
      stock: 18,
      minStock: 6,
      unitCostUsd: 5.5,
    },
    {
      id: 'ing-platano-verde',
      name: 'Plátano verde',
      unit: 'unidad',
      stock: 30,
      minStock: 10,
      unitCostUsd: 0.4,
    },
    {
      id: 'ing-camarones',
      name: 'Camarones / Mariscos',
      unit: 'kg',
      stock: 4,
      minStock: 1,
      unitCostUsd: 12,
    },
    {
      id: 'ing-limon',
      name: 'Limón',
      unit: 'kg',
      stock: 3,
      minStock: 0.8,
      unitCostUsd: 2.2,
    },
    {
      id: 'ing-cerveza-polar',
      name: 'Cerveza Polar Pilsen',
      unit: 'unidad',
      stock: 96,
      minStock: 24,
      unitCostUsd: 0.9,
    },
    {
      id: 'ing-agua-mineral',
      name: 'Agua mineral',
      unit: 'unidad',
      stock: 48,
      minStock: 12,
      unitCostUsd: 0.4,
    },
    {
      id: 'ing-ron-anejo',
      name: 'Ron añejo',
      unit: 'L',
      stock: 3,
      minStock: 1,
      unitCostUsd: 14,
    },
    {
      id: 'ing-pina-coco',
      name: 'Piña / Crema de coco',
      unit: 'unidad',
      stock: 20,
      minStock: 6,
      unitCostUsd: 1.2,
    },
    {
      id: 'ing-refresco-lata',
      name: 'Refresco lata',
      unit: 'unidad',
      stock: 48,
      minStock: 12,
      unitCostUsd: 0.65,
    },
  ];
}

function createMenu(): MenuItem[] {
  return [
    {
      id: 'menu-hamburguesa-playera',
      name: 'Hamburguesa Playera',
      category: 'Platos',
      priceUsd: 8.5,
      sendsToKitchen: true,
      outOfStock: false,
      recipe: [
        { ingredientId: 'ing-carne-molida', quantity: 200, unit: 'g' },
        { ingredientId: 'ing-pan-hamburguesa', quantity: 1, unit: 'unidad' },
        { ingredientId: 'ing-queso-amarillo', quantity: 30, unit: 'g' },
      ],
    },
    {
      id: 'menu-pescado-frito',
      name: 'Pescado Frito Completo',
      category: 'Platos',
      priceUsd: 14,
      sendsToKitchen: true,
      outOfStock: false,
      recipe: [
        { ingredientId: 'ing-pescado-pargo', quantity: 1, unit: 'unidad' },
        { ingredientId: 'ing-platano-verde', quantity: 1, unit: 'unidad' },
      ],
    },
    {
      id: 'menu-ceviche-mixto',
      name: 'Ceviche Mixto',
      category: 'Entradas',
      priceUsd: 11,
      sendsToKitchen: true,
      outOfStock: false,
      recipe: [
        { ingredientId: 'ing-camarones', quantity: 250, unit: 'g' },
        { ingredientId: 'ing-limon', quantity: 100, unit: 'g' },
      ],
    },
    {
      id: 'menu-tostones-queso',
      name: 'Tostones con Queso',
      category: 'Entradas',
      priceUsd: 6,
      sendsToKitchen: true,
      outOfStock: false,
      recipe: [
        { ingredientId: 'ing-platano-verde', quantity: 2, unit: 'unidad' },
        { ingredientId: 'ing-queso-amarillo', quantity: 80, unit: 'g' },
      ],
    },
    {
      id: 'menu-cerveza-polar',
      name: 'Cerveza Polar Pilsen',
      category: 'Bebidas',
      priceUsd: 2.5,
      sendsToKitchen: false,
      outOfStock: false,
      recipe: [{ ingredientId: 'ing-cerveza-polar', quantity: 1, unit: 'unidad' }],
    },
    {
      id: 'menu-refresco-lata',
      name: 'Refresco Lata',
      category: 'Bebidas',
      priceUsd: 2,
      sendsToKitchen: false,
      outOfStock: false,
      recipe: [{ ingredientId: 'ing-refresco-lata', quantity: 1, unit: 'unidad' }],
    },
    {
      id: 'menu-agua-mineral',
      name: 'Agua Mineral',
      category: 'Bebidas',
      priceUsd: 1.5,
      sendsToKitchen: false,
      outOfStock: false,
      recipe: [{ ingredientId: 'ing-agua-mineral', quantity: 1, unit: 'unidad' }],
    },
    {
      id: 'menu-pina-colada',
      name: 'Piña Colada',
      category: 'Cócteles',
      priceUsd: 6.5,
      sendsToKitchen: false,
      outOfStock: false,
      recipe: [
        { ingredientId: 'ing-ron-anejo', quantity: 60, unit: 'ml' },
        { ingredientId: 'ing-pina-coco', quantity: 1, unit: 'unidad' },
      ],
    },
    {
      id: 'menu-alquiler-toldo',
      name: 'Alquiler de Toldo',
      category: 'Extras',
      priceUsd: 15,
      sendsToKitchen: false,
      outOfStock: false,
      recipe: [],
    },
  ];
}

function createUsers(): UserProfile[] {
  return [
    {
      id: 'user-carlos',
      name: 'Carlos (Mesonero)',
      role: 'mesonero',
      pin: '1111',
      active: true,
    },
    {
      id: 'user-maria',
      name: 'María (Mesonera)',
      role: 'mesonero',
      pin: '1234',
      active: true,
    },
    {
      id: 'user-cocina',
      name: 'Estación Cocina',
      role: 'cocina',
      pin: '2222',
      active: true,
    },
    {
      id: 'user-admin',
      name: 'Administrador / Caja',
      role: 'caja_admin',
      pin: '0000',
      active: true,
    },
  ];
}

function createInitialShift(nowIso: string): Shift {
  return {
    id: 'shift-1',
    openedAt: nowIso,
    openedBy: 'user-admin',
    status: 'abierto',
    totalSalesUsd: 0,
    totalSalesBs: 0,
    ordersCount: 0,
    totalsByMethod: createEmptyPaymentMethodTotals(),
  };
}

/**
 * Generates a fresh default POS state with 10 mesas, 18 toldos, 12 pantry ingredients,
 * 9 menu items with 1-level recipes, 4 staff profiles, 1 open shift, and printer settings.
 */
export function createInitialPosState(): PosState {
  const nowIso = new Date().toISOString();
  return {
    locations: createLocations(),
    menu: createMenu(),
    ingredients: createIngredients(),
    orders: [],
    comandas: [],
    movements: [],
    shifts: [createInitialShift(nowIso)],
    users: createUsers(),
    settings: {
      exchangeRate: 52.5,
      exchangeRateUpdatedAt: nowIso,
      printer: {
        restaurantName: 'El Timón Restaurante',
        ip: '192.168.1.200',
        port: 9100,
        autoPrintFromKitchen: true,
        lanFallbackEnabled: true,
      },
    },
    printJobs: [],
    nextComandaSeq: 1,
  };
}

export const DEMO_HISTORY_PREFIX = 'demo-hist-';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Generates deterministic, realistic historical closed orders and closed shifts
 * spanning the last `days` calendar days (default 60 = ~2 months) for testing
 * daily, weekly, and monthly sales reports.
 */
export function generateHistoricalDemoData(
  baseState: PosState,
  days = 60,
  now = new Date(),
): { orders: Order[]; shifts: Shift[] } {
  const rng = createSeededRng(20261130 + days);
  const menu = baseState.menu.length > 0 ? baseState.menu : createMenu();
  const waiters = baseState.users.filter((u) => u.role === 'mesonero');
  const fallbackWaiters =
    waiters.length > 0
      ? waiters
      : createUsers().filter((u) => u.role === 'mesonero');
  const mesas = baseState.locations.filter((l) => l.zone === 'mesas');
  const toldos = baseState.locations.filter((l) => l.zone === 'toldos');
  const endRate =
    baseState.settings.exchangeRate > 0 ? baseState.settings.exchangeRate : 52.5;
  const startRate = roundMoney(Math.max(36, endRate - 4.2));

  const orders: Order[] = [];
  const shifts: Shift[] = [];

  const totalDays = Math.max(1, Math.floor(days));

  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    const dayDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - offset,
      0,
      0,
      0,
      0,
    );
    const dayOfWeek = dayDate.getDay(); // 0=Sun, 5=Fri, 6=Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6;

    const progress = totalDays > 1 ? (totalDays - 1 - offset) / (totalDays - 1) : 1;
    const dayRate = roundMoney(startRate + (endRate - startRate) * progress);

    const dayOrdersCount = isWeekend
      ? 6 + Math.floor(rng() * 5) // 6..10 orders
      : 3 + Math.floor(rng() * 3); // 3..5 orders

    const shiftId = `${DEMO_HISTORY_PREFIX}shift-${offset}`;
    const dayOrders: Order[] = [];

    for (let i = 0; i < dayOrdersCount; i += 1) {
      const hour = 11 + Math.floor(rng() * 9); // 11:00..19:59
      const minute = Math.floor(rng() * 50);
      const openedAtDate = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        hour,
        minute,
        0,
      );
      const closedAtDate = new Date(
        openedAtDate.getTime() + (25 + Math.floor(rng() * 40)) * 60_000,
      );

      // Avoid generating future orders on today's date
      if (offset === 0 && closedAtDate.getTime() > now.getTime()) {
        closedAtDate.setTime(Math.max(dayDate.getTime() + 60_000, now.getTime() - (i + 1) * 300_000));
        openedAtDate.setTime(Math.max(dayDate.getTime(), closedAtDate.getTime() - 1800_000));
      }

      const useToldo = rng() < (isWeekend ? 0.62 : 0.45);
      const pool = useToldo && toldos.length > 0 ? toldos : mesas;
      const location = pool[Math.floor(rng() * pool.length)];
      const waiter = fallbackWaiters[Math.floor(rng() * fallbackWaiters.length)];

      const itemCount = 2 + Math.floor(rng() * 4); // 2..5 line items
      const chosenIds = new Set<string>();
      const orderItems: OrderItem[] = [];
      const orderId = `${DEMO_HISTORY_PREFIX}ord-${offset}-${i}`;

      for (let k = 0; k < itemCount; k += 1) {
        const candidate = menu[Math.floor(rng() * menu.length)];
        if (chosenIds.has(candidate.id)) {
          continue;
        }
        chosenIds.add(candidate.id);
        const qty =
          candidate.category === 'Bebidas'
            ? 1 + Math.floor(rng() * 4)
            : 1 + Math.floor(rng() * 2);
        orderItems.push({
          id: `${orderId}-item-${k}`,
          menuItemId: candidate.id,
          name: candidate.name,
          quantity: qty,
          unitPriceUsd: candidate.priceUsd,
          notes: '',
          sendsToKitchen: candidate.sendsToKitchen,
          comandaId: `${orderId}-cmd`,
        });
      }

      if (orderItems.length === 0) {
        const fallbackItem = menu[0];
        orderItems.push({
          id: `${orderId}-item-0`,
          menuItemId: fallbackItem.id,
          name: fallbackItem.name,
          quantity: 1,
          unitPriceUsd: fallbackItem.priceUsd,
          notes: '',
          sendsToKitchen: fallbackItem.sendsToKitchen,
          comandaId: `${orderId}-cmd`,
        });
      }

      const breakdown = calculateOrderBreakdown(orderItems, dayRate);
      const closedIso = closedAtDate.toISOString();
      const payments: PaymentEntry[] = [];

      const payRoll = rng();
      if (payRoll < 0.22) {
        // Mixed payment: ~50% Zelle + remainder Pago Móvil
        const zelleUsd = roundMoney(breakdown.totalUsd * 0.5);
        const remainingBs = roundMoney((breakdown.totalUsd - zelleUsd) * dayRate);
        payments.push(
          createPaymentEntry({
            id: `${orderId}-pay-1`,
            method: 'zelle',
            amountNative: zelleUsd,
            exchangeRate: dayRate,
            reference: `ZL-${offset}${i}`,
            paidAt: closedIso,
          }),
          createPaymentEntry({
            id: `${orderId}-pay-2`,
            method: 'pago_movil',
            amountNative: remainingBs,
            exchangeRate: dayRate,
            reference: `PM-${offset}${i}`,
            paidAt: closedIso,
          }),
        );
      } else if (payRoll < 0.40) {
        payments.push(
          createPaymentEntry({
            id: `${orderId}-pay-1`,
            method: 'pago_movil',
            amountNative: breakdown.totalBs,
            exchangeRate: dayRate,
            reference: `PM-${offset}${i}`,
            paidAt: closedIso,
          }),
        );
      } else if (payRoll < 0.58) {
        payments.push(
          createPaymentEntry({
            id: `${orderId}-pay-1`,
            method: 'zelle',
            amountNative: breakdown.totalUsd,
            exchangeRate: dayRate,
            reference: `ZL-${offset}${i}`,
            paidAt: closedIso,
          }),
        );
      } else if (payRoll < 0.76) {
        payments.push(
          createPaymentEntry({
            id: `${orderId}-pay-1`,
            method: 'efectivo_usd',
            amountNative: breakdown.totalUsd,
            exchangeRate: dayRate,
            paidAt: closedIso,
          }),
        );
      } else if (payRoll < 0.90) {
        payments.push(
          createPaymentEntry({
            id: `${orderId}-pay-1`,
            method: 'debito_punto',
            amountNative: breakdown.totalBs,
            exchangeRate: dayRate,
            paidAt: closedIso,
          }),
        );
      } else {
        payments.push(
          createPaymentEntry({
            id: `${orderId}-pay-1`,
            method: 'efectivo_bs',
            amountNative: breakdown.totalBs,
            exchangeRate: dayRate,
            paidAt: closedIso,
          }),
        );
      }

      const order: Order = {
        id: orderId,
        locationId: location.id,
        locationLabel: location.label,
        zone: location.zone,
        waiterId: waiter.id,
        waiterName: waiter.name,
        shiftId,
        status: 'cerrada',
        items: orderItems,
        subtotalUsd: breakdown.subtotalUsd,
        ivaRate: breakdown.ivaRate,
        ivaUsd: breakdown.ivaUsd,
        ivaBs: breakdown.ivaBs,
        totalUsd: breakdown.totalUsd,
        totalBs: breakdown.totalBs,
        exchangeRate: dayRate,
        payments,
        openedAt: openedAtDate.toISOString(),
        closedAt: closedIso,
      };

      dayOrders.push(order);
      orders.push(order);
    }

    // Create closed historical shift for past days (keep today's active shift untouched)
    if (offset > 0 && dayOrders.length > 0) {
      const openShiftTime = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        10,
        0,
        0,
      );
      const closeShiftTime = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        21,
        30,
        0,
      );
      shifts.push({
        id: shiftId,
        openedAt: openShiftTime.toISOString(),
        openedBy: 'user-admin',
        closedAt: closeShiftTime.toISOString(),
        closedBy: 'user-admin',
        status: 'cerrado',
        notes: 'Datos de prueba históricos',
        totalSalesUsd: roundMoney(dayOrders.reduce((s, o) => s + o.totalUsd, 0)),
        totalSalesBs: roundMoney(dayOrders.reduce((s, o) => s + o.totalBs, 0)),
        ordersCount: dayOrders.length,
        totalsByMethod: summarizePaymentsByMethod(dayOrders),
      });
    }
  }

  return { orders, shifts };
}
