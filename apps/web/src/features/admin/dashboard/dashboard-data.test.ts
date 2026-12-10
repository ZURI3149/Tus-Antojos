import type { Order, SalesByDayRow } from '@tus-antojos/shared';
import { describe, expect, it } from 'vitest';
import { compareWith, kitchenCounts, lastDays } from './dashboard-data';

const row = (day: string, totalCents: number, ordersCount = 1): SalesByDayRow => ({
  day,
  ordersCount,
  subtotalCents: totalCents,
  discountCents: 0,
  totalCents,
  avgTicketCents: ordersCount ? Math.round(totalCents / ordersCount) : 0,
  cancelledCount: 0,
  cancelledTotalCents: 0,
});

describe('lastDays', () => {
  it('devuelve los 7 días hasta hoy y completa con cero los días sin ventas', () => {
    const days = lastDays([row('2026-12-08', 5_000), row('2026-12-10', 1_200)], '2026-12-10', 7);
    expect(days.map((d) => d.day)).toEqual([
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ]);
    expect(days.map((d) => d.totalCents)).toEqual([0, 0, 0, 0, 5_000, 0, 1_200]);
    expect(days[5]!.ordersCount).toBe(0);
  });

  it('cruza el cambio de mes', () => {
    expect(lastDays([], '2026-12-02', 3).map((d) => d.day)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });
});

describe('compareWith', () => {
  it('da la variación en porcentaje redondeada', () => {
    expect(compareWith(15_000, 10_000)).toEqual({ kind: 'up', percent: 50 });
    expect(compareWith(7_500, 10_000)).toEqual({ kind: 'down', percent: 25 });
    expect(compareWith(10_000, 10_000)).toEqual({ kind: 'same' });
  });

  it('sin base de ayer no inventa un porcentaje', () => {
    expect(compareWith(5_000, 0)).toEqual({ kind: 'new' });
    expect(compareWith(0, 0)).toEqual({ kind: 'same' });
  });
});

describe('kitchenCounts', () => {
  it('cuenta los pedidos por estado de cocina, sin entregados ni anulados', () => {
    const order = (status: Order['status']) => ({ status }) as Order;
    expect(
      kitchenCounts([
        order('pendiente'),
        order('pendiente'),
        order('en_preparacion'),
        order('listo'),
        order('entregado'),
        order('anulado'),
      ]),
    ).toEqual({ pendiente: 2, en_preparacion: 1, listo: 1 });
  });
});
