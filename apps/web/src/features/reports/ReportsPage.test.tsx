import type { SalesByDayRow } from '@tus-antojos/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { createFakeReports } from '@/test/fake-reports';
import { renderApp } from '@/test/render-app';
import { inMain } from '@/test/in-main';

// 30/11/2026 11:00 en Bolivia.
const NOW = new Date('2026-11-30T15:00:00Z');

function day(d: string, ordersCount: number, totalCents: number): SalesByDayRow {
  return {
    day: d,
    ordersCount,
    subtotalCents: totalCents + 500,
    discountCents: 500,
    totalCents,
    avgTicketCents: Math.round(totalCents / ordersCount),
    cancelledCount: 0,
    cancelledTotalCents: 0,
  };
}

function seedReports() {
  return createFakeReports({
    salesByDay: [day('2026-11-25', 2, 3000), day('2026-11-30', 4, 10000)],
    salesByProduct: [
      {
        day: '2026-11-30',
        productId: 'p1',
        productName: 'Salteña de pollo',
        units: 5,
        subtotalCents: 7500,
        discountCents: 500,
        totalCents: 7000,
      },
      {
        day: '2026-11-30',
        productId: 'p2',
        productName: 'Api; morado "grande"',
        units: 2,
        subtotalCents: 3000,
        discountCents: 0,
        totalCents: 3000,
      },
      {
        day: '2026-11-25',
        productId: 'p1',
        productName: 'Salteña de pollo',
        units: 2,
        subtotalCents: 3500,
        discountCents: 500,
        totalCents: 3000,
      },
    ],
  });
}

function open(path = '/admin/reportes', reports = seedReports()) {
  const api = createFakeApi(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    reports,
  );
  const result = renderApp(path, createFakeAuth({ session: 'admin' }), api);
  return { ...result, reports, user: userEvent.setup() };
}

const table = (name: string) => screen.findByRole('region', { name: `Tabla: ${name}` });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ReportsPage', () => {
  it('por defecto muestra las ventas de hoy con su fila de totales', async () => {
    const { reports } = open();

    const byDay = await table('Ventas por día');
    const rows = within(byDay).getAllByRole('row');
    expect(rows).toHaveLength(3); // encabezado, 30/11 y totales
    expect(within(rows[1]!).getByText('4')).toBeVisible();
    expect(within(rows[1]!).getByText('Bs 100,00', { exact: false })).toBeVisible();
    expect(within(rows[2]!).getByText('Total')).toBeVisible();
    expect(reports.reader.salesByDay).toHaveBeenCalledWith({
      from: '2026-11-30',
      to: '2026-11-30',
    });

    const byProduct = await table('Ventas por producto');
    const productRows = within(byProduct).getAllByRole('row');
    expect(within(productRows[1]!).getByText('Salteña de pollo')).toBeVisible();
    expect(within(productRows[1]!).getByText('Bs 70,00')).toBeVisible();
    expect(within(productRows.at(-1)!).getByText('Bs 100,00')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Hoy' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('un atajo cambia el rango en la URL y recarga las tablas', async () => {
    const { router, user, reports } = open();
    await table('Ventas por día');

    await user.click(screen.getByRole('button', { name: 'Últimos 7 días' }));

    await waitFor(() =>
      expect(router.state.location.search).toContain('desde=2026-11-24&hasta=2026-11-30'),
    );
    const byDay = await table('Ventas por día');
    await waitFor(() => expect(within(byDay).getAllByRole('row')).toHaveLength(4));
    expect(reports.reader.salesByProduct).toHaveBeenLastCalledWith({
      from: '2026-11-24',
      to: '2026-11-30',
    });
    // Salteña: 7 unidades en el rango.
    const byProduct = await table('Ventas por producto');
    await waitFor(() => expect(within(byProduct).getByText('7')).toBeVisible());
  });

  it('respeta el rango de la URL y avisa si no es válido', async () => {
    const { reports } = open('/admin/reportes?desde=2026-11-25&hasta=2026-11-25');
    await table('Ventas por día');
    expect(reports.reader.salesByDay).toHaveBeenCalledWith({
      from: '2026-11-25',
      to: '2026-11-25',
    });
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-25');
  });

  it('con un rango inválido en la URL muestra el mensaje y el día de hoy', async () => {
    open('/admin/reportes?desde=2026-11-30&hasta=2026-11-01');
    expect(
      await screen.findByText(/La fecha "desde" no puede ser posterior a "hasta"\. Se muestra/),
    ).toBeVisible();
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-30');
  });

  it('no aplica un rango escrito a mano hasta que es válido', async () => {
    const { router } = open();
    await table('Ventas por día');

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2025-11-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El rango no puede pasar de 366 días',
    );
    expect(router.state.location.search).toBe('');

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-01' } });
    await waitFor(() =>
      expect(router.state.location.search).toContain('desde=2026-11-01&hasta=2026-11-30'),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('exporta la tabla a CSV con el nombre del reporte y el rango', async () => {
    const blobs: Blob[] = [];
    const createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return 'blob:reporte';
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const downloads: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });

    const { user } = open();
    await table('Ventas por producto');
    await user.click(screen.getByRole('button', { name: 'Exportar CSV: Ventas por producto' }));

    // El archivo se arma en el worker (en jsdom, por el respaldo): llega después del clic.
    await waitFor(() =>
      expect(downloads).toEqual(['ventas-por-producto_2026-11-30_2026-11-30.csv']),
    );
    // `Blob.text()` quita el BOM al decodificar: se comprueban los bytes.
    const bytes = new Uint8Array(await blobs[0]!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)).toBe(
      '﻿Producto;Unidades;Subtotal (Bs);Descuento (Bs);Total (Bs)\r\n' +
        'Salteña de pollo;5;75,00;5,00;70,00\r\n' +
        '"Api; morado ""grande""";2;30,00;0,00;30,00\r\n',
    );
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('muestra vacío cuando no hubo ventas y deja reintentar si falla', async () => {
    const reports = createFakeReports();
    reports.fail('salesByDay');
    const { user } = open('/admin/reportes', reports);

    // La app reintenta una vez (~1 s) antes de mostrar el error.
    expect(
      await screen.findByText('No se pudo cargar el reporte.', {}, { timeout: 3000 }),
    ).toBeVisible();
    // Las otras dos tablas de Ventas sí cargaron (vacías).
    expect(await screen.findAllByText('No hubo ventas en este rango.')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.getAllByText('No hubo ventas en este rango.')).toHaveLength(3),
    );
    expect(screen.getByRole('button', { name: 'Exportar CSV: Ventas por día' })).toBeDisabled();
  });

  it('el panel de admin enlaza a los reportes', async () => {
    renderApp('/admin', createFakeAuth({ session: 'admin' }));
    expect(await inMain.findByRole('link', { name: /Reportes/ })).toHaveAttribute(
      'href',
      '/admin/reportes',
    );
  });
});

describe('pestañas Insumos e Inventario', () => {
  function withStock() {
    return createFakeReports({
      consumption: [
        {
          ingredientId: 'i1',
          name: 'Harina',
          unit: 'g',
          consumedQuantity: 2500,
          consumedCostCents: 2000,
          wasteQuantity: 0,
          wasteCostCents: 0,
        },
        {
          ingredientId: 'i2',
          name: 'Leche',
          unit: 'ml',
          consumedQuantity: 0,
          consumedCostCents: 0,
          wasteQuantity: 500,
          wasteCostCents: 250,
        },
      ],
      inventory: [
        {
          ingredientId: 'i1',
          name: 'Harina',
          unit: 'g',
          stock: 10000,
          avgUnitCost: '0.800000',
          valueCents: 8000,
          minQuantity: 0,
          belowMin: false,
        },
        {
          ingredientId: 'i2',
          name: 'Leche',
          unit: 'ml',
          stock: 500,
          avgUnitCost: '0.500000',
          valueCents: 250,
          minQuantity: 1000,
          belowMin: true,
        },
      ],
    });
  }

  it('Insumos muestra consumo y mermas en columnas separadas con sus totales', async () => {
    const { user, router, reports } = open('/admin/reportes', withStock());
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await waitFor(() => expect(router.state.location.search).toContain('vista=insumos'));

    const tbl = await table('Consumo de insumos');
    const [, harina, leche, totals] = within(tbl).getAllByRole('row');
    expect(within(harina!).getByText('2,5 kg')).toBeVisible();
    expect(within(harina!).getByText('Bs 20,00')).toBeVisible();
    expect(within(leche!).getByText('500 ml')).toBeVisible();
    expect(within(totals!).getByText('Bs 2,50')).toBeVisible();
    expect(reports.reader.ingredientConsumption).toHaveBeenCalledWith({
      from: '2026-11-30',
      to: '2026-11-30',
    });
  });

  it('Inventario muestra el valor total y resalta los insumos bajo su mínimo', async () => {
    open('/admin/reportes?vista=inventario', withStock());

    const tbl = await table('Valor del inventario');
    expect(
      screen.getByText('Valor del inventario', { selector: 'dt' }).nextSibling,
    ).toHaveTextContent('Bs 82,50');
    expect(screen.getByText('Insumos bajo su mínimo').nextSibling).toHaveTextContent('1');
    const leche = within(tbl).getByText('Leche').closest('tr')!;
    expect(within(leche).getByText('Bajo mínimo')).toBeVisible();
    expect(within(leche).getByText('Bs 5,00 / L')).toBeVisible();
    const harina = within(tbl).getByText('Harina').closest('tr')!;
    expect(within(harina).queryByText('Bajo mínimo')).not.toBeInTheDocument();
  });
});

describe('ventas por método de pago y pestaña Caja (R7)', () => {
  function withPayments() {
    return createFakeReports({
      byMethod: [
        {
          day: '2026-11-30',
          method: 'efectivo',
          ordersCount: 3,
          totalCents: 6_000,
          cancelledCount: 1,
          cancelledTotalCents: 1_000,
          shortfallCents: 500,
        },
        {
          day: '2026-11-30',
          method: 'qr',
          ordersCount: 1,
          totalCents: 4_000,
          cancelledCount: 0,
          cancelledTotalCents: 0,
          shortfallCents: 0,
        },
      ],
      cashSessions: [
        {
          cashSessionId: 's1',
          cashierName: 'Cajero de Prueba',
          closedByName: null,
          openedAt: '2026-11-30T12:00:00.000Z',
          closedAt: '2026-11-30T14:00:00.000Z',
          openingCashCents: 10_000,
          expectedCashCents: 16_000,
          countedCashCents: 15_500,
          differenceCents: -500,
          shortfallCents: 0,
          postCloseCount: 1,
          postCloseTotalCents: 800,
        },
        {
          cashSessionId: 's2',
          cashierName: 'Cajera Tarde',
          closedByName: 'Admin de Prueba',
          openedAt: '2026-11-29T20:00:00.000Z',
          closedAt: '2026-11-30T02:00:00.000Z', // 29/11 22:00 en Bolivia: fuera de "hoy"
          openingCashCents: 0,
          expectedCashCents: 0,
          countedCashCents: 0,
          differenceCents: 0,
          shortfallCents: 0,
          postCloseCount: 0,
          postCloseTotalCents: 0,
        },
      ],
      unassigned: { day: '2026-11-30', ordersCount: 2, totalCents: 1_600, cashTotalCents: 1_600 },
    });
  }

  it('Ventas muestra efectivo y QR con anulados y faltantes aparte', async () => {
    open('/admin/reportes', withPayments());
    const tbl = await table('Ventas por método de pago');
    const efectivo = within(tbl).getByText('Efectivo').closest('tr')!;
    expect(within(efectivo).getByText('Bs 60,00')).toBeVisible();
    expect(within(efectivo).getByText('Bs 10,00')).toBeVisible();
    expect(within(efectivo).getByText('Bs 5,00')).toBeVisible();
    const totals = within(tbl).getAllByRole('row').at(-1)!;
    expect(within(totals).getByText('Bs 100,00')).toBeVisible();
  });

  it('Caja muestra los cierres del rango con su diferencia y las ventas sin turno', async () => {
    const { user, router } = open('/admin/reportes', withPayments());
    await user.click(await screen.findByRole('tab', { name: 'Caja' }));
    await waitFor(() => expect(router.state.location.search).toContain('vista=caja'));

    const tbl = await table('Cierres de caja');
    const rows = within(tbl).getAllByRole('row');
    expect(rows).toHaveLength(3); // encabezado, el turno de hoy y totales
    const diff = within(rows[1]!).getByText('-Bs 5,00');
    expect(diff).toHaveClass('text-destructive');
    expect(within(rows[1]!).getByText('1 · Bs 8,00')).toBeVisible();
    expect(within(rows[1]!).getByRole('link', { name: 'Cajero de Prueba' })).toHaveAttribute(
      'href',
      '/admin/turnos/s1',
    );
    expect(screen.queryByText('Cajera Tarde')).not.toBeInTheDocument();

    const unassigned = screen.getByRole('region', { name: 'Ventas sin turno' });
    expect(await within(unassigned).findByText('2')).toBeVisible();
    expect(within(unassigned).getAllByText('Bs 16,00')).toHaveLength(2);
  });
});

// SPEC-reports-worker RW-06: exportación detallada con avance y cancelación.
describe('Exportar detalle (CSV)', () => {
  const lines = (n: number) => new Intl.NumberFormat('es-BO').format(n);

  function stubDownloads() {
    const downloads: string[] = [];
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: vi.fn(() => 'blob:detalle'),
        revokeObjectURL: vi.fn(),
      }),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });
    return {
      downloads,
      restore() {
        click.mockRestore();
        vi.unstubAllGlobals();
      },
    };
  }

  const exportButton = () => screen.getByRole('button', { name: 'Exportar detalle (CSV)' });

  it('muestra el avance y descarga el archivo con el rango en el nombre', async () => {
    const dl = stubDownloads();
    const { user, reports } = open();
    await table('Ventas por día');

    await user.click(exportButton());
    expect(reports.reader.exportOrderDetail).toHaveBeenCalledWith(
      { from: '2026-11-30', to: '2026-11-30' },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const job = reports.detailExports[0]!;
    act(() => job.progress(12_000, 48_300));

    const bar = screen.getByRole('progressbar', { name: 'Avance de la exportación' });
    expect(bar).toHaveAttribute('aria-valuenow', '12000');
    expect(bar).toHaveAttribute('aria-valuemax', '48300');
    expect(
      screen.getByText(`Exportando… ${lines(12_000)} de ${lines(48_300)} líneas`),
    ).toBeVisible();
    expect(exportButton()).toBeDisabled();

    act(() => job.finish());
    await waitFor(() =>
      expect(dl.downloads).toEqual(['detalle-de-pedidos_2026-11-30_2026-11-30.csv']),
    );
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('Detalle exportado.')).toHaveAttribute('role', 'status');
    expect(exportButton()).toBeEnabled();
    dl.restore();
  });

  it('Cancelar detiene la exportación y no descarga nada', async () => {
    const dl = stubDownloads();
    const { user, reports } = open();
    await table('Ventas por día');

    await user.click(exportButton());
    const job = reports.detailExports[0]!;
    act(() => job.progress(1_000, 5_000));
    await user.click(screen.getByRole('button', { name: 'Cancelar exportación' }));

    expect(job.signal?.aborted).toBe(true);
    expect(await screen.findByText('Exportación cancelada.')).toBeVisible();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(exportButton()).toBeEnabled();
    expect(dl.downloads).toEqual([]);
    dl.restore();
  });

  it('cambiar el rango o salir de la página cancela la exportación', async () => {
    const { user, reports, router } = open();
    await table('Ventas por día');

    await user.click(exportButton());
    await user.click(screen.getByRole('button', { name: 'Últimos 7 días' }));
    expect(reports.detailExports[0]!.signal?.aborted).toBe(true);

    await user.click(exportButton());
    expect(reports.detailExports[1]!.range).toEqual({ from: '2026-11-24', to: '2026-11-30' });
    await act(() => router.navigate('/admin'));
    expect(reports.detailExports[1]!.signal?.aborted).toBe(true);
  });

  // RW-07: la exportación sigue mientras se mira otra pestaña.
  it('cambiar de pestaña no cancela la exportación y el avance sigue visible', async () => {
    const dl = stubDownloads();
    const { user, reports } = open();
    await table('Ventas por día');

    await user.click(exportButton());
    const job = reports.detailExports[0]!;
    await user.click(screen.getByRole('tab', { name: 'Caja' }));
    act(() => job.progress(2_000, 5_000));

    expect(job.signal?.aborted).toBe(false);
    expect(screen.getByRole('progressbar', { name: 'Avance de la exportación' })).toBeVisible();
    act(() => job.finish());
    await waitFor(() => expect(dl.downloads).toHaveLength(1));
    dl.restore();
  });

  it('si falla muestra el error y deja reintentar', async () => {
    const { user, reports } = open();
    await table('Ventas por día');

    await user.click(exportButton());
    act(() => reports.detailExports[0]!.fail());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo exportar el detalle. Intenta de nuevo.',
    );
    expect(exportButton()).toBeEnabled();

    await user.click(exportButton());
    expect(reports.detailExports).toHaveLength(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('se puede exportar aunque el rango no tenga ventas', async () => {
    const { reports } = open('/admin/reportes', createFakeReports());
    expect(await screen.findAllByText('No hubo ventas en este rango.')).toHaveLength(3);
    expect(exportButton()).toBeEnabled();
    expect(exportButton()).toHaveAccessibleDescription(
      'Una fila por producto vendido en el rango, con los pedidos anulados.',
    );
    exportButton().focus();
    expect(exportButton()).toHaveFocus();
    expect(reports.detailExports).toHaveLength(0);
  });
});
