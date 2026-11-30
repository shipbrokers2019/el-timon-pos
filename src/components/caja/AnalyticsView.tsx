import { Fragment, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Download,
  Package,
  Printer,
  TrendingDown,
  TrendingUp,
  Umbrella,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import {
  computeAnalytics,
  computeSalesPeriodReport,
  type ReportGranularity,
} from '../../domain/analytics';
import {
  buildSalesReportCsv,
  buildSalesReportFilename,
  buildSalesReportPrintHtml,
  openPrintableSalesReport,
  triggerCsvDownload,
} from '../../domain/salesReportExport';
import { usePos } from '../../store/PosProvider';
import type { PaymentMethod } from '../../types/pos';

type PeriodPreset = 'hoy' | 'semana' | 'mes' | '30d' | 'anio' | 'custom';

const PAYMENT_LABELS: ReadonlyArray<{ method: PaymentMethod; label: string }> = [
  { method: 'zelle', label: 'Zelle' },
  { method: 'efectivo_usd', label: 'Dólares en efectivo' },
  { method: 'pago_movil', label: 'Pago Móvil' },
  { method: 'debito_punto', label: 'Débito / Punto de venta' },
  { method: 'efectivo_bs', label: 'Bolívares en efectivo' },
];

function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildRange(
  preset: PeriodPreset,
  customFrom: string,
  customTo: string,
): { fromIso: string; toIso: string; fromDateStr: string; toDateStr: string; label: string } {
  const now = new Date();
  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999,
  );
  const todayStr = toLocalDateInputValue(now);

  if (preset === 'hoy') {
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    );
    return {
      fromIso: startOfToday.toISOString(),
      toIso: endOfToday.toISOString(),
      fromDateStr: todayStr,
      toDateStr: todayStr,
      label: `Hoy (${todayStr})`,
    };
  }

  if (preset === 'semana') {
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + diffToMonday,
      0,
      0,
      0,
      0,
    );
    const fromStr = toLocalDateInputValue(start);
    return {
      fromIso: start.toISOString(),
      toIso: endOfToday.toISOString(),
      fromDateStr: fromStr,
      toDateStr: todayStr,
      label: `Esta semana (${fromStr} a ${todayStr})`,
    };
  }

  if (preset === 'mes') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const fromStr = toLocalDateInputValue(start);
    return {
      fromIso: start.toISOString(),
      toIso: endOfToday.toISOString(),
      fromDateStr: fromStr,
      toDateStr: todayStr,
      label: `Este mes (${fromStr} a ${todayStr})`,
    };
  }

  if (preset === '30d') {
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 29,
      0,
      0,
      0,
      0,
    );
    const fromStr = toLocalDateInputValue(start);
    return {
      fromIso: start.toISOString(),
      toIso: endOfToday.toISOString(),
      fromDateStr: fromStr,
      toDateStr: todayStr,
      label: `Últimos 30 días (${fromStr} a ${todayStr})`,
    };
  }

  if (preset === 'anio') {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    const fromStr = toLocalDateInputValue(start);
    return {
      fromIso: start.toISOString(),
      toIso: endOfToday.toISOString(),
      fromDateStr: fromStr,
      toDateStr: todayStr,
      label: `Este año (${fromStr} a ${todayStr})`,
    };
  }

  const fromParts = customFrom.split('-').map(Number);
  const toParts = customTo.split('-').map(Number);
  const fromDate =
    fromParts.length === 3
      ? new Date(fromParts[0], fromParts[1] - 1, fromParts[2], 0, 0, 0, 0)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const toDate =
    toParts.length === 3
      ? new Date(toParts[0], toParts[1] - 1, toParts[2], 23, 59, 59, 999)
      : endOfToday;

  const fromStr = toLocalDateInputValue(fromDate);
  const toStr = toLocalDateInputValue(toDate);

  return {
    fromIso: fromDate.toISOString(),
    toIso: toDate.toISOString(),
    fromDateStr: fromStr,
    toDateStr: toStr,
    label: `${fromStr} a ${toStr}`,
  };
}

function formatQty(val: number): string {
  return Number(val.toFixed(3)).toString();
}

function formatMoney(val: number): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getCurrencySplit(byPaymentMethod: {
  zelle: { totalUsd: number; totalBs: number };
  efectivo_usd: { totalUsd: number; totalBs: number };
  pago_movil: { totalUsd: number; totalBs: number };
  debito_punto: { totalUsd: number; totalBs: number };
  efectivo_bs: { totalUsd: number; totalBs: number };
}): { divisasUsd: number; bolivaresUsd: number; bolivaresBs: number } {
  return {
    divisasUsd: byPaymentMethod.zelle.totalUsd + byPaymentMethod.efectivo_usd.totalUsd,
    bolivaresUsd:
      byPaymentMethod.pago_movil.totalUsd +
      byPaymentMethod.debito_punto.totalUsd +
      byPaymentMethod.efectivo_bs.totalUsd,
    bolivaresBs:
      byPaymentMethod.pago_movil.totalBs +
      byPaymentMethod.debito_punto.totalBs +
      byPaymentMethod.efectivo_bs.totalBs,
  };
}

export function AnalyticsView() {
  const { state } = usePos();
  const [preset, setPreset] = useState<PeriodPreset>('hoy');
  const [granularity, setGranularity] = useState<ReportGranularity>('day');
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const todayStr = useMemo(() => toLocalDateInputValue(new Date()), []);
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);

  const handleSelectPreset = (nextPreset: PeriodPreset) => {
    setPreset(nextPreset);
    setExportFeedback(null);
    if (nextPreset === 'anio') {
      setGranularity('month');
    } else if (nextPreset === 'hoy' || nextPreset === 'semana') {
      setGranularity('day');
    }
  };

  const range = useMemo(
    () => buildRange(preset, customFrom, customTo),
    [customFrom, customTo, preset],
  );

  const report = useMemo(
    () =>
      computeAnalytics(
        state.orders,
        state.movements,
        state.ingredients,
        state.users,
        range,
      ),
    [range, state.ingredients, state.movements, state.orders, state.users],
  );

  const periodReport = useMemo(
    () => computeSalesPeriodReport(state.orders, range, granularity),
    [granularity, range, state.orders],
  );

  const handleExportCsv = () => {
    if (periodReport.rows.length === 0) {
      return;
    }
    const csv = buildSalesReportCsv(
      periodReport,
      state.settings.printer.restaurantName,
      range.label,
    );
    const filename = buildSalesReportFilename(
      granularity,
      range.fromDateStr,
      range.toDateStr,
    );
    triggerCsvDownload(csv, filename);
    setExportFeedback(`Archivo ${filename} descargado para Excel / contabilidad.`);
  };

  const handlePrintPdf = () => {
    if (periodReport.rows.length === 0) {
      return;
    }
    const html = buildSalesReportPrintHtml(
      periodReport,
      state.settings.printer.restaurantName,
      range.label,
    );
    const opened = openPrintableSalesReport(html);
    if (!opened) {
      setExportFeedback('Activa las ventanas emergentes del navegador para guardar o imprimir el PDF.');
    } else {
      setExportFeedback(null);
    }
  };

  const topDishes = report.topDishes.slice(0, 6);
  const bottomDishes = report.bottomDishes.slice(0, 6);
  const maxDishQty = Math.max(1, ...topDishes.map((d) => d.quantitySold));

  const activeHours = useMemo(() => {
    const withSales = report.byHour.filter((h) => h.ordersCount > 0);
    if (withSales.length > 0) {
      return withSales;
    }
    return report.byHour.slice(9, 21);
  }, [report.byHour]);

  const maxHourRevenue = Math.max(1, ...activeHours.map((h) => h.revenueUsd));

  const totalZoneRevenue =
    report.byZone.mesas.revenueUsd + report.byZone.toldos.revenueUsd;
  const mesasShare =
    totalZoneRevenue > 0
      ? Math.round((report.byZone.mesas.revenueUsd / totalZoneRevenue) * 100)
      : 0;
  const toldosShare =
    totalZoneRevenue > 0
      ? Math.round((report.byZone.toldos.revenueUsd / totalZoneRevenue) * 100)
      : 0;

  const totalMethodRevenueUsd = PAYMENT_LABELS.reduce(
    (sum, { method }) => sum + report.byPaymentMethod[method].totalUsd,
    0,
  );

  return (
    <div className="space-y-6">
      {/* Period filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Período de estadísticas">
          {(
            [
              { id: 'hoy', label: 'Hoy' },
              { id: 'semana', label: 'Esta semana' },
              { id: 'mes', label: 'Este mes' },
              { id: '30d', label: '30 días' },
              { id: 'anio', label: 'Este año' },
              { id: 'custom', label: 'Rango personalizado' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={preset === item.id}
              onClick={() => handleSelectPreset(item.id)}
              className={`min-h-12 px-4 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                preset === item.id
                  ? 'bg-[#0E7490] border-[#0E7490] text-white'
                  : 'bg-white border-[#E5DFD3] text-[#0F2A36] hover:bg-[#F2EDE4]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-bold text-[#0F2A36] flex items-center gap-1.5">
              <span>Desde</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm font-semibold tabular-nums"
              />
            </label>
            <label className="text-xs font-bold text-[#0F2A36] flex items-center gap-1.5">
              <span>Hasta</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm font-semibold tabular-nums"
              />
            </label>
          </div>
        )}
      </div>

      {/* Summary Metrics Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-5 rounded-2xl bg-white border border-[#E5DFD3]">
          <p className="text-xs font-semibold text-[#0F2A36]/70">Ventas totales</p>
          <p className="mt-1 text-3xl font-extrabold text-[#0F2A36] tabular-nums">
            ${formatMoney(report.totalRevenueUsd)}
          </p>
          <p className="text-sm font-bold text-[#0E7490] tabular-nums">
            Bs {formatMoney(report.totalRevenueBs)}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E5DFD3]">
          <p className="text-xs font-semibold text-[#0F2A36]/70">Cuentas cerradas</p>
          <p className="mt-1 text-3xl font-extrabold text-[#0F2A36] tabular-nums">
            {report.ordersCount}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E5DFD3]">
          <p className="text-xs font-semibold text-[#0F2A36]/70">Ticket promedio</p>
          <p className="mt-1 text-3xl font-extrabold text-[#0F2A36] tabular-nums">
            ${formatMoney(report.averageTicketUsd)}
          </p>
        </div>
      </section>

      {/* Sales Report by Period (Day / Week / Month) for Accounting & Review */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-extrabold text-[#0F2A36]">
                Reporte de ventas por período
              </h2>
              <p className="text-xs font-semibold text-[#0F2A36]/70">
                Desglose contable (subtotal, IVA, totales y métodos de pago) · {range.label}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-xl bg-white border border-[#E5DFD3] p-1 gap-1"
              role="group"
              aria-label="Agrupación del reporte"
            >
              {(
                [
                  { id: 'day', label: 'Por día' },
                  { id: 'week', label: 'Por semana' },
                  { id: 'month', label: 'Por mes' },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={granularity === option.id}
                  onClick={() => {
                    setGranularity(option.id);
                    setExportFeedback(null);
                  }}
                  className={`min-h-10 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    granularity === option.id
                      ? 'bg-[#0E7490] text-white'
                      : 'text-[#0F2A36] hover:bg-[#F2EDE4]'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={periodReport.rows.length === 0}
              onClick={handleExportCsv}
              className="min-h-12 px-3.5 rounded-xl bg-[#047857] hover:bg-[#065F46] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Exportar Excel (CSV)</span>
            </button>

            <button
              type="button"
              disabled={periodReport.rows.length === 0}
              onClick={handlePrintPdf}
              className="min-h-12 px-3.5 rounded-xl bg-white border border-[#E5DFD3] hover:border-[#0E7490] disabled:opacity-45 text-[#0F2A36] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Printer className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
              <span>PDF / Imprimir</span>
            </button>
          </div>
        </div>

        {exportFeedback && (
          <div
            role="status"
            className="px-5 py-2.5 bg-[#047857]/10 border-b border-[#E5DFD3] text-xs font-bold text-[#047857]"
          >
            {exportFeedback}
          </div>
        )}

        {periodReport.rows.length === 0 ? (
          <p className="p-5 text-sm text-[#0F2A36]/70">
            Sin ventas cerradas en el período seleccionado para generar el reporte.
          </p>
        ) : (
          <div className="divide-y divide-[#E5DFD3]">
            {/* Clean 3-card summary: Total, Divisas USD, Bolívares VES */}
            {(() => {
              const t = periodReport.totals;
              const split = getCurrencySplit(t.byPaymentMethod);
              return (
                <div className="p-5 bg-[#FAF8F4] grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-white border border-[#E5DFD3] space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#0F2A36]/60">
                      Total · {t.ordersCount} cuentas
                    </p>
                    <p className="text-2xl font-extrabold text-[#0F2A36] tabular-nums">
                      ${formatMoney(t.totalUsd)}
                    </p>
                    <p className="text-xs text-[#0F2A36]/70 tabular-nums">
                      Subtotal ${formatMoney(t.subtotalUsd)} + IVA ${formatMoney(t.ivaUsd)}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-[#E5DFD3] space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#0E7490]">
                      En Divisas (USD)
                    </p>
                    <p className="text-2xl font-extrabold text-[#0E7490] tabular-nums">
                      ${formatMoney(split.divisasUsd)}
                    </p>
                    <p className="text-xs text-[#0F2A36]/75 tabular-nums">
                      Zelle ${formatMoney(t.byPaymentMethod.zelle.totalUsd)} · Efectivo $
                      {formatMoney(t.byPaymentMethod.efectivo_usd.totalUsd)}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-[#E5DFD3] space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#047857]">
                      En Bolívares (VES)
                    </p>
                    <p className="text-2xl font-extrabold text-[#047857] tabular-nums">
                      Bs {formatMoney(split.bolivaresBs)}
                    </p>
                    <p className="text-xs text-[#0F2A36]/75 tabular-nums">
                      Pago Móvil · Débito / Punto · Efectivo Bs
                    </p>
                  </div>
                </div>
              );
            })()}

            {/* Clean, scannable table with expandable per-period breakdown */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E5DFD3] bg-[#FAF8F4] text-xs font-bold text-[#0F2A36]/75">
                    <th className="py-3 px-4 whitespace-nowrap">Período</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Cuentas</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Total USD</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap text-[#0E7490]">
                      Divisas (USD)
                    </th>
                    <th className="py-3 px-3 text-right whitespace-nowrap text-[#047857]">
                      Bolívares (Bs)
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Desglose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD3]">
                  {periodReport.rows.map((row) => {
                    const split = getCurrencySplit(row.byPaymentMethod);
                    const isExpanded = expandedRowKey === row.key;
                    return (
                      <Fragment key={row.key}>
                        <tr className="hover:bg-[#FAF8F4]/70 transition-colors">
                          <td className="py-3 px-4 font-bold text-[#0F2A36] whitespace-nowrap">
                            {row.label}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                            {row.ordersCount}
                          </td>
                          <td className="py-3 px-3 text-right font-extrabold text-[#0F2A36] tabular-nums whitespace-nowrap">
                            ${formatMoney(row.totalUsd)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-[#0E7490] tabular-nums whitespace-nowrap">
                            ${formatMoney(split.divisasUsd)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-[#047857] tabular-nums whitespace-nowrap">
                            Bs {formatMoney(split.bolivaresBs)}
                          </td>
                          <td className="py-2 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedRowKey(isExpanded ? null : row.key)
                              }
                              className="min-h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white hover:border-[#0E7490] text-xs font-bold text-[#0E7490] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>{isExpanded ? 'Ocultar' : 'Detalle'}</span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-[#FAF8F4]">
                            <td colSpan={6} className="px-4 py-3.5">
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                                <div className="p-3 rounded-xl bg-white border border-[#E5DFD3] space-y-1">
                                  <p className="font-bold text-[#0F2A36]/65 uppercase text-[11px]">
                                    Facturación del período
                                  </p>
                                  <div className="flex justify-between tabular-nums">
                                    <span>Subtotal</span>
                                    <strong>${formatMoney(row.subtotalUsd)}</strong>
                                  </div>
                                  <div className="flex justify-between tabular-nums">
                                    <span>IVA</span>
                                    <strong>${formatMoney(row.ivaUsd)}</strong>
                                  </div>
                                  <div className="flex justify-between tabular-nums pt-1 border-t border-[#E5DFD3]">
                                    <span>Total ({row.ordersCount} cuentas)</span>
                                    <strong>${formatMoney(row.totalUsd)}</strong>
                                  </div>
                                </div>

                                <div className="p-3 rounded-xl bg-white border border-[#E5DFD3] space-y-1">
                                  <p className="font-bold text-[#0E7490] uppercase text-[11px]">
                                    Cobrado en Divisas (USD)
                                  </p>
                                  <div className="flex justify-between tabular-nums">
                                    <span>Zelle</span>
                                    <strong>
                                      ${formatMoney(row.byPaymentMethod.zelle.totalUsd)}
                                    </strong>
                                  </div>
                                  <div className="flex justify-between tabular-nums">
                                    <span>Dólares en efectivo</span>
                                    <strong>
                                      ${formatMoney(row.byPaymentMethod.efectivo_usd.totalUsd)}
                                    </strong>
                                  </div>
                                  <div className="flex justify-between tabular-nums pt-1 border-t border-[#E5DFD3] text-[#0E7490]">
                                    <span>Total Divisas</span>
                                    <strong>${formatMoney(split.divisasUsd)}</strong>
                                  </div>
                                </div>

                                <div className="p-3 rounded-xl bg-white border border-[#E5DFD3] space-y-1">
                                  <p className="font-bold text-[#047857] uppercase text-[11px]">
                                    Cobrado en Bolívares (Bs)
                                  </p>
                                  <div className="flex justify-between tabular-nums">
                                    <span>Pago Móvil</span>
                                    <strong>
                                      Bs {formatMoney(row.byPaymentMethod.pago_movil.totalBs)}
                                    </strong>
                                  </div>
                                  <div className="flex justify-between tabular-nums">
                                    <span>Débito / Punto</span>
                                    <strong>
                                      Bs {formatMoney(row.byPaymentMethod.debito_punto.totalBs)}
                                    </strong>
                                  </div>
                                  <div className="flex justify-between tabular-nums">
                                    <span>Bolívares efectivo</span>
                                    <strong>
                                      Bs {formatMoney(row.byPaymentMethod.efectivo_bs.totalBs)}
                                    </strong>
                                  </div>
                                  <div className="flex justify-between tabular-nums pt-1 border-t border-[#E5DFD3] text-[#047857]">
                                    <span>Total Bolívares</span>
                                    <strong>Bs {formatMoney(split.bolivaresBs)}</strong>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
                {(() => {
                  const t = periodReport.totals;
                  const split = getCurrencySplit(t.byPaymentMethod);
                  return (
                    <tfoot>
                      <tr className="border-t-2 border-[#0E7490]/30 bg-[#F2EDE4] font-extrabold text-[#0F2A36]">
                        <td className="py-3.5 px-4 whitespace-nowrap">TOTAL</td>
                        <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                          {t.ordersCount}
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                          ${formatMoney(t.totalUsd)}
                        </td>
                        <td className="py-3.5 px-3 text-right text-[#0E7490] tabular-nums whitespace-nowrap">
                          ${formatMoney(split.divisasUsd)}
                        </td>
                        <td className="py-3.5 px-3 text-right text-[#047857] tabular-nums whitespace-nowrap">
                          Bs {formatMoney(split.bolivaresBs)}
                        </td>
                        <td className="py-3.5 px-4" />
                      </tr>
                    </tfoot>
                  );
                })()}
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Top & Bottom Dishes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#047857]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">Platos más vendidos</h2>
          </div>
          {topDishes.length === 0 ? (
            <p className="p-5 text-sm text-[#0F2A36]/70">
              Sin ventas cerradas en el período seleccionado.
            </p>
          ) : (
            <ul className="divide-y divide-[#E5DFD3]">
              {topDishes.map((dish) => {
                const widthPct = Math.max(8, Math.round((dish.quantitySold / maxDishQty) * 100));
                return (
                  <li key={dish.menuItemId} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-[#0F2A36] truncate">{dish.name}</span>
                      <span className="shrink-0 font-extrabold text-[#0F2A36] tabular-nums">
                        {dish.quantitySold} u · ${formatMoney(dish.revenueUsd)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F2EDE4] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0E7490]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
            <TrendingDown className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">Menos vendidos</h2>
          </div>
          {bottomDishes.length === 0 ? (
            <p className="p-5 text-sm text-[#0F2A36]/70">
              Sin ventas cerradas en el período seleccionado.
            </p>
          ) : (
            <ul className="divide-y divide-[#E5DFD3]">
              {bottomDishes.map((dish) => (
                <li
                  key={dish.menuItemId}
                  className="px-4 py-3 flex items-center justify-between gap-2 text-sm"
                >
                  <span className="font-semibold text-[#0F2A36] truncate">{dish.name}</span>
                  <span className="shrink-0 font-bold text-[#0F2A36]/80 tabular-nums">
                    {dish.quantitySold} u · ${formatMoney(dish.revenueUsd)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Mesas vs Toldos Comparison */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
          <h2 className="text-base font-extrabold text-[#0F2A36]">
            Mesas vs. Toldos en la playa
          </h2>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#0F2A36]">
                <UtensilsCrossed className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
                <span>Mesas</span>
              </span>
              <span className="text-xs font-bold text-[#0E7490] tabular-nums">
                {mesasShare}% de ventas
              </span>
            </div>
            <p className="text-2xl font-extrabold text-[#0F2A36] tabular-nums">
              ${formatMoney(report.byZone.mesas.revenueUsd)}
            </p>
            <p className="text-xs font-semibold text-[#0F2A36]/75 tabular-nums">
              {report.byZone.mesas.ordersCount} cuenta(s) · Ticket promedio: $
              {formatMoney(report.byZone.mesas.averageTicketUsd)}
            </p>
            <div className="h-2 rounded-full bg-[#E5DFD3] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0E7490]"
                style={{ width: `${mesasShare}%` }}
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#0F2A36]">
                <Umbrella className="h-4 w-4 text-[#047857]" aria-hidden="true" />
                <span>Toldos en la playa</span>
              </span>
              <span className="text-xs font-bold text-[#047857] tabular-nums">
                {toldosShare}% de ventas
              </span>
            </div>
            <p className="text-2xl font-extrabold text-[#0F2A36] tabular-nums">
              ${formatMoney(report.byZone.toldos.revenueUsd)}
            </p>
            <p className="text-xs font-semibold text-[#0F2A36]/75 tabular-nums">
              {report.byZone.toldos.ordersCount} cuenta(s) · Ticket promedio: $
              {formatMoney(report.byZone.toldos.averageTicketUsd)}
            </p>
            <div className="h-2 rounded-full bg-[#E5DFD3] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#047857]"
                style={{ width: `${toldosShare}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Peak Hours & Payment Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">Horas pico</h2>
          </div>
          <div className="p-4 space-y-2.5">
            {activeHours.map((entry) => {
              const widthPct =
                entry.revenueUsd > 0
                  ? Math.max(6, Math.round((entry.revenueUsd / maxHourRevenue) * 100))
                  : 0;
              return (
                <div
                  key={entry.hour}
                  className="grid grid-cols-[54px_1fr_110px] items-center gap-2.5 text-xs"
                >
                  <span className="font-bold text-[#0F2A36] tabular-nums">{entry.label}</span>
                  <div className="h-3 rounded-full bg-[#F2EDE4] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0E7490]"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="text-right font-bold text-[#0F2A36] tabular-nums">
                    ${formatMoney(entry.revenueUsd)} ({entry.ordersCount})
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">Métodos de pago</h2>
          </div>
          <ul className="divide-y divide-[#E5DFD3]">
            {PAYMENT_LABELS.map(({ method, label }) => {
              const bucket = report.byPaymentMethod[method];
              const pct =
                totalMethodRevenueUsd > 0
                  ? Math.round((bucket.totalUsd / totalMethodRevenueUsd) * 100)
                  : 0;
              return (
                <li key={method} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-bold text-[#0F2A36]">{label}</span>
                    <span className="font-extrabold text-[#0F2A36] tabular-nums">
                      ${formatMoney(bucket.totalUsd)} ({pct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#0F2A36]/70 tabular-nums">
                    <span>{bucket.count} operación(es)</span>
                    <span>Bs {formatMoney(bucket.totalBs)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F2EDE4] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#047857]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Waiter Performance & Recipe Ingredient Consumption */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
            <Users className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">
              Rendimiento por mesonero
            </h2>
          </div>
          {report.byWaiter.length === 0 ? (
            <p className="p-5 text-sm text-[#0F2A36]/70">
              Sin cuentas cerradas en el período.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E5DFD3] bg-[#FAF8F4] text-xs font-bold text-[#0F2A36]/80">
                    <th className="py-2.5 px-4">Mesonero</th>
                    <th className="py-2.5 px-4 text-right">Cuentas</th>
                    <th className="py-2.5 px-4 text-right">Total USD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD3]">
                  {report.byWaiter.map((waiter) => (
                    <tr key={waiter.waiterId}>
                      <td className="py-2.5 px-4 font-bold text-[#0F2A36]">
                        {waiter.waiterName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                        {waiter.ordersCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-extrabold text-[#0E7490] tabular-nums">
                        ${formatMoney(waiter.revenueUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
            <Package className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">
              Consumo de insumos por recetas
            </h2>
          </div>
          {report.ingredientUsage.length === 0 ? (
            <p className="p-5 text-sm text-[#0F2A36]/70">
              Sin consumo registrado en el período.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E5DFD3] bg-[#FAF8F4] text-xs font-bold text-[#0F2A36]/80">
                    <th className="py-2.5 px-4">Insumo</th>
                    <th className="py-2.5 px-4 text-right">Consumido</th>
                    <th className="py-2.5 px-4 text-right">Stock actual</th>
                    <th className="py-2.5 px-4">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD3]">
                  {report.ingredientUsage.map((row) => (
                    <tr key={row.ingredientId}>
                      <td className="py-2.5 px-4 font-bold text-[#0F2A36]">
                        {row.ingredientName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                        {formatQty(row.consumedQuantity)} {row.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold tabular-nums">
                        {formatQty(row.currentStock)} {row.unit}
                      </td>
                      <td className="py-2.5 px-4">
                        {row.needsRestock ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-[#B45309] text-white text-xs font-bold">
                            Reponer
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-[#047857]/12 text-[#047857] text-xs font-bold">
                            OK
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
