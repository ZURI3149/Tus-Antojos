import type { OrderLineDbRow } from '@tus-antojos/shared';

/** Filas falsas de `report_order_lines`, ordenadas por (pedido, línea) como las da la BD. */
export function fakeOrderLines(count: number): OrderLineDbRow[] {
  return Array.from({ length: count }, (_, i) => {
    const order = Math.floor(i / 3);
    return {
      business_date: '2026-12-01',
      order_id: `00000000-0000-4000-8000-${String(order).padStart(12, '0')}`,
      order_number: order + 1,
      created_at: '2026-12-01T14:05:00+00:00',
      status: order % 10 === 9 ? 'anulado' : 'entregado',
      cancel_reason: order % 10 === 9 ? 'Cliente se fue' : null,
      payment_method: order % 2 === 0 ? 'efectivo' : 'qr',
      cashier_name: 'Cajero; de "prueba"',
      created_offline: order % 4 === 0,
      line_no: (i % 3) + 1,
      product_name: `Salteña ${i}`,
      quantity: 2,
      unit_price_cents: 1250,
      unit_discount_cents: 0,
      promotion_name: null,
      line_total_cents: 2500,
      order_total_cents: 7500,
    };
  });
}

/** Simula `report_order_lines` sobre `rows` con paginación por clave. */
export function pageOf(
  rows: OrderLineDbRow[],
  after: { orderId: string; lineNo: number } | null,
  limit: number,
): OrderLineDbRow[] {
  const start = after
    ? rows.findIndex((r) => r.order_id === after.orderId && r.line_no === after.lineNo) + 1
    : 0;
  return rows.slice(start, start + limit);
}
