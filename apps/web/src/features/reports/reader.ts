import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Database,
  IngredientConsumptionRow,
  InventoryValueRow,
  ReportRange,
  SalesByDayRow,
  SalesByProductRow,
} from '@tus-antojos/shared';
import { createContext, useContext } from 'react';

/** Lecturas de `/admin/reportes`: funciones `report_*` de la BD (SPEC-reports RE-D1). */
export interface ReportsReader {
  salesByDay(range: ReportRange): Promise<SalesByDayRow[]>;
  salesByProduct(range: ReportRange): Promise<SalesByProductRow[]>;
  ingredientConsumption(range: ReportRange): Promise<IngredientConsumptionRow[]>;
  inventoryValue(): Promise<InventoryValueRow[]>;
}

function unwrap<T>(result: { data: T | null; error: unknown }, what: string): T {
  if (result.error || result.data === null) {
    throw new Error(`No se pudo cargar ${what}`, { cause: result.error });
  }
  return result.data;
}

const args = (range: ReportRange) => ({ p_from: range.from, p_to: range.to });

export function createSupabaseReportsReader(db: SupabaseClient<Database>): ReportsReader {
  return {
    async salesByDay(range) {
      const rows = unwrap(await db.rpc('report_sales_by_day', args(range)), 'las ventas por día');
      return rows.map((r) => ({
        day: r.day,
        ordersCount: r.orders_count,
        subtotalCents: r.subtotal_cents,
        discountCents: r.discount_cents,
        totalCents: r.total_cents,
        avgTicketCents: r.avg_ticket_cents,
        cancelledCount: r.cancelled_count,
        cancelledTotalCents: r.cancelled_total_cents,
      }));
    },
    async salesByProduct(range) {
      const rows = unwrap(
        await db.rpc('report_sales_by_product', args(range)),
        'las ventas por producto',
      );
      return rows.map((r) => ({
        productId: r.product_id,
        productName: r.product_name,
        units: r.units,
        subtotalCents: r.subtotal_cents,
        discountCents: r.discount_cents,
        totalCents: r.total_cents,
      }));
    },
    async ingredientConsumption(range) {
      const rows = unwrap(
        await db.rpc('report_ingredient_consumption', args(range)),
        'el consumo de insumos',
      );
      return rows.map((r) => ({
        ingredientId: r.ingredient_id,
        name: r.name,
        unit: r.unit,
        consumedQuantity: r.consumed_quantity,
        consumedCostCents: r.consumed_cost_cents,
        wasteQuantity: r.waste_quantity,
        wasteCostCents: r.waste_cost_cents,
      }));
    },
    async inventoryValue() {
      const rows = unwrap(await db.rpc('report_inventory_value'), 'el valor del inventario');
      return rows.map((r) => ({
        ingredientId: r.ingredient_id,
        name: r.name,
        unit: r.unit,
        stock: r.stock,
        avgUnitCost: r.avg_unit_cost,
        valueCents: r.value_cents,
        minQuantity: r.min_quantity,
        belowMin: r.below_min,
      }));
    },
  };
}

export const ReportsReaderContext = createContext<ReportsReader | null>(null);

export function useReportsReader(): ReportsReader {
  const reader = useContext(ReportsReaderContext);
  if (!reader) throw new Error('useReportsReader() debe usarse dentro de <AppProviders>');
  return reader;
}
