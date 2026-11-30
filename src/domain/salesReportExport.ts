import type { ReportGranularity, SalesPeriodReport, SalesPeriodTotals } from './analytics';

const GRANULARITY_TITLES: Record<ReportGranularity, string> = {
  day: 'Diario',
  week: 'Semanal',
  month: 'Mensual',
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

function buildCsvRow(label: string, row: SalesPeriodTotals): string {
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
    money(row.byPaymentMethod.debito_punto.totalUsd),
    money(row.byPaymentMethod.debito_punto.totalBs),
    money(row.byPaymentMethod.efectivo_bs.totalUsd),
    money(row.byPaymentMethod.efectivo_bs.totalBs),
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
      'Débito/Punto USD',
      'Débito/Punto Bs',
      'Efectivo Bs (eq. USD)',
      'Efectivo Bs',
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
  const title = `Reporte de Ventas ${GRANULARITY_TITLES[report.granularity]} — ${restaurantName}`;
  const generatedAt = new Date().toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const rowsHtml = report.rows
    .map(
      (row) => `
      <tr>
        <td><strong>${escapeHtml(row.label)}</strong></td>
        <td class="num">${row.ordersCount}</td>
        <td class="num">$${money(row.subtotalUsd)}</td>
        <td class="num">$${money(row.ivaUsd)}</td>
        <td class="num"><strong>$${money(row.totalUsd)}</strong></td>
        <td class="num">Bs ${money(row.totalBs)}</td>
        <td class="num">$${money(row.byPaymentMethod.zelle.totalUsd)}</td>
        <td class="num">$${money(row.byPaymentMethod.efectivo_usd.totalUsd)}</td>
        <td class="num">$${money(row.byPaymentMethod.debito_punto.totalUsd)}</td>
        <td class="num">Bs ${money(row.byPaymentMethod.efectivo_bs.totalBs)}</td>
      </tr>`,
    )
    .join('');

  const t = report.totals;

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0F2A36; margin: 24px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0E7490; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    .meta { font-size: 12px; color: #475569; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi { border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 12px; background: #F8FAFC; }
    .kpi-label { font-size: 11px; color: #475569; text-transform: uppercase; letter-spacing: 0.03em; }
    .kpi-value { font-size: 18px; font-weight: 800; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; }
    thead th { background: #F1F5F9; font-weight: 700; }
    tfoot td { background: #E0F2FE; font-weight: 800; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    @media print {
      body { margin: 0; }
      @page { size: landscape; margin: 12mm; }
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(restaurantName)} — Reporte de Ventas (${escapeHtml(GRANULARITY_TITLES[report.granularity])})</h1>
      <div class="meta">Rango: ${escapeHtml(rangeLabel)}</div>
    </div>
    <div class="meta">Generado: ${escapeHtml(generatedAt)}</div>
  </header>

  <section class="kpis">
    <div class="kpi">
      <div class="kpi-label">Total USD</div>
      <div class="kpi-value">$${money(t.totalUsd)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Bs</div>
      <div class="kpi-value">Bs ${money(t.totalBs)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">IVA Acumulado</div>
      <div class="kpi-value">$${money(t.ivaUsd)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Cuentas cerradas</div>
      <div class="kpi-value">${t.ordersCount}</div>
    </div>
  </section>

  <table>
    <thead>
      <tr>
        <th>Período</th>
        <th class="num">Cuentas</th>
        <th class="num">Subtotal USD</th>
        <th class="num">IVA USD</th>
        <th class="num">Total USD</th>
        <th class="num">Total Bs</th>
        <th class="num">Zelle</th>
        <th class="num">Efec. USD</th>
        <th class="num">Débito/Punto</th>
        <th class="num">Efec. Bs</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td>TOTAL</td>
        <td class="num">${t.ordersCount}</td>
        <td class="num">$${money(t.subtotalUsd)}</td>
        <td class="num">$${money(t.ivaUsd)}</td>
        <td class="num">$${money(t.totalUsd)}</td>
        <td class="num">Bs ${money(t.totalBs)}</td>
        <td class="num">$${money(t.byPaymentMethod.zelle.totalUsd)}</td>
        <td class="num">$${money(t.byPaymentMethod.efectivo_usd.totalUsd)}</td>
        <td class="num">$${money(t.byPaymentMethod.debito_punto.totalUsd)}</td>
        <td class="num">Bs ${money(t.byPaymentMethod.efectivo_bs.totalBs)}</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;
}

export function buildSalesReportFilename(
  granularity: ReportGranularity,
  fromDate: string,
  toDate: string,
): string {
  const unit = granularity === 'day' ? 'diario' : granularity === 'week' ? 'semanal' : 'mensual';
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
  const printWindow = window.open('', '_blank', 'noopener,noreferrer,width=1024,height=768');
  if (!printWindow) {
    return false;
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
  return true;
}
