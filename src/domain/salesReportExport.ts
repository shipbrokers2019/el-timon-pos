import type { Order, PaymentMethod } from '../types/pos';
import type { ReportGranularity, SalesPeriodReport, SalesPeriodTotals } from './analytics';
import {
  calculateOrderBreakdown,
  formatAmountVE,
  formatIvaPercent,
  resolveIvaRate,
  roundMoney,
} from './currency';

const INVOICE_METHOD_LABELS: Record<PaymentMethod, string> = {
  zelle: 'Zelle',
  efectivo_usd: 'Efectivo USD',
  pago_movil: 'Pago Móvil',
  debito_punto: 'Débito/Punto',
  efectivo_bs: 'Efectivo Bs',
};

function formatInvoiceDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });
}

function summarizeOrderPaymentsText(order: Order): string {
  if (order.payments.length === 0) return '—';
  return order.payments
    .map((p) => {
      const label = INVOICE_METHOD_LABELS[p.method];
      const amt =
        p.currency === 'USD'
          ? `$${formatAmountVE(p.amountNative)}`
          : `Bs ${formatAmountVE(p.amountNative)}`;
      return `${label} ${amt}`;
    })
    .join(' + ');
}

function resolveOrderAmounts(order: Order) {
  const ivaRate = resolveIvaRate(order.ivaRate);
  if (
    order.subtotalUsd !== undefined &&
    order.ivaUsd !== undefined &&
    order.ivaBs !== undefined
  ) {
    return {
      subtotalUsd: order.subtotalUsd,
      ivaRate,
      ivaUsd: order.ivaUsd,
      ivaBs: order.ivaBs,
      totalUsd: order.totalUsd,
      totalBs: order.totalBs,
    };
  }
  const bd = calculateOrderBreakdown(order.items, order.exchangeRate || 1, ivaRate);
  return {
    subtotalUsd: bd.subtotalUsd,
    ivaRate: bd.ivaRate,
    ivaUsd: bd.ivaUsd,
    ivaBs: bd.ivaBs,
    totalUsd: order.totalUsd || bd.totalUsd,
    totalBs: order.totalBs || bd.totalBs,
  };
}

const GRANULARITY_TITLES: Record<ReportGranularity, string> = {
  day: 'Diario',
  week: 'Semanal',
  month: 'Mensual',
  period: 'Por Período',
};

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function money(val: number): string {
  return val.toFixed(2);
}

function formatMoneyDisplay(val: number): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getCurrencyGroupTotals(row: SalesPeriodTotals): {
  divisasUsd: number;
  bolivaresUsd: number;
  bolivaresBs: number;
} {
  const divisasUsd =
    row.byPaymentMethod.zelle.totalUsd + row.byPaymentMethod.efectivo_usd.totalUsd;
  const bolivaresUsd =
    row.byPaymentMethod.pago_movil.totalUsd +
    row.byPaymentMethod.debito_punto.totalUsd +
    row.byPaymentMethod.efectivo_bs.totalUsd;
  const bolivaresBs =
    row.byPaymentMethod.pago_movil.totalBs +
    row.byPaymentMethod.debito_punto.totalBs +
    row.byPaymentMethod.efectivo_bs.totalBs;
  return { divisasUsd, bolivaresUsd, bolivaresBs };
}

function buildCsvRow(label: string, row: SalesPeriodTotals): string {
  const groups = getCurrencyGroupTotals(row);
  const cells = [
    label,
    row.ordersCount,
    money(row.subtotalUsd),
    money(row.ivaUsd),
    money(row.ivaBs),
    money(row.totalUsd),
    money(row.totalBs),
    money(row.averageTicketUsd),
    money(row.byPaymentMethod.zelle.totalUsd),
    money(row.byPaymentMethod.efectivo_usd.totalUsd),
    money(groups.divisasUsd),
    money(row.byPaymentMethod.pago_movil.totalBs),
    money(row.byPaymentMethod.debito_punto.totalBs),
    money(row.byPaymentMethod.efectivo_bs.totalBs),
    money(groups.bolivaresBs),
  ];
  return cells.map(escapeCsvCell).join(',');
}

/**
 * Generates an Excel-friendly UTF-8 BOM CSV string for accounting.
 */
export function buildSalesReportCsv(
  report: SalesPeriodReport,
  restaurantName: string,
  rangeLabel: string,
): string {
  const headerLines = [
    [escapeCsvCell(`Reporte de Ventas (${GRANULARITY_TITLES[report.granularity]})`), escapeCsvCell(restaurantName)].join(','),
    [escapeCsvCell('Rango'), escapeCsvCell(rangeLabel)].join(','),
    '',
    [
      'Período',
      'Cuentas',
      'Subtotal USD',
      'IVA USD',
      'IVA Bs',
      'Total USD',
      'Total Bs',
      'Ticket Promedio USD',
      'Zelle USD',
      'Efectivo USD',
      'Total Divisas USD',
      'Pago Móvil Bs',
      'Débito/Punto Bs',
      'Efectivo Bs',
      'Total Bolívares Bs',
    ]
      .map(escapeCsvCell)
      .join(','),
  ];

  const dataLines = report.rows.map((row) => buildCsvRow(row.label, row));
  const totalLine = buildCsvRow('TOTAL', report.totals);

  return `\uFEFF${[...headerLines, ...dataLines, totalLine].join('\r\n')}\r\n`;
}

/**
 * Builds a clean, standalone HTML document suitable for browser PDF export / printing.
 */
export function buildSalesReportPrintHtml(
  report: SalesPeriodReport,
  restaurantName: string,
  rangeLabel: string,
): string {
  const safeRange = rangeLabel.replace(/[\\/:*?"<>|]+/g, '-').trim();
  const title = `Reporte de Ventas ${GRANULARITY_TITLES[report.granularity]} ${safeRange} — ${restaurantName}`;
  const generatedAt = new Date().toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const rowsHtml = report.rows
    .map((row) => {
      const g = getCurrencyGroupTotals(row);
      return `
      <tr>
        <td><strong>${escapeHtml(row.label)}</strong></td>
        <td class="num">${row.ordersCount}</td>
        <td class="num"><strong>$${formatMoneyDisplay(row.totalUsd)}</strong></td>
        <td class="num usd">$${formatMoneyDisplay(g.divisasUsd)}</td>
        <td class="num ves">Bs ${formatMoneyDisplay(g.bolivaresBs)}</td>
      </tr>`;
    })
    .join('');

  const t = report.totals;
  const tg = getCurrencyGroupTotals(t);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0F2A36; margin: 20px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0E7490; padding-bottom: 10px; margin-bottom: 16px; }
    h1 { margin: 0 0 4px; font-size: 18px; }
    h2 { margin: 18px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; color: #0F2A36; }
    .meta { font-size: 11px; color: #475569; }
    .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 16px; }
    .card { border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 12px; background: #F8FAFC; }
    .card-title { font-size: 10px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; }
    .card-main { font-size: 18px; font-weight: 800; margin: 4px 0 2px; color: #0F2A36; font-variant-numeric: tabular-nums; }
    .card-detail { font-size: 11px; color: #475569; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #CBD5E1; padding: 7px 10px; text-align: left; }
    thead th { background: #F1F5F9; font-weight: 700; color: #334155; }
    tbody tr:nth-child(even) { background: #FAFAFA; }
    tfoot td { background: #E0F2FE; font-weight: 800; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .usd { color: #0E7490; font-weight: 700; }
    .ves { color: #047857; font-weight: 700; }
    .section-block { break-inside: avoid; page-break-inside: avoid; }
    @media print {
      body { margin: 0; }
      @page { size: portrait; margin: 14mm; }
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(restaurantName)} — Reporte de Ventas (${escapeHtml(GRANULARITY_TITLES[report.granularity])})</h1>
      <div class="meta">Rango: ${escapeHtml(rangeLabel)} · Montos registrados según tasa del día de cobro</div>
    </div>
    <div class="meta">Generado: ${escapeHtml(generatedAt)}</div>
  </header>

  <section class="summary-grid">
    <div class="card">
      <div class="card-title">Total Ventas (${t.ordersCount} cuentas)</div>
      <div class="card-main">$${formatMoneyDisplay(t.totalUsd)}</div>
      <div class="card-detail">Subtotal $${formatMoneyDisplay(t.subtotalUsd)} · IVA $${formatMoneyDisplay(t.ivaUsd)}</div>
    </div>
    <div class="card">
      <div class="card-title" style="color:#0E7490;">Cobrado en Divisas (USD)</div>
      <div class="card-main" style="color:#0E7490;">$${formatMoneyDisplay(tg.divisasUsd)}</div>
      <div class="card-detail">Zelle + Dólares en efectivo</div>
    </div>
    <div class="card">
      <div class="card-title" style="color:#047857;">Cobrado en Bolívares (VES)</div>
      <div class="card-main" style="color:#047857;">Bs ${formatMoneyDisplay(tg.bolivaresBs)}</div>
      <div class="card-detail">Pago Móvil + Punto + Efectivo Bs</div>
    </div>
  </section>

  <h2>1. Resumen por período</h2>
  <table>
    <thead>
      <tr>
        <th>Período</th>
        <th class="num">Cuentas</th>
        <th class="num">Total USD</th>
        <th class="num" style="color:#0E7490;">Divisas (USD)</th>
        <th class="num" style="color:#047857;">Bolívares (Bs)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td>TOTAL</td>
        <td class="num">${t.ordersCount}</td>
        <td class="num">$${formatMoneyDisplay(t.totalUsd)}</td>
        <td class="num usd">$${formatMoneyDisplay(tg.divisasUsd)}</td>
        <td class="num ves">Bs ${formatMoneyDisplay(tg.bolivaresBs)}</td>
      </tr>
    </tfoot>
  </table>

  <div class="section-block">
    <h2>2. Cuadre por método de pago</h2>
    <table>
      <thead>
        <tr>
          <th>Método de pago</th>
          <th class="num">Operaciones</th>
          <th class="num">Monto cobrado</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Zelle</td>
          <td class="num">${t.byPaymentMethod.zelle.count}</td>
          <td class="num usd">$${formatMoneyDisplay(t.byPaymentMethod.zelle.totalUsd)}</td>
        </tr>
        <tr>
          <td>Dólares en efectivo</td>
          <td class="num">${t.byPaymentMethod.efectivo_usd.count}</td>
          <td class="num usd">$${formatMoneyDisplay(t.byPaymentMethod.efectivo_usd.totalUsd)}</td>
        </tr>
        <tr>
          <td>Pago Móvil</td>
          <td class="num">${t.byPaymentMethod.pago_movil.count}</td>
          <td class="num ves">Bs ${formatMoneyDisplay(t.byPaymentMethod.pago_movil.totalBs)}</td>
        </tr>
        <tr>
          <td>Débito / Punto de venta</td>
          <td class="num">${t.byPaymentMethod.debito_punto.count}</td>
          <td class="num ves">Bs ${formatMoneyDisplay(t.byPaymentMethod.debito_punto.totalBs)}</td>
        </tr>
        <tr>
          <td>Bolívares en efectivo</td>
          <td class="num">${t.byPaymentMethod.efectivo_bs.count}</td>
          <td class="num ves">Bs ${formatMoneyDisplay(t.byPaymentMethod.efectivo_bs.totalBs)}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2">Total Divisas (USD)</td>
          <td class="num usd">$${formatMoneyDisplay(tg.divisasUsd)}</td>
        </tr>
        <tr>
          <td colspan="2">Total Bolívares (VES)</td>
          <td class="num ves">Bs ${formatMoneyDisplay(tg.bolivaresBs)}</td>
        </tr>
      </tfoot>
    </table>
  </div>
</body>
</html>`;
}

export function buildSalesReportFilename(
  granularity: ReportGranularity,
  fromDate: string,
  toDate: string,
): string {
  const unit =
    granularity === 'day'
      ? 'diario'
      : granularity === 'week'
        ? 'semanal'
        : granularity === 'month'
          ? 'mensual'
          : 'periodo';
  return `reporte-ventas-${unit}-${fromDate}-a-${toDate}.csv`;
}

export function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function openPrintableSalesReport(html: string): boolean {
  if (typeof document === 'undefined') {
    return false;
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument ?? iframe.contentWindow?.document;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    iframe.remove();
    return false;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  const printTitle = titleMatch
    ? titleMatch[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/[\\/:*?"<>|]+/g, '-')
        .trim()
    : null;
  const prevParentTitle = document.title;

  const restoreTitle = () => {
    if (printTitle) {
      document.title = prevParentTitle;
    }
  };

  const cleanup = () => {
    restoreTitle();
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  frameWin.addEventListener('afterprint', cleanup, { once: true });

  setTimeout(() => {
    try {
      if (printTitle) {
        document.title = printTitle;
      }
      frameWin.focus();
      frameWin.print();
    } catch {
      cleanup();
    }
  }, 150);

  // Fallback cleanup if afterprint does not fire
  setTimeout(cleanup, 60_000);
  return true;
}

export function buildInvoicesReportFilename(fromDate: string, toDate: string): string {
  return `reporte-facturas-${fromDate}-a-${toDate}.csv`;
}

export function buildInvoicesReportCsv(
  orders: Order[],
  restaurantName: string,
  rangeLabel: string,
): string {
  let sumSubtotalUsd = 0;
  let sumIvaUsd = 0;
  let sumIvaBs = 0;
  let sumTotalUsd = 0;
  let sumTotalBs = 0;

  const dataLines = orders.map((order) => {
    const a = resolveOrderAmounts(order);
    sumSubtotalUsd = roundMoney(sumSubtotalUsd + a.subtotalUsd);
    sumIvaUsd = roundMoney(sumIvaUsd + a.ivaUsd);
    sumIvaBs = roundMoney(sumIvaBs + a.ivaBs);
    sumTotalUsd = roundMoney(sumTotalUsd + a.totalUsd);
    sumTotalBs = roundMoney(sumTotalBs + a.totalBs);

    const cf = order.customerFiscal;
    return [
      order.id,
      formatInvoiceDateTime(order.closedAt ?? order.openedAt),
      order.locationLabel,
      order.waiterName,
      cf?.name?.trim() || 'Consumidor final',
      cf?.docId?.trim() || '',
      cf?.phone?.trim() || '',
      cf?.address?.trim() || '',
      money(a.subtotalUsd),
      formatIvaPercent(a.ivaRate),
      money(a.ivaUsd),
      money(a.ivaBs),
      money(a.totalUsd),
      money(a.totalBs),
      money(order.exchangeRate),
      summarizeOrderPaymentsText(order),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const totalLine = [
    'TOTAL',
    `${orders.length} factura(s)`,
    '',
    '',
    '',
    '',
    '',
    '',
    money(sumSubtotalUsd),
    '',
    money(sumIvaUsd),
    money(sumIvaBs),
    money(sumTotalUsd),
    money(sumTotalBs),
    '',
    '',
  ]
    .map(escapeCsvCell)
    .join(',');

  const headerLines = [
    [escapeCsvCell('Reporte de Facturas'), escapeCsvCell(restaurantName)].join(','),
    [escapeCsvCell('Período'), escapeCsvCell(rangeLabel)].join(','),
    '',
    [
      'N° Orden',
      'Fecha y Hora',
      'Mesa / Toldo',
      'Mesonero',
      'Cliente / Razón Social',
      'Cédula / RIF',
      'Teléfono',
      'Dirección',
      'Subtotal USD',
      'IVA %',
      'IVA USD',
      'IVA Bs',
      'Total USD',
      'Total Bs',
      'Tasa BCV',
      'Métodos de Pago',
    ]
      .map(escapeCsvCell)
      .join(','),
  ];

  return `\uFEFF${[...headerLines, ...dataLines, totalLine].join('\r\n')}\r\n`;
}

export function buildInvoicesReportPrintHtml(
  orders: Order[],
  restaurantName: string,
  rangeLabel: string,
): string {
  const safeRange = rangeLabel.replace(/[\\/:*?"<>|]+/g, '-').trim();
  const title = `Reporte de Facturas ${safeRange} — ${restaurantName}`;
  const generatedAt = new Date().toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  let sumSubtotalUsd = 0;
  let sumIvaUsd = 0;
  let sumTotalUsd = 0;
  let sumTotalBs = 0;

  const rowsHtml = orders
    .map((order) => {
      const a = resolveOrderAmounts(order);
      sumSubtotalUsd = roundMoney(sumSubtotalUsd + a.subtotalUsd);
      sumIvaUsd = roundMoney(sumIvaUsd + a.ivaUsd);
      sumTotalUsd = roundMoney(sumTotalUsd + a.totalUsd);
      sumTotalBs = roundMoney(sumTotalBs + a.totalBs);

      const cf = order.customerFiscal;
      const clientName = cf?.name?.trim() || 'Consumidor final';
      const clientDoc = cf?.docId?.trim() || '—';

      return `
      <tr>
        <td class="nowrap">${escapeHtml(formatInvoiceDateTime(order.closedAt ?? order.openedAt))}</td>
        <td><strong>${escapeHtml(order.locationLabel)}</strong><br/><span class="sub">${escapeHtml(order.waiterName)}</span></td>
        <td><strong>${escapeHtml(clientName)}</strong><br/><span class="sub">${escapeHtml(clientDoc)}</span></td>
        <td class="num">$${formatAmountVE(a.subtotalUsd)}</td>
        <td class="num">$${formatAmountVE(a.ivaUsd)} <span class="sub">(${escapeHtml(formatIvaPercent(a.ivaRate))})</span></td>
        <td class="num"><strong>$${formatAmountVE(a.totalUsd)}</strong></td>
        <td class="num ves">Bs ${formatAmountVE(a.totalBs)}</td>
        <td>${escapeHtml(summarizeOrderPaymentsText(order))}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0F2A36; margin: 18px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0E7490; padding-bottom: 10px; margin-bottom: 14px; }
    h1 { margin: 0 0 4px; font-size: 17px; }
    .meta { font-size: 11px; color: #475569; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; vertical-align: top; }
    thead th { background: #F1F5F9; font-weight: 700; color: #334155; }
    tbody tr:nth-child(even) { background: #FAFAFA; }
    tfoot td { background: #E0F2FE; font-weight: 800; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .nowrap { white-space: nowrap; }
    .sub { font-size: 10px; color: #64748B; }
    .ves { color: #047857; font-weight: 700; }
    @media print {
      body { margin: 0; }
      @page { size: landscape; margin: 10mm; }
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(restaurantName)} — Reporte de Facturas (${orders.length})</h1>
      <div class="meta">Período: ${escapeHtml(rangeLabel)}</div>
    </div>
    <div class="meta">Generado: ${escapeHtml(generatedAt)}</div>
  </header>
  <table>
    <thead>
      <tr>
        <th>Fecha / Hora</th>
        <th>Mesa / Mesonero</th>
        <th>Cliente / CI-RIF</th>
        <th class="num">Subtotal</th>
        <th class="num">IVA</th>
        <th class="num">Total USD</th>
        <th class="num">Total Bs</th>
        <th>Pagos</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">TOTAL (${orders.length} factura${orders.length === 1 ? '' : 's'})</td>
        <td class="num">$${formatAmountVE(sumSubtotalUsd)}</td>
        <td class="num">$${formatAmountVE(sumIvaUsd)}</td>
        <td class="num">$${formatAmountVE(sumTotalUsd)}</td>
        <td class="num ves">Bs ${formatAmountVE(sumTotalBs)}</td>
        <td></td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;
}
