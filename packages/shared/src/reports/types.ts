import type { IngredientUnit } from '../catalog';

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
