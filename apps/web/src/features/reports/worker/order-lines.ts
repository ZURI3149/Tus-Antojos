import {
  csvHeader,
  csvRows,
  toOrderLineReportRow,
  type CsvColumn,
  type OrderLineDbRow,
  type OrderLineReportRow,
  type PaymentMethod,
  type ReportRange,
} from '@tus-antojos/shared';
import { formatOrderTime, ORDER_STATUS_LABELS } from '@/features/pos/format';
import { CSV_MIME } from './tasks';

/**
 * Exportación del detalle por línea de pedido (SPEC-reports-worker RW-D5, RW-D7): se lee
 * `report_order_lines` por páginas y el CSV se arma por partes. Corre en el worker, o en el
 * hilo principal como respaldo (RW-D4).
 */

/** El `max_rows` de PostgREST: una página más grande llegaría cortada. */
export const ORDER_LINES_PAGE_SIZE = 1_000;

export type OrderLinesCursor = { orderId: string; lineNo: number };

export interface OrderLinesSource {
  fetchCount(range: ReportRange): Promise<number>;
  fetchPage(
    range: ReportRange,
    after: OrderLinesCursor | null,
    limit: number,
  ): Promise<OrderLineDbRow[]>;
}

export interface ExportOptions {
  /** Líneas listas y total, después de cada página (y 0 al empezar). */
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

const METHOD_LABELS: Record<PaymentMethod, string> = { efectivo: 'Efectivo', qr: 'QR' };

/** Columnas del CSV detallado (Q2 aprobada). Viven en el worker: no viajan en mensajes. */
export const ORDER_LINE_COLUMNS: readonly CsvColumn<OrderLineReportRow>[] = [
  { header: 'Fecha', value: (r) => r.businessDate },
  { header: 'Pedido', value: (r) => r.orderNumber },
  { header: 'Hora', value: (r) => formatOrderTime(r.createdAt) },
  { header: 'Estado', value: (r) => ORDER_STATUS_LABELS[r.status] },
  { header: 'Motivo de anulación', value: (r) => r.cancelReason },
  { header: 'Método de pago', value: (r) => METHOD_LABELS[r.paymentMethod] },
  { header: 'Cajero', value: (r) => r.cashierName },
  { header: 'Venta offline', value: (r) => (r.createdOffline ? 'Sí' : 'No') },
  { header: 'Producto', value: (r) => r.productName },
  { header: 'Cantidad', value: (r) => r.quantity },
  { header: 'Precio unitario (Bs)', value: (r) => r.unitPriceCents, format: 'money' },
  { header: 'Descuento unitario (Bs)', value: (r) => r.unitDiscountCents, format: 'money' },
  { header: 'Promoción', value: (r) => r.promotionName },
  { header: 'Total de la línea (Bs)', value: (r) => r.lineTotalCents, format: 'money' },
  { header: 'Total del pedido (Bs)', value: (r) => r.orderTotalCents, format: 'money' },
];

const formats = ORDER_LINE_COLUMNS.map((c) => c.format);

function toCells(page: readonly OrderLineDbRow[]) {
  return page.map((db) => {
    const row = toOrderLineReportRow(db);
    return ORDER_LINE_COLUMNS.map((c) => c.value(row));
  });
}

export async function exportOrderLines(
  range: ReportRange,
  source: OrderLinesSource,
  { onProgress, signal }: ExportOptions = {},
): Promise<Blob> {
  signal?.throwIfAborted();
  const total = await source.fetchCount(range);
  signal?.throwIfAborted();
  onProgress?.(0, total);

  const parts: string[] = [csvHeader(ORDER_LINE_COLUMNS.map((c) => c.header))];
  let done = 0;
  let after: OrderLinesCursor | null = null;
  for (;;) {
    signal?.throwIfAborted();
    const page = await source.fetchPage(range, after, ORDER_LINES_PAGE_SIZE);
    signal?.throwIfAborted();
    if (page.length > 0) {
      parts.push(csvRows(toCells(page), formats));
      done += page.length;
      onProgress?.(done, Math.max(total, done));
    }
    if (page.length < ORDER_LINES_PAGE_SIZE) break;
    const last = page[page.length - 1]!;
    after = { orderId: last.order_id, lineNo: Number(last.line_no) };
  }
  return new Blob(parts, { type: CSV_MIME });
}
