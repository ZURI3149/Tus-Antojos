import type {
  IngredientConsumptionRow,
  InventoryValueRow,
  ReportRange,
  SalesByDayRow,
  SalesByProductRow,
} from '@tus-antojos/shared';
import { vi } from 'vitest';
import type { ReportsReader } from '@/features/reports/reader';

export interface ReportsData {
  salesByDay: SalesByDayRow[];
  /** Ventas por producto por día, para poder filtrar por rango. */
  salesByProduct: (SalesByProductRow & { day: string })[];
  consumption: IngredientConsumptionRow[];
  inventory: InventoryValueRow[];
}

const inRange = (day: string, r: ReportRange) => day >= r.from && day <= r.to;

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
  };
  const failures = new Map<keyof ReportsReader, number>();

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
  } satisfies ReportsReader;

  return {
    reader,
    data: state,
    fail(method: keyof ReportsReader, times = 2) {
      failures.set(method, (failures.get(method) ?? 0) + times);
    },
  };
}

export type FakeReports = ReturnType<typeof createFakeReports>;
