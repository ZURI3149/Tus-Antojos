import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CashSessionReportRow,
  Database,
  IngredientConsumptionRow,
  InventoryValueRow,
  ReportRange,
  SalesByDayRow,
  SalesByPaymentMethodRow,
  SalesByProductRow,
  UnassignedSalesRow,
} from '@tus-antojos/shared';
import { createContext, useContext } from 'react';
import { exportOrderDetail } from './worker/client';
import type { PostgrestConfig } from './worker/postgrest';

/** Lecturas de `/admin/reportes`: funciones `report_*` de la BD (SPEC-reports RE-D1). */
export interface ReportsReader {
  salesByDay(range: ReportRange): Promise<SalesByDayRow[]>;
  salesByProduct(range: ReportRange): Promise<SalesByProductRow[]>;
  ingredientConsumption(range: ReportRange): Promise<IngredientConsumptionRow[]>;
  inventoryValue(): Promise<InventoryValueRow[]>;
  salesByPaymentMethod(range: ReportRange): Promise<SalesByPaymentMethodRow[]>;
  cashSessions(range: ReportRange): Promise<CashSessionReportRow[]>;
  unassignedSales(range: ReportRange): Promise<UnassignedSalesRow>;
  /** CSV del detalle por línea de pedido, armado en el worker (SPEC-reports-worker RW-D3). */
  exportOrderDetail(range: ReportRange, options: DetailExportOptions): Promise<Blob>;
}

export interface DetailExportOptions {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

function unwrap<T>(result: { data: T | null; error: unknown }, what: string): T {
  if (result.error || result.data === null) {
    throw new Error(`No se pudo cargar ${what}`, { cause: result.error });
  }
  return result.data;
}

const args = (range: ReportRange) => ({ p_from: range.from, p_to: range.to });

export function createSupabaseReportsReader(
  db: SupabaseClient<Database>,
  config: PostgrestConfig,
): ReportsReader {
  async function getAccessToken(refresh: boolean): Promise<string | null> {
    const { data } = refresh ? await db.auth.refreshSession() : await db.auth.getSession();
    return data.session?.access_token ?? null;
  }

  return {
    exportOrderDetail(range, options) {
      return exportOrderDetail(range, { ...options, config, getAccessToken });
    },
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
    async salesByPaymentMethod(range) {
      const rows = unwrap(
        await db.rpc('report_sales_by_payment_method', args(range)),
        'las ventas por método de pago',
      );
      return rows.map((r) => ({
        method: r.method,
        ordersCount: r.orders_count,
        totalCents: r.total_cents,
        cancelledCount: r.cancelled_count,
        cancelledTotalCents: r.cancelled_total_cents,
        shortfallCents: r.shortfall_cents,
      }));
    },
    async cashSessions(range) {
      const rows = unwrap(await db.rpc('report_cash_sessions', args(range)), 'los cierres de caja');
      return rows.map((r) => ({
        cashSessionId: r.cash_session_id,
        cashierName: r.cashier_name,
        closedByName: r.closed_by_name,
        openedAt: r.opened_at,
        closedAt: r.closed_at,
        openingCashCents: r.opening_cash_cents,
        expectedCashCents: r.expected_cash_cents,
        countedCashCents: r.counted_cash_cents,
        differenceCents: r.difference_cents,
        shortfallCents: r.shortfall_cents,
        postCloseCount: r.post_close_count,
        postCloseTotalCents: r.post_close_total_cents,
      }));
    },
    async unassignedSales(range) {
      const [row] = unwrap(
        await db.rpc('report_unassigned_sales', args(range)),
        'las ventas sin turno',
      );
      return {
        ordersCount: row?.orders_count ?? 0,
        totalCents: row?.total_cents ?? 0,
        cashTotalCents: row?.cash_total_cents ?? 0,
      };
    },
  };
}

export const ReportsReaderContext = createContext<ReportsReader | null>(null);

export function useReportsReader(): ReportsReader {
  const reader = useContext(ReportsReaderContext);
  if (!reader) throw new Error('useReportsReader() debe usarse dentro de <AppProviders>');
  return reader;
}
