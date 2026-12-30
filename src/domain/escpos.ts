import type { Comanda, Order, OrderItem, PaymentMethod, Shift } from '../types/pos';
import {
  calculateOrderBreakdown,
  formatAmountVE,
  formatIvaPercent,
  resolveIvaRate,
} from './currency';

export type TicketPayload =
  | { type: 'comanda'; restaurantName: string; comanda: Comanda }
  | {
      type: 'anulacion';
      restaurantName: string;
      locationLabel: string;
      waiterName: string;
      item: OrderItem;
      reason: string;
      timestampIso: string;
    }
  | {
      type: 'precuenta';
      restaurantName: string;
      restaurantRif?: string;
      restaurantAddress?: string;
      restaurantPhone?: string;
      order: Order;
      exchangeRate: number;
      timestampIso: string;
    }
  | {
      type: 'cierre';
      restaurantName: string;
      shift: Shift;
      closedByName: string;
      timestampIso: string;
    }
  | {
      type: 'prueba';
      restaurantName: string;
      ip: string;
      port: number;
      timestampIso: string;
    };

const TICKET_WIDTH = 48;
const DIVIDER_LINE = '-'.repeat(TICKET_WIDTH);
const DOUBLE_DIVIDER_LINE = '='.repeat(TICKET_WIDTH);

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  zelle: 'Zelle',
  efectivo_usd: 'Efectivo USD',
  pago_movil: 'Pago Movil',
  debito_punto: 'Debito / Punto',
  efectivo_bs: 'Efectivo Bs',
};

const LATIN_TRANSLITERATIONS: Record<string, string> = {
  á: 'a',
  à: 'a',
  ä: 'a',
  â: 'a',
  ã: 'a',
  é: 'e',
  è: 'e',
  ë: 'e',
  ê: 'e',
  í: 'i',
  ì: 'i',
  ï: 'i',
  î: 'i',
  ó: 'o',
  ò: 'o',
  ö: 'o',
  ô: 'o',
  õ: 'o',
  ú: 'u',
  ù: 'u',
  ü: 'u',
  û: 'u',
  ñ: 'n',
  ç: 'c',
  Á: 'A',
  À: 'A',
  Ä: 'A',
  Â: 'A',
  Ã: 'A',
  É: 'E',
  È: 'E',
  Ë: 'E',
  Ê: 'E',
  Í: 'I',
  Ì: 'I',
  Ï: 'I',
  Î: 'I',
  Ó: 'O',
  Ò: 'O',
  Ö: 'O',
  Ô: 'O',
  Õ: 'O',
  Ú: 'U',
  Ù: 'U',
  Ü: 'U',
  Û: 'U',
  Ñ: 'N',
  Ç: 'C',
  '¡': '!',
  '¿': '?',
};

function wrapLine(text: string, width = TICKET_WIDTH): string[] {
  const normalized = text.replace(/\r?\n/g, ' ').trim();
  if (normalized.length === 0) {
    return [''];
  }
  if (normalized.length <= width) {
    return [normalized];
  }

  const words = normalized.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > width) {
      if (current.length > 0) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += width) {
        lines.push(word.slice(i, i + width));
      }
      continue;
    }

    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (candidate.length <= width) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }

  return lines;
}

function centerText(text: string, width = TICKET_WIDTH): string[] {
  return wrapLine(text, width).map((line) => {
    const padLeft = Math.floor((width - line.length) / 2);
    return `${' '.repeat(Math.max(0, padLeft))}${line}`;
  });
}

function formatColumns(left: string, right: string, width = TICKET_WIDTH): string {
  const rightTrimmed = right.slice(0, width);
  const maxLeft = Math.max(0, width - rightTrimmed.length - 1);
  const leftTrimmed = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - leftTrimmed.length - rightTrimmed.length);
  return `${leftTrimmed}${' '.repeat(spaces)}${rightTrimmed}`;
}

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso.replace('T', ' ').slice(0, 19);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(parsed.getDate());
  const month = pad(parsed.getMonth() + 1);
  const year = parsed.getFullYear();
  const hours = pad(parsed.getHours());
  const minutes = pad(parsed.getMinutes());
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

interface TicketSections {
  headerLines: string[];
  bodyLines: string[];
}

function buildTicketSections(payload: TicketPayload): TicketSections {
  switch (payload.type) {
    case 'comanda': {
      const { comanda, restaurantName } = payload;
      const headerLines = [
        ...centerText(restaurantName.toUpperCase()),
        ...centerText(comanda.locationLabel.toUpperCase()),
      ];

      const bodyLines: string[] = [
        DOUBLE_DIVIDER_LINE,
        formatColumns(`Comanda #${comanda.sequenceNumber}`, `Ronda ${comanda.roundNumber}`),
        ...wrapLine(`Mesonero: ${comanda.waiterName}`),
        ...wrapLine(`Fecha: ${formatTimestamp(comanda.createdAt)}`),
        DIVIDER_LINE,
      ];

      const activeItems = comanda.items.filter((item) => item.voided !== true);
      for (const item of activeItems) {
        bodyLines.push(...wrapLine(`${item.quantity}x ${item.name}`));
        if (item.notes.trim().length > 0) {
          bodyLines.push(...wrapLine(`  >> ${item.notes.trim()}`));
        }
      }

      bodyLines.push(DOUBLE_DIVIDER_LINE);
      return { headerLines, bodyLines };
    }

    case 'anulacion': {
      const headerLines = [
        ...centerText(payload.restaurantName.toUpperCase()),
        ...centerText('*** ANULACION ***'),
      ];

      const bodyLines: string[] = [
        DOUBLE_DIVIDER_LINE,
        ...wrapLine(`Ubicacion: ${payload.locationLabel.toUpperCase()}`),
        ...wrapLine(`Mesonero: ${payload.waiterName}`),
        ...wrapLine(`Fecha: ${formatTimestamp(payload.timestampIso)}`),
        DIVIDER_LINE,
        ...wrapLine(`ITEM: ${payload.item.quantity}x ${payload.item.name}`),
        ...wrapLine(`Motivo: ${payload.reason}`),
        DOUBLE_DIVIDER_LINE,
      ];

      return { headerLines, bodyLines };
    }

    case 'precuenta': {
      const {
        order,
        exchangeRate,
        restaurantName,
        restaurantRif,
        restaurantAddress,
        restaurantPhone,
        timestampIso,
      } = payload;
      const activeItems = order.items.filter((item) => item.voided !== true);
      const ivaRate = resolveIvaRate(order.ivaRate);
      const breakdown = calculateOrderBreakdown(activeItems, exchangeRate, ivaRate, {
        discountUsd: order.discountUsd,
        tipUsd: order.tipUsd,
      });
      const ivaPctLabel = formatIvaPercent(breakdown.ivaRate);

      const isClosed = order.status === 'cerrada';
      const headerLines = [
        ...centerText(restaurantName.toUpperCase()),
        ...centerText(isClosed ? 'COMPROBANTE DE PAGO' : 'PRECUENTA'),
      ];

      const bodyLines: string[] = [];
      if (restaurantRif?.trim()) {
        bodyLines.push(...centerText(`RIF: ${restaurantRif.trim()}`));
      }
      if (restaurantPhone?.trim()) {
        bodyLines.push(...centerText(`Tel: ${restaurantPhone.trim()}`));
      }
      if (restaurantAddress?.trim()) {
        bodyLines.push(...centerText(restaurantAddress.trim()));
      }

      bodyLines.push(
        DOUBLE_DIVIDER_LINE,
        formatColumns(order.locationLabel.toUpperCase(), formatTimestamp(timestampIso)),
        ...wrapLine(`Mesonero: ${order.waiterName}`),
      );

      const cf = order.customerFiscal;
      if (cf && (cf.name?.trim() || cf.docId?.trim() || cf.phone?.trim() || cf.address?.trim())) {
        bodyLines.push(DIVIDER_LINE);
        if (cf.name?.trim()) {
          bodyLines.push(...wrapLine(`Cliente: ${cf.name.trim()}`));
        }
        if (cf.docId?.trim()) {
          bodyLines.push(...wrapLine(`CI/RIF: ${cf.docId.trim()}`));
        }
        if (cf.phone?.trim()) {
          bodyLines.push(...wrapLine(`Tel: ${cf.phone.trim()}`));
        }
        if (cf.address?.trim()) {
          bodyLines.push(...wrapLine(`Dir: ${cf.address.trim()}`));
        }
      }

      bodyLines.push(DIVIDER_LINE);

      for (const item of activeItems) {
        const lineTotalUsd = formatAmountVE(item.quantity * item.unitPriceUsd);
        bodyLines.push(formatColumns(`${item.quantity}x ${item.name}`, `$${lineTotalUsd}`));
      }

      bodyLines.push(
        DIVIDER_LINE,
        formatColumns('Subtotal Productos:', `$${formatAmountVE(breakdown.subtotalUsd)}`),
        ...(breakdown.discountUsd > 0
          ? [
              formatColumns(
                order.discountReason?.trim()
                  ? `Descuento (${order.discountReason.trim().slice(0, 14)}):`
                  : 'Descuento:',
                `-$${formatAmountVE(breakdown.discountUsd)}`,
              ),
            ]
          : []),
        formatColumns(`IVA (${ivaPctLabel}):`, `$${formatAmountVE(breakdown.ivaUsd)}`),
        ...(breakdown.tipUsd > 0
          ? [formatColumns('Servicio / Propina:', `$${formatAmountVE(breakdown.tipUsd)}`)]
          : []),
        DIVIDER_LINE,
        formatColumns('TOTAL A COBRAR USD:', `$${formatAmountVE(breakdown.totalUsd)}`),
        formatColumns('TOTAL A COBRAR Bs:', `Bs ${formatAmountVE(breakdown.totalBs)}`),
        formatColumns('Tasa BCV:', `${formatAmountVE(exchangeRate)} Bs/$`),
      );

      if (isClosed && order.payments.length > 0) {
        bodyLines.push(DIVIDER_LINE, 'PAGOS REGISTRADOS:');
        for (const payment of order.payments) {
          const methodLabel = PAYMENT_METHOD_LABELS[payment.method];
          const amountLabel =
            payment.currency === 'USD'
              ? `$${formatAmountVE(payment.amountNative)}`
              : `Bs ${formatAmountVE(payment.amountNative)}`;
          bodyLines.push(formatColumns(methodLabel, amountLabel));
        }
      }

      bodyLines.push(
        DOUBLE_DIVIDER_LINE,
        ...centerText('DOCUMENTO NO FISCAL'),
      );

      return { headerLines, bodyLines };
    }

    case 'cierre': {
      const { shift, closedByName, restaurantName, timestampIso } = payload;
      const headerLines = [
        ...centerText(restaurantName.toUpperCase()),
        ...centerText('CIERRE DE TURNO'),
      ];

      const effectiveRate =
        shift.exchangeRateAtClose ??
        (shift.totalSalesUsd > 0 ? shift.totalSalesBs / shift.totalSalesUsd : undefined);

      const bodyLines: string[] = [
        DOUBLE_DIVIDER_LINE,
        ...wrapLine(`Turno: ${shift.id}`),
        ...wrapLine(`Cerrado por: ${closedByName}`),
        ...wrapLine(`Fecha: ${formatTimestamp(timestampIso)}`),
        DIVIDER_LINE,
        formatColumns('Ordenes cerradas:', String(shift.ordersCount)),
        formatColumns('Total USD:', `$${formatAmountVE(shift.totalSalesUsd)}`),
        formatColumns('Total Bs:', `Bs ${formatAmountVE(shift.totalSalesBs)}`),
        ...(effectiveRate && Number.isFinite(effectiveRate) && effectiveRate > 0
          ? [formatColumns('Tasa BCV:', `${formatAmountVE(effectiveRate)} Bs/$`)]
          : []),
        DIVIDER_LINE,
        ...wrapLine('DESGLOSE POR METODO DE PAGO:'),
      ];

      const methods: PaymentMethod[] = [
        'zelle',
        'efectivo_usd',
        'pago_movil',
        'debito_punto',
        'efectivo_bs',
      ];
      for (const method of methods) {
        const bucket = shift.totalsByMethod[method] ?? { count: 0, totalUsd: 0, totalBs: 0 };
        const label = `${PAYMENT_METHOD_LABELS[method]} (${bucket.count})`;
        const amounts = `$${formatAmountVE(bucket.totalUsd)} / Bs ${formatAmountVE(bucket.totalBs)}`;
        bodyLines.push(formatColumns(label, amounts));
      }

      const expenses = shift.expenses ?? [];
      const expensesUsd = expenses
        .filter((e) => e.currency === 'USD')
        .reduce((sum, e) => sum + e.amountNative, 0);
      const expensesBs = expenses
        .filter((e) => e.currency === 'VES')
        .reduce((sum, e) => sum + e.amountNative, 0);

      if (
        (shift.openingCashUsd ?? 0) > 0 ||
        (shift.openingCashBs ?? 0) > 0 ||
        expenses.length > 0 ||
        shift.countedCashUsd !== undefined ||
        shift.countedCashBs !== undefined
      ) {
        const expectedUsd =
          (shift.openingCashUsd ?? 0) +
          (shift.totalsByMethod.efectivo_usd?.totalUsd ?? 0) -
          expensesUsd;
        const expectedBs =
          (shift.openingCashBs ?? 0) +
          (shift.totalsByMethod.efectivo_bs?.totalBs ?? 0) -
          expensesBs;
        bodyLines.push(DIVIDER_LINE, ...wrapLine('ARQUEO DE EFECTIVO:'));
        if ((shift.openingCashUsd ?? 0) > 0 || (shift.openingCashBs ?? 0) > 0) {
          bodyLines.push(
            formatColumns(
              'Fondo inicial:',
              `$${formatAmountVE(shift.openingCashUsd ?? 0)} / Bs ${formatAmountVE(shift.openingCashBs ?? 0)}`,
            ),
          );
        }
        if (expenses.length > 0) {
          bodyLines.push(
            formatColumns(
              `Gastos (${expenses.length}):`,
              `-$${formatAmountVE(expensesUsd)} / -Bs ${formatAmountVE(expensesBs)}`,
            ),
          );
        }
        bodyLines.push(
          formatColumns(
            'Esperado:',
            `$${formatAmountVE(expectedUsd)} / Bs ${formatAmountVE(expectedBs)}`,
          ),
        );
        if (shift.countedCashUsd !== undefined || shift.countedCashBs !== undefined) {
          const countedUsd = shift.countedCashUsd ?? 0;
          const countedBs = shift.countedCashBs ?? 0;
          const diffUsd = countedUsd - expectedUsd;
          const diffBs = countedBs - expectedBs;
          bodyLines.push(
            formatColumns(
              'Contado:',
              `$${formatAmountVE(countedUsd)} / Bs ${formatAmountVE(countedBs)}`,
            ),
            formatColumns(
              'Diferencia:',
              `${diffUsd >= 0 ? '+' : ''}$${formatAmountVE(diffUsd)} / ${diffBs >= 0 ? '+' : ''}Bs ${formatAmountVE(diffBs)}`,
            ),
          );
        }
      }

      bodyLines.push(DOUBLE_DIVIDER_LINE);
      return { headerLines, bodyLines };
    }

    case 'prueba': {
      const headerLines = [
        ...centerText(payload.restaurantName.toUpperCase()),
        ...centerText('PRUEBA DE IMPRESORA 80MM'),
      ];

      const bodyLines: string[] = [
        DOUBLE_DIVIDER_LINE,
        ...wrapLine(`Destino: ${payload.ip}:${payload.port}`),
        ...wrapLine(`Fecha: ${formatTimestamp(payload.timestampIso)}`),
        DIVIDER_LINE,
        ...centerText('48 COLUMNAS - CONEXION OK'),
        DOUBLE_DIVIDER_LINE,
      ];

      return { headerLines, bodyLines };
    }
  }
}

export function toAsciiSafe(text: string): string {
  const normalized = text.normalize('NFC');
  let out = '';
  for (const ch of normalized) {
    if (ch in LATIN_TRANSLITERATIONS) {
      out += LATIN_TRANSLITERATIONS[ch];
    } else {
      const code = ch.charCodeAt(0);
      if (code === 0x0a || (code >= 0x20 && code <= 0x7e)) {
        out += ch;
      } else {
        out += '?';
      }
    }
  }
  return out;
}

function encodeAsciiBytes(text: string): number[] {
  const safe = toAsciiSafe(text);
  const bytes: number[] = [];
  for (let i = 0; i < safe.length; i += 1) {
    bytes.push(safe.charCodeAt(i));
  }
  return bytes;
}

/**
 * Formats any supported POS ticket into a 48-column plain-text preview.
 */
export function formatTicketText(payload: TicketPayload): string {
  const { headerLines, bodyLines } = buildTicketSections(payload);
  return [...headerLines, ...bodyLines].join('\n');
}

/**
 * Builds an 80mm ESC/POS binary command buffer with ASCII-safe transliteration and partial cut.
 */
export function buildEscPosBytes(payload: TicketPayload): Uint8Array {
  const { headerLines, bodyLines } = buildTicketSections(payload);

  const bytes: number[] = [
    0x1b, 0x40, // ESC @ — Initialize printer
    0x1b, 0x21, 0x30, // ESC ! 0x30 — Double-height & bold/double-width header
    ...encodeAsciiBytes(`${headerLines.join('\n')}\n`),
    0x1b, 0x21, 0x00, // ESC ! 0x00 — Reset text style for body
    ...encodeAsciiBytes(`${bodyLines.join('\n')}\n`),
    0x0a, 0x0a, 0x0a, 0x0a, // Feed 4 lines before cut
    0x1d, 0x56, 0x42, 0x00, // GS V 66 0 — Partial paper cut
  ];

  return new Uint8Array(bytes);
}
