import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

function open() {
  renderApp('/admin/reportes', createFakeAuth({ session: 'admin' }), createFakeApi());
  return userEvent.setup();
}

describe('ReportsPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('muestra el resumen del inventario y las porciones disponibles por producto', async () => {
    open();
    const table = await screen.findByRole('region', {
      name: 'Porciones disponibles por producto',
    });
    const cono = within(table).getByText('Cono simple').closest('tr')!;
    // 2 L de leche / 100 ml por cono = 20 porciones; costo 100 ml × Bs 0,005.
    expect(within(cono).getByText('20')).toBeVisible();
    expect(within(cono).getByText('Leche')).toBeVisible();
    expect(within(cono).getByText('Bs 0,50')).toBeVisible();
    expect(within(cono).getByText('Bs 9,50')).toBeVisible();
    expect(screen.getByText('Valor del inventario')).toBeVisible();
    expect(screen.getByText(/Calculado en segundo plano por el Web Worker/)).toBeVisible();
  });

  it('descarga el stock en CSV', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:csv');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const user = open();
    await screen.findByRole('region', { name: 'Porciones disponibles por producto' });
    await user.click(screen.getByRole('button', { name: 'Stock (CSV)' }));

    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    const blob = createObjectURL.mock.calls[0]![0];
    const text = await blob.text();
    expect(text).toContain('id_insumo;insumo;unidad');
    expect(text).toContain('Leche;ml;2000');
    vi.unstubAllGlobals();
  });
});
