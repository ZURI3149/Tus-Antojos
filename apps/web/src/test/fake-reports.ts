import type {
  CashSessionReportRow,
  IngredientConsumptionRow,
  InventoryValueRow,
  ReportRange,
  SalesByDayRow,
  SalesByPaymentMethodRow,
  SalesByProductRow,
  UnassignedSalesRow,
} from '@tus-antojos/shared';
import { vi } from 'vitest';
import { toBoliviaDate } from '@/features/pos/format';
import type { DetailExportOptions, ReportsReader } from '@/features/reports/reader';

export interface ReportsData {
  salesByDay: SalesByDayRow[];
  /** Ventas por producto por día, para poder filtrar por rango. */
  salesByProduct: (SalesByProductRow & { day: string })[];
  consumption: IngredientConsumptionRow[];
  inventory: InventoryValueRow[];
  /** Ventas por método de un día (se suman en el rango). */
  byMethod: (SalesByPaymentMethodRow & { day: string })[];
  /** Cierres (se filtran por el día de `closedAt` en Bolivia). */
  cashSessions: CashSessionReportRow[];
  unassigned: UnassignedSalesRow & { day?: string };
}

const inRange = (day: string, r: ReportRange) => day >= r.from && day <= r.to;

export interface DetailExport {
  range: ReportRange;
  signal: AbortSignal | undefined;
  progress(done: number, total: number): void;
  finish(csv?: string): void;
  fail(message?: string): void;
}

/**
 * Lector falso de reportes. Las ventas se filtran por rango; el consumo y el
 * inventario se devuelven tal cual. `fail(método, veces)` hace fallar ese reporte
 * (la app reintenta una vez: con 2 fallas se ve el error).
 */
export function createFakeReports(data: Partial<ReportsData> = {}) {
  const state: ReportsData = {
    salesByDay: data.salesByDay ?? [],
    salesByProduct: data.salesByProduct ?? [],
    consumption: data.consumption ?? [],
    inventory: data.inventory ?? [],
    byMethod: data.byMethod ?? [],
    cashSessions: data.cashSessions ?? [],
    unassigned: data.unassigned ?? { ordersCount: 0, totalCents: 0, cashTotalCents: 0 },
  };
  const failures = new Map<keyof ReportsReader, number>();

  /** Exportaciones del detalle en curso: la prueba decide el avance y cómo terminan. */
  const detailExports: DetailExport[] = [];

  async function read<T>(method: keyof ReportsReader, value: () => T): Promise<T> {
    const pending = failures.get(method) ?? 0;
    if (pending > 0) {
      failures.set(method, pending - 1);
      throw new Error('Falla simulada del reporte');
    }
    return structuredClone(value());
  }

  const reader = {
    salesByDay: vi.fn((range: ReportRange) =>
      read('salesByDay', () => state.salesByDay.filter((r) => inRange(r.day, range))),
    ),
    salesByProduct: vi.fn((range: ReportRange) =>
      read('salesByProduct', () => {
        const byId = new Map<string, SalesByProductRow>();
        for (const { day, ...row } of state.salesByProduct) {
          if (!inRange(day, range)) continue;
          const acc = byId.get(row.productId);
          byId.set(
            row.productId,
            acc
              ? {
                  ...acc,
                  units: acc.units + row.units,
                  subtotalCents: acc.subtotalCents + row.subtotalCents,
                  discountCents: acc.discountCents + row.discountCents,
                  totalCents: acc.totalCents + row.totalCents,
                }
              : row,
          );
        }
        return [...byId.values()].sort((a, b) => b.totalCents - a.totalCents);
      }),
    ),
    ingredientConsumption: vi.fn((_range: ReportRange) =>
      read('ingredientConsumption', () => state.consumption),
    ),
    inventoryValue: vi.fn(() => read('inventoryValue', () => state.inventory)),
    salesByPaymentMethod: vi.fn((range: ReportRange) =>
      read('salesByPaymentMethod', () => {
        const byMethod = new Map<string, SalesByPaymentMethodRow>();
        for (const { day, ...row } of state.byMethod) {
          if (!inRange(day, range)) continue;
          const acc = byMethod.get(row.method);
          byMethod.set(
            row.method,
            acc
              ? {
                  ...acc,
                  ordersCount: acc.ordersCount + row.ordersCount,
                  totalCents: acc.totalCents + row.totalCents,
                  cancelledCount: acc.cancelledCount + row.cancelledCount,
                  cancelledTotalCents: acc.cancelledTotalCents + row.cancelledTotalCents,
                  shortfallCents: acc.shortfallCents + row.shortfallCents,
                }
              : row,
          );
        }
        return [...byMethod.values()];
      }),
    ),
    cashSessions: vi.fn((range: ReportRange) =>
      read('cashSessions', () =>
        state.cashSessions.filter((s) => inRange(toBoliviaDate(s.closedAt), range)),
      ),
    ),
    unassignedSales: vi.fn((range: ReportRange) =>
      read('unassignedSales', () => {
        const { day, ...row } = state.unassigned;
        return day === undefined || inRange(day, range)
          ? row
          : { ordersCount: 0, totalCents: 0, cashTotalCents: 0 };
      }),
    ),
    exportOrderDetail: vi.fn((range: ReportRange, options: DetailExportOptions) => {
      let settle!: { resolve: (blob: Blob) => void; reject: (error: unknown) => void };
      const promise = new Promise<Blob>((resolve, reject) => {
        settle = { resolve, reject };
      });
      const job: DetailExport = {
        range,
        signal: options.signal,
        progress: (done, total) => options.onProgress?.(done, total),
        finish: (csv = 'Fecha;Pedido\r\n') => settle.resolve(new Blob([csv], { type: 'text/csv' })),
        fail: (message = 'No se pudo exportar el detalle. Intenta de nuevo.') =>
          settle.reject(new Error(message)),
      };
      options.signal?.addEventListener('abort', () =>
        settle.reject(new DOMException('Exportación cancelada', 'AbortError')),
      );
      detailExports.push(job);
      return promise;
    }),
  } satisfies ReportsReader;

  return {
    reader,
    data: state,
    detailExports,
    fail(method: keyof ReportsReader, times = 2) {
      failures.set(method, (failures.get(method) ?? 0) + times);
    },
  };
}

export type FakeReports = ReturnType<typeof createFakeReports>;
