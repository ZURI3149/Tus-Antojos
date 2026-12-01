import type { IngredientUnit } from '../catalog';
import type { PaymentMethod } from '../orders/orders.schema';

/**
 * Filas de los reportes (SPEC-reports §3.1). Montos en centavos y cantidades en la
 * unidad base del insumo (S2, S3); la web los formatea.
 */

export type SalesByDayRow = {
  day: string;
  ordersCount: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  avgTicketCents: number;
  cancelledCount: number;
  cancelledTotalCents: number;
};

export type SalesByProductRow = {
  productId: string;
  productName: string;
  units: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
};

export type IngredientConsumptionRow = {
  ingredientId: string;
  name: string;
  unit: IngredientUnit;
  consumedQuantity: number;
  consumedCostCents: number;
  wasteQuantity: number;
  wasteCostCents: number;
};

export type InventoryValueRow = {
  ingredientId: string;
  name: string;
  unit: IngredientUnit;
  stock: number;
  /** Costo promedio por unidad base, decimal en texto ("0.800000"), como en inventario. */
  avgUnitCost: string;
  valueCents: number;
  minQuantity: number;
  belowMin: boolean;
};

export type SalesByPaymentMethodRow = {
  method: PaymentMethod;
  ordersCount: number;
  totalCents: number;
  cancelledCount: number;
  cancelledTotalCents: number;
  /** Faltantes de ventas offline en efectivo (SPEC-payments PA-D7). */
  shortfallCents: number;
};

/** Un turno cerrado en el rango, con la foto de su cierre (RE-D6). */
export type CashSessionReportRow = {
  cashSessionId: string;
  cashierName: string | null;
  /** Solo si lo cerró otro usuario (p. ej. el admin). */
  closedByName: string | null;
  openedAt: string;
  closedAt: string;
  openingCashCents: number;
  expectedCashCents: number;
  countedCashCents: number;
  differenceCents: number;
  shortfallCents: number;
  postCloseCount: number;
  postCloseTotalCents: number;
};

/** Ventas sin turno del rango: la fila aparte del reporte de cierres. */
export type UnassignedSalesRow = {
  ordersCount: number;
  totalCents: number;
  cashTotalCents: number;
};
