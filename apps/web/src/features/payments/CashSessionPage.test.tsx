import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PRINTER_SETTINGS, savePrinterSettings } from '@/lib/escpos/printer';
import { readSimulatedPrints } from '@/lib/escpos/transports/simulated';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth, TEST_USERS } from '@/test/fake-auth';
import { createFakePayments, type FakePayments } from '@/test/fake-payments';
import { renderApp } from '@/test/render-app';
import { inMain } from '@/test/in-main';

afterEach(() => {
  localStorage.clear();
  window.__tusAntojosPrints = [];
});

function open(payments: FakePayments = createFakePayments()) {
  const api = createFakeApi(undefined, undefined, undefined, undefined, undefined, payments);
  const result = renderApp('/caja/turno', createFakeAuth({ session: 'cajero' }), api);
  return { ...result, payments, user: userEvent.setup() };
}

/** Turno con: inicial 100, efectivo 25 + 40 (faltante 5), QR 30 y un anulado de 15. */
function withSales() {
  const payments = createFakePayments();
  payments
    .openOf(TEST_USERS.cajero.id)!
    .sales.push(
      { method: 'efectivo', amountCents: 2_500, cancelled: false, shortfallCents: 0 },
      { method: 'efectivo', amountCents: 4_000, cancelled: false, shortfallCents: 500 },
      { method: 'qr', amountCents: 3_000, cancelled: false, shortfallCents: 0 },
      { method: 'efectivo', amountCents: 1_500, cancelled: true, shortfallCents: 0 },
    );
  return payments;
}

const row = (container: HTMLElement, label: string | RegExp) =>
  within(container).getByText(label).closest('div')!;

describe('CashSessionPage', () => {
  it('sin turno muestra el formulario de apertura y abre con un monto rápido', async () => {
    const { user } = open(createFakePayments({ cashierHasOpenSession: false }));

    expect(
      await screen.findByText('Abrir turno', { selector: '[data-slot="card-title"]' }),
    ).toBeVisible();
    const submit = screen.getByRole('button', { name: 'Abrir turno' });
    expect(submit).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Bs 100' }));
    expect(screen.getByLabelText('Efectivo inicial (Bs)')).toHaveValue('100,00');
    await user.click(submit);

    expect(await screen.findByText('Turno en curso')).toBeVisible();
    expect(await screen.findByText('Turno abierto con Bs 100,00 en caja')).toBeVisible();
  });

  it('con turno abierto muestra los totales en vivo y el efectivo esperado', async () => {
    open(withSales());
    const card = (await screen.findByText('Turno en curso')).closest(
      '[data-slot="card"]',
    ) as HTMLElement;

    expect(row(card, 'Efectivo inicial')).toHaveTextContent('Bs 100,00');
    expect(row(card, 'Ventas en efectivo (2)')).toHaveTextContent('Bs 65,00');
    expect(row(card, 'Ventas QR (1)')).toHaveTextContent('Bs 30,00');
    expect(row(card, 'Anulados (1)')).toHaveTextContent('Bs 15,00');
    expect(row(card, 'Faltantes de ventas offline')).toHaveTextContent('Bs 5,00');
    expect(row(card, 'Efectivo esperado en caja')).toHaveTextContent('Bs 165,00');
    expect(screen.getByText(/hace 2 h 0 min/)).toBeVisible();
    expect(screen.queryByText(/más de 16 horas/)).not.toBeInTheDocument();
  });

  it('muestra la diferencia en vivo y exige nota si no cuadra', async () => {
    const { user } = open(withSales());
    await screen.findByText('Turno en curso');
    const arqueo = screen.getByLabelText('Arqueo');
    const submit = screen.getByRole('button', { name: 'Cerrar turno' });

    await user.type(screen.getByLabelText('Efectivo contado (Bs)'), '160');
    expect(row(arqueo, 'Contado')).toHaveTextContent('Bs 160,00');
    expect(row(arqueo, 'Diferencia')).toHaveTextContent('-Bs 5,00');
    expect(screen.getByLabelText(/Nota \(obligatoria/)).toBeVisible();
    expect(submit).toBeDisabled();

    await user.type(screen.getByLabelText(/Nota \(obligatoria/), 'Faltó cambio');
    expect(submit).toBeEnabled();
  });

  it('al cerrar muestra el resumen e imprime el comprobante de cierre', async () => {
    savePrinterSettings({ ...DEFAULT_PRINTER_SETTINGS, transport: 'simulada' });
    const { user, payments } = open(withSales());
    await screen.findByText('Turno en curso');

    await user.type(screen.getByLabelText('Efectivo contado (Bs)'), '165');
    expect(row(screen.getByLabelText('Arqueo'), 'Diferencia')).toHaveTextContent('Bs 0,00');
    await user.click(screen.getByRole('button', { name: 'Cerrar turno' }));

    const summary = await screen.findByLabelText('Resumen del cierre');
    expect(row(summary, 'Esperado')).toHaveTextContent('Bs 165,00');
    expect(row(summary, 'Diferencia')).toHaveTextContent('Bs 0,00');
    expect(payments.data.sessions[0]!.closedAt).not.toBeNull();

    await waitFor(() => expect(readSimulatedPrints()).toHaveLength(1));
    const printed = readSimulatedPrints()[0]!.text.join('\n');
    expect(printed).toContain('CIERRE DE CAJA');
    expect(printed).toMatch(/Esperado en efectivo\s+Bs 165,00/);
    expect(printed).toMatch(/DIFERENCIA\s+Bs 0,00/);

    await user.click(screen.getByRole('button', { name: 'Imprimir de nuevo' }));
    await waitFor(() => expect(readSimulatedPrints()).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Abrir un turno nuevo' }));
    expect(
      await screen.findByText('Abrir turno', { selector: '[data-slot="card-title"]' }),
    ).toBeVisible();
  });

  it('al volver de vender, los totales del turno ya incluyen la venta', async () => {
    const { user } = open();
    const card = () =>
      screen.getByText('Turno en curso').closest('[data-slot="card"]') as HTMLElement;
    await screen.findByText('Turno en curso');
    expect(row(card(), 'Efectivo esperado en caja')).toHaveTextContent('Bs 100,00');

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Nueva venta' }));
    await user.click(await screen.findByRole('button', { name: /Agregar Cono simple al pedido/i }));
    await user.click(
      within(screen.getByLabelText('Carrito de pedido actual')).getByRole('button', {
        name: /Cobrar/i,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Bs 20' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar y Entregar' }));
    await screen.findAllByText(/registrado con éxito/);

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Turno' }));
    await waitFor(() =>
      expect(row(card(), 'Efectivo esperado en caja')).toHaveTextContent('Bs 108,00'),
    );
  });

  it('avisa si el turno lleva abierto más de 16 h', async () => {
    const payments = createFakePayments({ cashierHasOpenSession: false });
    payments.openFor(
      TEST_USERS.cajero.id,
      0,
      '',
      new Date(Date.now() - 17 * 3_600_000).toISOString(),
    );
    open(payments);
    expect(await screen.findByText(/más de 16 horas/)).toBeVisible();
  });

  it('la navegación de la caja enlaza al turno', async () => {
    open();
    expect(await inMain.findByRole('link', { name: 'Turno' })).toHaveAttribute(
      'href',
      '/caja/turno',
    );
  });
});
