import type { OrderStatus, PaymentMethod } from '../orders/orders.schema';

/**
 * Fila de `report_order_lines` (SPEC-reports-worker RW-D5): una por línea de pedido del rango,
 * con los anulados. PostgREST puede mandar los `bigint` como texto: el mapper los convierte.
 */
export type OrderLineDbRow = {
  business_date: string;
  order_id: string;
  order_number: number;
  created_at: string;
  status: OrderStatus;
  cancel_reason: string | null;
  payment_method: PaymentMethod;
  cashier_name: string | null;
  created_offline: boolean;
  line_no: number;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  unit_discount_cents: number;
  promotion_name: string | null;
  line_total_cents: number;
  order_total_cents: number;
};

export type OrderLineReportRow = {
  businessDate: string;
  orderId: string;
  orderNumber: number;
  createdAt: string;
  status: OrderStatus;
  cancelReason: string | null;
  paymentMethod: PaymentMethod;
  cashierName: string | null;
  createdOffline: boolean;
  lineNo: number;
  productName: string;
  quantity: number;
  unitPriceCents: number;
  unitDiscountCents: number;
  promotionName: string | null;
  lineTotalCents: number;
  orderTotalCents: number;
};

export function toOrderLineReportRow(r: OrderLineDbRow): OrderLineReportRow {
  return {
    businessDate: r.business_date,
    orderId: r.order_id,
    orderNumber: Number(r.order_number),
    createdAt: r.created_at,
    status: r.status,
    cancelReason: r.cancel_reason,
    paymentMethod: r.payment_method,
    cashierName: r.cashier_name,
    createdOffline: r.created_offline,
    lineNo: Number(r.line_no),
    productName: r.product_name,
    quantity: Number(r.quantity),
    unitPriceCents: Number(r.unit_price_cents),
    unitDiscountCents: Number(r.unit_discount_cents),
    promotionName: r.promotion_name,
    lineTotalCents: Number(r.line_total_cents),
    orderTotalCents: Number(r.order_total_cents),
  };
}
