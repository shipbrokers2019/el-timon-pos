import { beforeEach, describe, expect, it } from 'vitest';
import { computeAnalytics } from '../../src/domain/analytics';
import {
  calculateOrderBreakdown,
  createPaymentEntry,
  roundMoney,
  usdToBs,
} from '../../src/domain/currency';
import { calculateMenuItemMargin } from '../../src/domain/recipes';
import { LocalPosRepository } from '../../src/services/posRepository';

describe('Simulación Integral de 5 Clientes — Todos los Módulos del POS', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('recorre las 5 mesas/clientes pasando por Mesonero, Cocina, Cambio/Unión, Anulación, Pre-cuenta, Cobro Mixto/Dividido, Arqueo, Kardex y Reportes', async () => {
    const repo = new LocalPosRepository();
    const initial = repo.getState();
    const rate = initial.settings.exchangeRate; // 52.5 Bs/USD
    let paySeq = 1;
    const pay = (
      method: Parameters<typeof createPaymentEntry>[0]['method'],
      amountNative: number,
    ) =>
      createPaymentEntry({
        id: `pay-sim-${paySeq++}`,
        method,
        amountNative,
        exchangeRate: rate,
        paidAt: new Date().toISOString(),
      });
    const admin = initial.users.find((u) => u.role === 'caja_admin')!;
    const carlos = initial.users.find((u) => u.id === 'user-carlos')!;
    const maria = initial.users.find((u) => u.id === 'user-maria')!;

    const pescadoItem = initial.menu.find((m) => m.name.toLowerCase().includes('pescado'))!;
    const hamburguesaItem = initial.menu.find((m) => m.name.toLowerCase().includes('hamburguesa'))!;
    const cevicheItem = initial.menu.find((m) => m.name.toLowerCase().includes('ceviche'))!;
    const cervezaItem = initial.menu.find((m) => m.name.toLowerCase().includes('cerveza'))!;
    const aguaItem = initial.menu.find((m) => m.name.toLowerCase().includes('agua'))!;
    const tostonesItem = initial.menu.find((m) => m.name.toLowerCase().includes('tostones'))!;

    const carneBefore = initial.ingredients.find((i) => i.id === 'ing-carne-molida')!.stock;

    // -------------------------------------------------------------------------
    // FASE 0: Apertura de caja — Fondo inicial y Gastos menores
    // -------------------------------------------------------------------------
    await repo.updateShiftOpeningCash(100, 2000);
    await repo.addShiftExpense({
      description: 'Compra de hielo',
      currency: 'USD',
      amountNative: 12,
      createdBy: admin.id,
    });
    await repo.addShiftExpense({
      description: 'Limones frescos',
      currency: 'VES',
      amountNative: 500,
      createdBy: admin.id,
    });

    // -------------------------------------------------------------------------
    // CLIENTE 1 (Mesa 1): 2 rondas, Cocina -> Listo, Pre-cuenta, Descuento + Propina,
    //                     Datos fiscales (guarda en directorio) y Pago Mixto
    // -------------------------------------------------------------------------
    const c1Round1 = await repo.submitComanda({
      locationId: 'mesa-1',
      waiterId: carlos.id,
      waiterName: carlos.name,
      items: [
        { menuItemId: pescadoItem.id, quantity: 1, notes: 'Bien tostado' },
        { menuItemId: cervezaItem.id, quantity: 2, notes: 'Bien frías' },
      ],
      customerFiscal: {
        name: 'Juan Pérez',
        docId: 'V-12345678',
        phone: '0414-1112233',
        address: 'Lechería, Av. Principal',
      },
    });

    // Cocina recibe SOLO el pescado (no las cervezas)
    expect(c1Round1.comanda).not.toBeNull();
    expect(c1Round1.comanda!.items).toHaveLength(1);
    expect(c1Round1.comanda!.items[0].menuItemId).toBe(pescadoItem.id);

    // Cocina marca Listo para retirar -> alerta en Mesa 1 -> Mesonero confirma entrega
    await repo.updateComandaStatus(c1Round1.comanda!.id, 'lista');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-1')!.kitchenReadyAlert).toBe(true);
    await repo.acknowledgeKitchenReady('mesa-1');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-1')!.kitchenReadyAlert).toBe(false);

    // Ronda 2 del Cliente 1
    const c1Round2 = await repo.submitComanda({
      locationId: 'mesa-1',
      waiterId: carlos.id,
      waiterName: carlos.name,
      items: [{ menuItemId: cevicheItem.id, quantity: 1, notes: '' }],
    });
    expect(c1Round2.comanda?.roundNumber).toBe(2);

    // Ronda 3 del Cliente 1 (bebida adicional)
    const c1Round3 = await repo.submitComanda({
      locationId: 'mesa-1',
      waiterId: carlos.id,
      waiterName: carlos.name,
      items: [{ menuItemId: aguaItem.id, quantity: 1, notes: '' }],
    });
    expect(c1Round3.order.items.length).toBe(4);

    // Mesonero pide cuenta -> Caja emite Pre-cuenta 80mm -> Mesonero la recibe
    await repo.requestCheck('mesa-1');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-1')!.status).toBe('por_cobrar');

    const preCuentaJob = await repo.createPreCuentaPrintJob(c1Round1.order.id);
    expect(preCuentaJob.type).toBe('precuenta');
    expect(preCuentaJob.textPreview).toContain('Juan Pérez');
    expect(preCuentaJob.textPreview).toContain('V-12345678');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-1')!.preFacturaReady).toBe(true);
    expect(
      repo.getState().orders.find((o) => o.id === c1Round1.order.id)!.preFactura?.customerFiscal
        ?.docId,
    ).toBe('V-12345678');

    // Caja aplica Descuento ($3.00) + Propina ($2.50) y cobra Mixto (Zelle + Pago Móvil)
    const c1Adjusted = await repo.updateOrderAdjustments(c1Round1.order.id, {
      discountUsd: 3,
      discountReason: 'Cliente frecuente',
      tipUsd: 2.5,
    });
    const halfUsd = roundMoney(c1Adjusted.totalUsd / 2);
    const restBs = usdToBs(roundMoney(c1Adjusted.totalUsd - halfUsd), rate);

    const c1Closed = await repo.settleOrder(c1Adjusted.id, [
      pay('zelle', halfUsd),
      pay('pago_movil', restBs),
    ]);
    expect(c1Closed.status).toBe('cerrada');
    expect(c1Closed.discountUsd).toBe(3);
    expect(c1Closed.tipUsd).toBe(2.5);
    expect(repo.getState().locations.find((l) => l.id === 'mesa-1')!.status).toBe('libre');

    // Comprobante 80mm automático incluye Descuento y Servicio/Propina
    const c1Receipt = await repo.createPreCuentaPrintJob(c1Closed.id);
    expect(c1Receipt.textPreview).toContain('COMPROBANTE DE PAGO');
    expect(c1Receipt.textPreview).toContain('Descuento (');
    expect(c1Receipt.textPreview).toContain('Servicio / Propina:');

    // Directorio de clientes guardó automáticamente a Juan Pérez
    expect((repo.getState().customers ?? []).some((c) => c.docId === 'V-12345678')).toBe(true);

    // -------------------------------------------------------------------------
    // CLIENTE 2 (Toldo 2 -> Cambio a Mesa 4 -> Anulación parcial restock -> Cobro dividido)
    // -------------------------------------------------------------------------
    await repo.submitComanda({
      locationId: 'toldo-2',
      waiterId: maria.id,
      waiterName: maria.name,
      items: [
        { menuItemId: hamburguesaItem.id, quantity: 2, notes: 'Sin cebolla' },
        { menuItemId: aguaItem.id, quantity: 2, notes: '' },
      ],
    });

    // Empieza a llover: trasladar Toldo 2 -> Mesa 4
    const c2Moved = await repo.moveOrderToLocation('toldo-2', 'mesa-4');
    expect(c2Moved.locationId).toBe('mesa-4');
    expect(c2Moved.locationLabel).toBe('Mesa 4');
    expect(repo.getState().locations.find((l) => l.id === 'toldo-2')!.status).toBe('libre');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-4')!.status).toBe('ocupada');

    // Anular la línea de Hamburguesa con devolución a inventario (restock)
    const burgerOrderItem = c2Moved.items.find((i) => i.menuItemId === hamburguesaItem.id)!;
    await repo.voidOrderItem(
      c2Moved.id,
      burgerOrderItem.id,
      'restock',
      'Cliente cambió de opinión',
      admin,
    );

    // Stock de carne molida debe haber vuelto exactamente al valor inicial
    const carneAfterRestock = repo
      .getState()
      .ingredients.find((i) => i.id === 'ing-carne-molida')!.stock;
    expect(carneAfterRestock).toBe(carneBefore);

    // Cocina recibió alerta ANULACIÓN — NO PREPARAR
    const voidAlert = repo
      .getState()
      .comandas.find((c) => c.orderId === c2Moved.id && c.isVoidAlert === true);
    expect(voidAlert).toBeDefined();

    // Cobro dividido en 2 partes (Débito + Efectivo USD)
    const c2AfterVoid = repo.getState().orders.find((o) => o.id === c2Moved.id)!;
    const part1Usd = roundMoney(c2AfterVoid.totalUsd / 2);
    const part2Usd = roundMoney(c2AfterVoid.totalUsd - part1Usd);
    const c2Closed = await repo.settleOrder(c2AfterVoid.id, [
      pay('debito_punto', usdToBs(part1Usd, rate)),
      pay('efectivo_usd', part2Usd),
    ]);
    expect(c2Closed.status).toBe('cerrada');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-4')!.status).toBe('libre');

    // -------------------------------------------------------------------------
    // CLIENTES 3 & 4 (Caja abre Mesa 5 -> Mesonero Carlos toma control ->
    //                 Unir Mesa 5 en Mesa 6 -> Autocompletar cliente -> Cobrar)
    // -------------------------------------------------------------------------
    const c3AdminOpen = await repo.submitComanda({
      locationId: 'mesa-5',
      waiterId: admin.id,
      waiterName: admin.name,
      items: [{ menuItemId: tostonesItem.id, quantity: 1, notes: '' }],
    });
    expect(c3AdminOpen.order.waiterId).toBe(admin.id);

    // Mesonero Carlos agrega producto a Mesa 5 -> toma el control
    const c3Takeover = await repo.submitComanda({
      locationId: 'mesa-5',
      waiterId: carlos.id,
      waiterName: carlos.name,
      items: [{ menuItemId: cervezaItem.id, quantity: 2, notes: '' }],
    });
    expect(c3Takeover.order.waiterId).toBe(carlos.id);
    expect(c3Takeover.order.waiterName).toBe(carlos.name);

    // Cliente 4 abre Mesa 6 con María
    const c4Open = await repo.submitComanda({
      locationId: 'mesa-6',
      waiterId: maria.id,
      waiterName: maria.name,
      items: [{ menuItemId: pescadoItem.id, quantity: 1, notes: '' }],
    });

    // Unir Mesa 5 dentro de Mesa 6
    const mergedOrder = await repo.mergeOrders('mesa-5', 'mesa-6');
    expect(mergedOrder.id).toBe(c4Open.order.id);
    expect(mergedOrder.items).toHaveLength(3);
    expect(repo.getState().locations.find((l) => l.id === 'mesa-5')!.status).toBe('libre');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-6')!.activeOrderId).toBe(
      mergedOrder.id,
    );

    const expectedMergedBreakdown = calculateOrderBreakdown(mergedOrder.items, rate);
    expect(mergedOrder.totalUsd).toBe(expectedMergedBreakdown.totalUsd);

    // Autocompletar cliente guardado (Juan Pérez) en Mesa 6 y cobrar en Efectivo Bs + Zelle
    const savedCustomer = (repo.getState().customers ?? []).find(
      (c) => c.docId === 'V-12345678',
    )!;
    await repo.updateOrderCustomerFiscal(mergedOrder.id, {
      name: savedCustomer.name,
      docId: savedCustomer.docId,
      phone: savedCustomer.phone,
      address: savedCustomer.address,
    });

    const cashBsPart = 500;
    const cashUsdEq = roundMoney(cashBsPart / rate);
    const zelleRemUsd = roundMoney(mergedOrder.totalUsd - cashUsdEq);
    const c34Closed = await repo.settleOrder(mergedOrder.id, [
      pay('efectivo_bs', cashBsPart),
      pay('zelle', zelleRemUsd),
    ]);
    expect(c34Closed.status).toBe('cerrada');
    expect(repo.getState().locations.find((l) => l.id === 'mesa-6')!.status).toBe('libre');

    // -------------------------------------------------------------------------
    // CLIENTE 5 (Toldo 7): Pide 1 Pescado y se va -> Anulación total (merma) ->
    //                      Liberar Toldo 7 sin consumo
    // -------------------------------------------------------------------------
    const c5Open = await repo.submitComanda({
      locationId: 'toldo-7',
      waiterId: carlos.id,
      waiterName: carlos.name,
      items: [{ menuItemId: pescadoItem.id, quantity: 1, notes: '' }],
    });
    await repo.voidOrderItem(
      c5Open.order.id,
      c5Open.order.items[0].id,
      'merma',
      'Cliente se retiró',
      admin,
    );
    expect(repo.getState().orders.find((o) => o.id === c5Open.order.id)!.totalUsd).toBe(0);

    // Liberar Toldo 7 (sin consumo)
    await repo.releaseLocation('toldo-7');
    expect(repo.getState().locations.find((l) => l.id === 'toldo-7')!.status).toBe('libre');
    expect(repo.getState().orders.find((o) => o.id === c5Open.order.id)).toBeUndefined();

    // Todas las 28 ubicaciones deben estar Libres al final del servicio
    expect(repo.getState().locations.every((l) => l.status === 'libre')).toBe(true);

    // -------------------------------------------------------------------------
    // CIERRE DE CAJA, ARQUEO FÍSICO, KARDEX, MÁRGENES Y ESTADÍSTICAS
    // -------------------------------------------------------------------------
    const expectedCashUsd = roundMoney(100 + part2Usd - 12);
    const expectedCashBs = roundMoney(2000 + cashBsPart - 500);

    const { shift: closedShift, printJob: closeTicket } = await repo.closeShift(
      admin.id,
      'Turno completo 5 clientes',
      {
        countedCashUsd: expectedCashUsd,
        countedCashBs: expectedCashBs,
      },
    );

    expect(closedShift.status).toBe('cerrado');
    expect(closedShift.ordersCount).toBe(3); // C1, C2, C3+C4 unida (C5 anulada no suma)
    expect(closedShift.totalSalesUsd).toBe(
      roundMoney(c1Closed.totalUsd + c2Closed.totalUsd + c34Closed.totalUsd),
    );
    expect(closeTicket.textPreview).toContain('Tasa BCV:');
    expect(closeTicket.textPreview).toContain('ARQUEO DE EFECTIVO');
    expect(closeTicket.textPreview).toContain('Fondo inicial:');
    expect(closeTicket.textPreview).toContain('Gastos (2):');
    expect(closeTicket.textPreview).toContain('Diferencia:');

    // Márgenes de receta calculados correctamente
    const pescadoMargin = calculateMenuItemMargin(pescadoItem, repo.getState().ingredients);
    expect(pescadoMargin.costUsd).toBeGreaterThan(0);
    expect(pescadoMargin.marginPct).toBeGreaterThan(0);

    // Kardex registró ventas, devolución por anulación y merma
    const movementTypes = new Set(repo.getState().movements.map((m) => m.type));
    expect(movementTypes.has('venta')).toBe(true);
    expect(movementTypes.has('anulacion_devolucion')).toBe(true);
    expect(movementTypes.has('merma')).toBe(true);

    // Estadísticas / Reporte de Facturas
    const finalState = repo.getState();
    const summary = computeAnalytics(
      finalState.orders,
      finalState.movements,
      finalState.ingredients,
      finalState.users,
      {
        fromIso: new Date(Date.now() - 86_400_000).toISOString(),
        toIso: new Date(Date.now() + 86_400_000).toISOString(),
      },
    );
    expect(summary.ordersCount).toBe(3);
    expect(summary.totalRevenueUsd).toBe(closedShift.totalSalesUsd);
    expect(summary.topDishes.length).toBeGreaterThan(0);
  });
});
