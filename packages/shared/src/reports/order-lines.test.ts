import { describe, expect, it } from 'vitest';
import { toOrderLineReportRow, type OrderLineDbRow } from './order-lines';

// SPEC-reports-worker RW-D5: una fila de `report_order_lines` → fila del detalle.
const dbRow: OrderLineDbRow = {
  business_date: '2026-12-01',
  order_id: '6f1c2b0e-8a4d-4f5e-9b7a-1c2d3e4f5a6b',
  order_number: 42,
  created_at: '2026-12-01T15:30:00+00:00',
  status: 'anulado',
  cancel_reason: 'Cliente se fue',
  payment_method: 'qr',
  cashier_name: 'Cajero de Prueba',
  created_offline: true,
  line_no: 2,
  product_name: 'Cono simple',
  quantity: 3,
  unit_price_cents: 800,
  unit_discount_cents: 100,
  promotion_name: '2x1 de los martes',
  line_total_cents: 2100,
  order_total_cents: 4500,
};

describe('toOrderLineReportRow', () => {
  it('convierte la fila con anulado, promoción y venta offline', () => {
    expect(toOrderLineReportRow(dbRow)).toEqual({
      businessDate: '2026-12-01',
      orderId: dbRow.order_id,
      orderNumber: 42,
      createdAt: '2026-12-01T15:30:00+00:00',
      status: 'anulado',
      cancelReason: 'Cliente se fue',
      paymentMethod: 'qr',
      cashierName: 'Cajero de Prueba',
      createdOffline: true,
      lineNo: 2,
      productName: 'Cono simple',
      quantity: 3,
      unitPriceCents: 800,
      unitDiscountCents: 100,
      promotionName: '2x1 de los martes',
      lineTotalCents: 2100,
      orderTotalCents: 4500,
    });
  });

  it('sin promoción, sin motivo y sin cajero deja null', () => {
    const row = toOrderLineReportRow({
      ...dbRow,
      status: 'entregado',
      cancel_reason: null,
      promotion_name: null,
      cashier_name: null,
      created_offline: false,
    });
    expect(row).toMatchObject({
      status: 'entregado',
      cancelReason: null,
      promotionName: null,
      cashierName: null,
      createdOffline: false,
    });
  });

  it('convierte a número los bigint que PostgREST manda como texto', () => {
    const row = toOrderLineReportRow({
      ...dbRow,
      line_total_cents: '2100' as unknown as number,
      order_total_cents: '4500' as unknown as number,
    });
    expect(row.lineTotalCents).toBe(2100);
    expect(row.orderTotalCents).toBe(4500);
  });
});
