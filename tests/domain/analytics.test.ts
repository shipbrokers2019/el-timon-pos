import { describe, expect, it } from 'vitest';
import { computeAnalytics, computeSalesPeriodReport } from '../../src/domain/analytics';
import { createPaymentEntry } from '../../src/domain/currency';
import {
  buildSalesReportCsv,
  buildSalesReportFilename,
  buildSalesReportPrintHtml,
} from '../../src/domain/salesReportExport';
import type {
  Ingredient,
  InventoryMovement,
  Order,
  UserProfile,
} from '../../src/types/pos';

function localIso(year: number, month: number, day: number, hour: number, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute, 0).toISOString();
}

describe('computeAnalytics', () => {
  const users: UserProfile[] = [
    { id: 'u-1', name: 'Carlos Perez', role: 'mesonero', pin: '1111', active: true },
    { id: 'u-2', name: 'Maria Gomez', role: 'mesonero', pin: '2222', active: true },
  ];

  const ingredients: Ingredient[] = [
    { id: 'ing-1', name: 'Pargo Fresco', unit: 'kg', stock: 1.5, minStock: 2 },
    { id: 'ing-2', name: 'Limon', unit: 'kg', stock: 5, minStock: 1 },
  ];

  const orders: Order[] = [
    {
      id: 'ord-1',
      locationId: 'mesa-1',
      locationLabel: 'Mesa 1',
      zone: 'mesas',
      waiterId: 'u-1',
      waiterName: 'Carlos',
      shiftId: 'shift-1',
      status: 'cerrada',
      items: [
        {
          id: 'i-1',
          menuItemId: 'm-pargo',
          name: 'Pargo Frito',
          quantity: 2,
          unitPriceUsd: 18,
          notes: '',
          sendsToKitchen: true,
          comandaId: 'c-1',
        },
        {
          id: 'i-2',
          menuItemId: 'm-cerveza',
          name: 'Cerveza',
          quantity: 4,
          unitPriceUsd: 2.5,
          notes: '',
          sendsToKitchen: false,
          comandaId: 'c-1',
        },
        {
          id: 'i-void',
          menuItemId: 'm-tostones',
          name: 'Tostones',
          quantity: 3,
          unitPriceUsd: 5,
          notes: '',
          sendsToKitchen: true,
          comandaId: 'c-1',
          voided: true,
        },
      ],
      totalUsd: 46,
      totalBs: 1840,
      exchangeRate: 40,
      payments: [
        createPaymentEntry({
          id: 'p-1',
          method: 'zelle',
          amountNative: 26,
          exchangeRate: 40,
          paidAt: localIso(2026, 11, 25, 13, 15),
        }),
        createPaymentEntry({
          id: 'p-2',
          method: 'debito_punto',
          amountNative: 800,
          exchangeRate: 40,
          paidAt: localIso(2026, 11, 25, 13, 16),
        }),
      ],
      openedAt: localIso(2026, 11, 25, 12, 30),
      closedAt: localIso(2026, 11, 25, 13, 16),
    },
    {
      id: 'ord-2',
      locationId: 'toldo-5',
      locationLabel: 'Toldo 5',
      zone: 'toldos',
      waiterId: 'u-2',
      waiterName: 'Maria',
      shiftId: 'shift-1',
      status: 'cerrada',
      items: [
        {
          id: 'i-3',
          menuItemId: 'm-pargo',
          name: 'Pargo Frito',
          quantity: 1,
          unitPriceUsd: 18,
          notes: '',
          sendsToKitchen: true,
          comandaId: 'c-2',
        },
        {
          id: 'i-4',
          menuItemId: 'm-ceviche',
          name: 'Ceviche Mixto',
          quantity: 1,
          unitPriceUsd: 12,
          notes: '',
          sendsToKitchen: true,
          comandaId: 'c-2',
        },
      ],
      totalUsd: 30,
      totalBs: 1500,
      exchangeRate: 50,
      payments: [
        createPaymentEntry({
          id: 'p-3',
          method: 'efectivo_usd',
          amountNative: 30,
          exchangeRate: 50,
          paidAt: localIso(2026, 11, 25, 13, 45),
        }),
      ],
      openedAt: localIso(2026, 11, 25, 13, 0),
      closedAt: localIso(2026, 11, 25, 13, 45),
    },
    {
      id: 'ord-3',
      locationId: 'toldo-8',
      locationLabel: 'Toldo 8',
      zone: 'toldos',
      waiterId: 'u-2',
      waiterName: 'Maria',
      shiftId: 'shift-1',
      status: 'cerrada',
      items: [
        {
          id: 'i-5',
          menuItemId: 'm-cerveza',
          name: 'Cerveza',
          quantity: 2,
          unitPriceUsd: 2.5,
          notes: '',
          sendsToKitchen: false,
          comandaId: 'c-3',
        },
      ],
      totalUsd: 5,
      totalBs: 250,
      exchangeRate: 50,
      payments: [
        createPaymentEntry({
          id: 'p-4',
          method: 'efectivo_bs',
          amountNative: 250,
          exchangeRate: 50,
          paidAt: localIso(2026, 11, 25, 16, 10),
        }),
      ],
      openedAt: localIso(2026, 11, 25, 15, 45),
      closedAt: localIso(2026, 11, 25, 16, 10),
    },
    // Excluded: open order
    {
      id: 'ord-open',
      locationId: 'mesa-2',
      locationLabel: 'Mesa 2',
      zone: 'mesas',
      waiterId: 'u-1',
      waiterName: 'Carlos',
      shiftId: 'shift-1',
      status: 'abierta',
      items: [
        {
          id: 'i-open',
          menuItemId: 'm-pargo',
          name: 'Pargo Frito',
          quantity: 5,
          unitPriceUsd: 18,
          notes: '',
          sendsToKitchen: true,
          comandaId: 'c-4',
        },
      ],
      totalUsd: 90,
      totalBs: 4500,
      exchangeRate: 50,
      payments: [],
      openedAt: localIso(2026, 11, 25, 16, 30),
    },
    // Excluded: outside range
    {
      id: 'ord-old',
      locationId: 'mesa-3',
      locationLabel: 'Mesa 3',
      zone: 'mesas',
      waiterId: 'u-1',
      waiterName: 'Carlos',
      shiftId: 'shift-0',
      status: 'cerrada',
      items: [],
      totalUsd: 100,
      totalBs: 4000,
      exchangeRate: 40,
      payments: [],
      openedAt: localIso(2026, 11, 24, 12, 0),
      closedAt: localIso(2026, 11, 24, 13, 0),
    },
  ];

  const movements: InventoryMovement[] = [
    {
      id: 'mov-1',
      ingredientId: 'ing-1',
      ingredientName: 'Pargo Fresco',
      type: 'venta',
      delta: -1.2,
      unit: 'kg',
      reason: 'Venta Mesa 1',
      referenceId: 'c-1',
      userId: 'u-1',
      createdAt: localIso(2026, 11, 25, 13, 0),
    },
    {
      id: 'mov-2',
      ingredientId: 'ing-1',
      ingredientName: 'Pargo Fresco',
      type: 'venta',
      delta: -0.6,
      unit: 'kg',
      reason: 'Venta Toldo 5',
      referenceId: 'c-2',
      userId: 'u-2',
      createdAt: localIso(2026, 11, 25, 13, 30),
    },
    {
      id: 'mov-3',
      ingredientId: 'ing-2',
      ingredientName: 'Limon',
      type: 'venta',
      delta: -0.3,
      unit: 'kg',
      reason: 'Venta Toldo 5',
      referenceId: 'c-2',
      userId: 'u-2',
      createdAt: localIso(2026, 11, 25, 13, 30),
    },
    // Non-venta or out-of-range movements should be ignored
    {
      id: 'mov-repos',
      ingredientId: 'ing-1',
      ingredientName: 'Pargo Fresco',
      type: 'reposicion',
      delta: 5,
      unit: 'kg',
      reason: 'Compra',
      userId: 'u-1',
      createdAt: localIso(2026, 11, 25, 10, 0),
    },
    {
      id: 'mov-old',
      ingredientId: 'ing-2',
      ingredientName: 'Limon',
      type: 'venta',
      delta: -2,
      unit: 'kg',
      reason: 'Ayer',
      userId: 'u-1',
      createdAt: localIso(2026, 11, 24, 15, 0),
    },
  ];

  it('computes revenue, top/bottom dishes, zones, peak hours, waiters, payments and ingredient usage', () => {
    const report = computeAnalytics(orders, movements, ingredients, users, {
      fromIso: localIso(2026, 11, 25, 0, 0),
      toIso: localIso(2026, 11, 25, 23, 59),
    });

    expect(report.ordersCount).toBe(3);
    expect(report.totalRevenueUsd).toBe(81);
    expect(report.totalRevenueBs).toBe(3590);
    expect(report.averageTicketUsd).toBe(27);

    // Top dishes: Cerveza (6 sold, $15), Pargo Frito (3 sold, $54), Ceviche Mixto (1 sold, $12)
    expect(report.topDishes.map((d) => [d.menuItemId, d.quantitySold, d.revenueUsd])).toEqual([
      ['m-cerveza', 6, 15],
      ['m-pargo', 3, 54],
      ['m-ceviche', 1, 12],
    ]);
    expect(report.bottomDishes.map((d) => d.menuItemId)).toEqual([
      'm-ceviche',
      'm-pargo',
      'm-cerveza',
    ]);

    // Zones
    expect(report.byZone.mesas).toEqual({
      ordersCount: 1,
      revenueUsd: 46,
      averageTicketUsd: 46,
    });
    expect(report.byZone.toldos).toEqual({
      ordersCount: 2,
      revenueUsd: 35,
      averageTicketUsd: 17.5,
    });

    // Peak hours
    const hour13 = report.byHour.find((h) => h.hour === 13);
    const hour16 = report.byHour.find((h) => h.hour === 16);
    expect(hour13).toEqual({ hour: 13, label: '13:00', ordersCount: 2, revenueUsd: 76 });
    expect(hour16).toEqual({ hour: 16, label: '16:00', ordersCount: 1, revenueUsd: 5 });

    // Payment breakdown preserving frozen rates (40 vs 50)
    expect(report.byPaymentMethod).toEqual({
      zelle: { count: 1, totalUsd: 26, totalBs: 1040 },
      efectivo_usd: { count: 1, totalUsd: 30, totalBs: 1500 },
      pago_movil: { count: 0, totalUsd: 0, totalBs: 0 },
      debito_punto: { count: 1, totalUsd: 20, totalBs: 800 },
      efectivo_bs: { count: 1, totalUsd: 5, totalBs: 250 },
    });

    // Waiters
    expect(report.byWaiter).toEqual([
      { waiterId: 'u-1', waiterName: 'Carlos Perez', ordersCount: 1, revenueUsd: 46 },
      { waiterId: 'u-2', waiterName: 'Maria Gomez', ordersCount: 2, revenueUsd: 35 },
    ]);

    // Ingredient consumption within range
    expect(report.ingredientUsage).toEqual([
      {
        ingredientId: 'ing-1',
        ingredientName: 'Pargo Fresco',
        unit: 'kg',
        consumedQuantity: 1.8,
        currentStock: 1.5,
        minStock: 2,
        needsRestock: true,
      },
      {
        ingredientId: 'ing-2',
        ingredientName: 'Limon',
        unit: 'kg',
        consumedQuantity: 0.3,
        currentStock: 5,
        minStock: 1,
        needsRestock: false,
      },
    ]);
  });
});

describe('computeSalesPeriodReport & salesReportExport', () => {
  const multiDateOrders: Order[] = [
    // Oct 28, 2026 (Wed, week of Oct 26 - Nov 1)
    {
      id: 'ord-oct-1',
      locationId: 'mesa-1',
      locationLabel: 'Mesa 1',
      zone: 'mesas',
      waiterId: 'u-1',
      waiterName: 'Carlos',
      shiftId: 's-1',
      status: 'cerrada',
      items: [],
      subtotalUsd: 50,
      ivaRate: 0.16,
      ivaUsd: 8,
      ivaBs: 400,
      totalUsd: 58,
      totalBs: 2900,
      exchangeRate: 50,
      payments: [
        createPaymentEntry({
          id: 'p-oct-1',
          method: 'zelle',
          amountNative: 58,
          exchangeRate: 50,
          paidAt: localIso(2026, 10, 28, 14, 0),
        }),
      ],
      openedAt: localIso(2026, 10, 28, 13, 0),
      closedAt: localIso(2026, 10, 28, 14, 0),
    },
    // Nov 25, 2026 (Wed, week of Nov 23 - Nov 29)
    {
      id: 'ord-nov-1',
      locationId: 'toldo-3',
      locationLabel: 'Toldo 3',
      zone: 'toldos',
      waiterId: 'u-2',
      waiterName: 'Maria',
      shiftId: 's-2',
      status: 'cerrada',
      items: [],
      subtotalUsd: 100,
      ivaRate: 0.16,
      ivaUsd: 16,
      ivaBs: 800,
      totalUsd: 116,
      totalBs: 5800,
      exchangeRate: 50,
      payments: [
        createPaymentEntry({
          id: 'p-nov-1',
          method: 'efectivo_usd',
          amountNative: 116,
          exchangeRate: 50,
          paidAt: localIso(2026, 11, 25, 15, 0),
        }),
      ],
      openedAt: localIso(2026, 11, 25, 14, 0),
      closedAt: localIso(2026, 11, 25, 15, 0),
    },
    // Nov 26, 2026 (Thu, same week of Nov 23 - Nov 29; legacy order without explicit IVA)
    {
      id: 'ord-nov-2',
      locationId: 'mesa-2',
      locationLabel: 'Mesa 2',
      zone: 'mesas',
      waiterId: 'u-1',
      waiterName: 'Carlos',
      shiftId: 's-3',
      status: 'cerrada',
      items: [],
      totalUsd: 40,
      totalBs: 2000,
      exchangeRate: 50,
      payments: [
        createPaymentEntry({
          id: 'p-nov-2',
          method: 'efectivo_bs',
          amountNative: 2000,
          exchangeRate: 50,
          paidAt: localIso(2026, 11, 26, 16, 0),
        }),
      ],
      openedAt: localIso(2026, 11, 26, 15, 0),
      closedAt: localIso(2026, 11, 26, 16, 0),
    },
    // Open order should be excluded
    {
      id: 'ord-nov-open',
      locationId: 'mesa-4',
      locationLabel: 'Mesa 4',
      zone: 'mesas',
      waiterId: 'u-1',
      waiterName: 'Carlos',
      shiftId: 's-3',
      status: 'abierta',
      items: [],
      totalUsd: 99,
      totalBs: 4950,
      exchangeRate: 50,
      payments: [],
      openedAt: localIso(2026, 11, 26, 17, 0),
    },
  ];

  const fullRange = {
    fromIso: localIso(2026, 10, 1, 0, 0),
    toIso: localIso(2026, 11, 30, 23, 59),
  };

  it('groups closed orders by day, week, and month chronologically with IVA and payment totals', () => {
    const daily = computeSalesPeriodReport(multiDateOrders, fullRange, 'day');
    expect(daily.rows.map((r) => [r.key, r.ordersCount, r.subtotalUsd, r.ivaUsd, r.totalUsd])).toEqual([
      ['2026-10-28', 1, 50, 8, 58],
      ['2026-11-25', 1, 100, 16, 116],
      ['2026-11-26', 1, 40, 0, 40],
    ]);
    expect(daily.totals.ordersCount).toBe(3);
    expect(daily.totals.subtotalUsd).toBe(190);
    expect(daily.totals.ivaUsd).toBe(24);
    expect(daily.totals.ivaBs).toBe(1200);
    expect(daily.totals.totalUsd).toBe(214);
    expect(daily.totals.totalBs).toBe(10700);

    const weekly = computeSalesPeriodReport(multiDateOrders, fullRange, 'week');
    expect(weekly.rows.map((r) => [r.key, r.ordersCount, r.totalUsd])).toEqual([
      ['2026-10-26', 1, 58],
      ['2026-11-23', 2, 156],
    ]);

    const monthly = computeSalesPeriodReport(multiDateOrders, fullRange, 'month');
    expect(monthly.rows.map((r) => [r.key, r.label, r.ordersCount, r.totalUsd])).toEqual([
      ['2026-10', 'Octubre 2026', 1, 58],
      ['2026-11', 'Noviembre 2026', 2, 156],
    ]);

    const consolidated = computeSalesPeriodReport(multiDateOrders, fullRange, 'period');
    expect(consolidated.rows).toHaveLength(1);
    expect(consolidated.rows[0].label).toBe('01/10/2026 – 30/11/2026');
    expect(consolidated.rows[0].ordersCount).toBe(3);
    expect(consolidated.rows[0].totalUsd).toBe(214);
  });

  it('generates Excel-compatible UTF-8 BOM CSV and printable HTML report', () => {
    const monthly = computeSalesPeriodReport(multiDateOrders, fullRange, 'month');
    const csv = buildSalesReportCsv(monthly, 'Brisa POS', '2026-10-01 a 2026-11-30');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Reporte de Ventas (Mensual),Brisa POS');
    expect(csv).toContain('Octubre 2026,1,50.00,8.00,400.00,58.00,2900.00');
    expect(csv).toContain('Noviembre 2026,2,140.00,16.00,800.00,156.00,7800.00');
    expect(csv).toContain('TOTAL,3,190.00,24.00,1200.00,214.00,10700.00');

    expect(buildSalesReportFilename('month', '2026-10-01', '2026-11-30')).toBe(
      'reporte-ventas-mensual-2026-10-01-a-2026-11-30.csv',
    );

    const html = buildSalesReportPrintHtml(monthly, 'Brisa POS', '2026-10-01 a 2026-11-30');
    expect(html).toContain('Reporte de Ventas (Mensual)');
    expect(html).toContain('Octubre 2026');
    expect(html).toContain('$214.00');
    expect(html).toContain('Bs 2,000.00');
  });
});
