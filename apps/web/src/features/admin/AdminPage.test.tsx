import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SalesByDayRow } from '@tus-antojos/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toBoliviaDate } from '@/features/pos/format';
import { addDays } from '@/features/reports/range';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { createFakeReports, type FakeReports, type ReportsData } from '@/test/fake-reports';
import { renderApp } from '@/test/render-app';

// Mediodía en Bolivia: "hoy" y "ayer" no dependen de la hora a la que corra la prueba.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T16:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const day = (offset: number) => addDays(toBoliviaDate(), offset);

function sales(offset: number, totalCents: number, ordersCount: number): SalesByDayRow {
  return {
    day: day(offset),
    ordersCount,
    subtotalCents: totalCents,
    discountCents: 0,
    totalCents,
    avgTicketCents: Math.round(totalCents / ordersCount),
    cancelledCount: 0,
    cancelledTotalCents: 0,
  };
}

function open(data: Partial<ReportsData> = {}, setup?: (reports: FakeReports) => void) {
  const reports = createFakeReports(data);
  setup?.(reports);
  const api = createFakeApi(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    reports,
  );
  renderApp('/admin', createFakeAuth({ session: 'admin' }), api);
  return { api, reports };
}

const region = (name: string) => screen.findByRole('region', { name });

describe('panel de administración', () => {
  it('muestra los indicadores de hoy comparados con ayer', async () => {
    open({ salesByDay: [sales(-1, 10_000, 2), sales(0, 15_000, 3)] });
    const kpis = await screen.findByRole('list', { name: 'Indicadores de hoy' });
    const ventas = within(kpis).getByText('Ventas de hoy').closest('li')!;
    expect(ventas).toHaveTextContent('Bs 150,00');
    expect(ventas).toHaveTextContent('Sube 50 % frente a ayer');
    const pedidos = within(kpis).getByText('Pedidos').closest('li')!;
    expect(pedidos).toHaveTextContent('3');
    expect(within(kpis).getByText('Ticket promedio').closest('li')).toHaveTextContent(
      'Igual que ayer',
    );
  });

  it('grafica los últimos 7 días, con hoy al final y los días sin ventas en cero', async () => {
    open({ salesByDay: [sales(-3, 8_000, 1), sales(0, 15_000, 3)] });
    const chart = await region('Ventas de los últimos 7 días');
    const bars = await within(chart).findAllByRole('listitem');
    expect(bars).toHaveLength(7);
    expect(bars[6]).toHaveTextContent('(hoy): Bs 150,00, 3 pedidos');
    expect(bars[5]).toHaveTextContent('Bs 0,00, 0 pedidos');
    expect(chart).toHaveTextContent('Total de la semana: Bs 230,00');
  });

  it('sin ventas no inventa porcentajes y lo dice', async () => {
    open();
    const kpis = await screen.findByRole('list', { name: 'Indicadores de hoy' });
    expect(within(kpis).getByText('Ventas de hoy').closest('li')).toHaveTextContent(
      'Igual que ayer',
    );
    expect(
      await within(await region('Lo más vendido hoy')).findByText('Todavía no hay ventas hoy.'),
    ).toBeVisible();
  });

  it('cuenta los pedidos de cocina y lista los turnos abiertos', async () => {
    open();
    const kitchen = await region('Cocina ahora');
    await waitFor(() =>
      expect(within(kitchen).getByText('Pendientes').closest('li')).toHaveTextContent('1'),
    );
    expect(within(kitchen).getByText('Listos sin entregar').closest('li')).toHaveTextContent('1');
    expect(within(kitchen).getByText('En preparación').closest('li')).toHaveTextContent('0');

    const sessions = await region('Turnos abiertos');
    const cajero = await within(sessions).findByRole('link', { name: /Cajero de Prueba/ });
    expect(cajero).toHaveTextContent('Bs 100,00');
  });

  it('lo más vendido y los cobros salen de los reportes de hoy', async () => {
    open({
      salesByProduct: [
        {
          day: day(0),
          productId: 'a',
          productName: 'Cono simple',
          units: 4,
          subtotalCents: 3_200,
          discountCents: 0,
          totalCents: 3_200,
        },
        {
          day: day(0),
          productId: 'b',
          productName: 'Torta artesanal',
          units: 1,
          subtotalCents: 2_500,
          discountCents: 0,
          totalCents: 2_500,
        },
        {
          day: day(-1),
          productId: 'c',
          productName: 'Gaseosa',
          units: 9,
          subtotalCents: 6_300,
          discountCents: 0,
          totalCents: 6_300,
        },
      ],
      byMethod: [
        {
          day: day(0),
          method: 'efectivo',
          ordersCount: 2,
          totalCents: 3_200,
          cancelledCount: 1,
          cancelledTotalCents: 700,
          shortfallCents: 0,
        },
        {
          day: day(0),
          method: 'qr',
          ordersCount: 1,
          totalCents: 2_500,
          cancelledCount: 0,
          cancelledTotalCents: 0,
          shortfallCents: 0,
        },
      ],
    });
    const top = await region('Lo más vendido hoy');
    const items = await within(top).findAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining('Cono simple'),
      expect.stringContaining('Torta artesanal'),
    ]);

    const cobros = await region('Cobros de hoy');
    expect(await within(cobros).findByText('Efectivo')).toBeVisible();
    expect(cobros).toHaveTextContent('Bs 32,00');
    expect(cobros).toHaveTextContent('1 anulado por Bs 7,00');
  });

  it('se actualiza solo cuando cambia un pedido', async () => {
    const { api, reports } = open({ salesByDay: [sales(0, 5_000, 1)] });
    const kpis = await screen.findByRole('list', { name: 'Indicadores de hoy' });
    expect(within(kpis).getByText('Ventas de hoy').closest('li')).toHaveTextContent('Bs 50,00');

    reports.data.salesByDay = [sales(0, 12_000, 2)];
    act(() =>
      api.realtime.orderChange({
        id: '6f1c2b0e-8a4d-4f5e-9b7a-1c2d3e4f5a6b',
        orderNumber: 3,
        businessDate: day(0),
        status: 'entregado',
        previousStatus: 'listo',
      }),
    );
    await waitFor(() =>
      expect(within(kpis).getByText('Ventas de hoy').closest('li')).toHaveTextContent('Bs 120,00'),
    );
  });

  it('si fallan las ventas lo avisa y deja reintentar', async () => {
    open({ salesByDay: [sales(0, 5_000, 1)] }, (reports) => reports.fail('salesByDay'));
    // La app reintenta una vez (~1 s) antes de mostrar el error.
    const chart = await region('Ventas de los últimos 7 días');
    const alert = await within(chart).findByRole('alert', {}, { timeout: 3000 });
    expect(alert).toHaveTextContent('No se pudo cargar las ventas de la semana');

    await userEvent.setup().click(within(alert).getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('list', { name: 'Indicadores de hoy' })).toHaveTextContent(
      'Bs 50,00',
    );
  });

  it('tiene accesos rápidos a las acciones frecuentes', async () => {
    open();
    for (const [name, href] of [
      ['Nueva compra', '/admin/compras/nueva'],
      ['Nuevo producto', '/admin/productos/nuevo'],
      ['Nueva promoción', '/admin/promociones/nueva'],
    ] as const) {
      expect(await screen.findByRole('link', { name })).toHaveAttribute('href', href);
    }
  });
});
