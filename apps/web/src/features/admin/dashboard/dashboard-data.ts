import type { Order, SalesByDayRow } from '@tus-antojos/shared';
import { addDays } from '@/features/reports/range';

const EMPTY_DAY: Omit<SalesByDayRow, 'day'> = {
  ordersCount: 0,
  subtotalCents: 0,
  discountCents: 0,
  totalCents: 0,
  avgTicketCents: 0,
  cancelledCount: 0,
  cancelledTotalCents: 0,
};

/**
 * Los `count` días que terminan en `today` (fecha de Bolivia), en orden. `report_sales_by_day`
 * solo devuelve días con ventas: los demás se completan con cero para que el gráfico no salte.
 */
export function lastDays(rows: readonly SalesByDayRow[], today: string, count: number) {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(today, i - (count - 1));
    return byDay.get(day) ?? { day, ...EMPTY_DAY };
  });
}

export type Comparison =
  | { kind: 'up' | 'down'; percent: number }
  | { kind: 'same' }
  /** Ayer fue cero: no hay porcentaje que mostrar. */
  | { kind: 'new' };

/** Variación de hoy frente a ayer, redondeada al entero. */
export function compareWith(today: number, yesterday: number): Comparison {
  if (yesterday === 0) return today === 0 ? { kind: 'same' } : { kind: 'new' };
  const percent = Math.round(((today - yesterday) / yesterday) * 100);
  if (percent === 0) return { kind: 'same' };
  return { kind: percent > 0 ? 'up' : 'down', percent: Math.abs(percent) };
}

export interface KitchenCounts {
  pendiente: number;
  en_preparacion: number;
  listo: number;
}

/** Pedidos del día que siguen en cocina o esperan entrega. */
export function kitchenCounts(orders: readonly Pick<Order, 'status'>[]): KitchenCounts {
  const counts: KitchenCounts = { pendiente: 0, en_preparacion: 0, listo: 0 };
  for (const { status } of orders) {
    if (status === 'pendiente' || status === 'en_preparacion' || status === 'listo') {
      counts[status] += 1;
    }
  }
  return counts;
}
