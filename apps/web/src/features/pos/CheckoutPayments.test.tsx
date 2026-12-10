import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { DEFAULT_PRINTER_SETTINGS, savePrinterSettings } from '@/lib/escpos/printer';
import { readSimulatedPrints } from '@/lib/escpos/transports/simulated';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth, TEST_USERS } from '@/test/fake-auth';
import { createFakePayments, type FakePayments } from '@/test/fake-payments';
import { renderApp } from '@/test/render-app';

/** Simula la red del navegador (jsdom siempre dice estar en línea). */
function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

afterEach(() => {
  setOnline(true);
  localStorage.clear();
  window.__tusAntojosPrints = [];
});

function open(payments: FakePayments = createFakePayments(), path = '/caja') {
  const api = createFakeApi(undefined, undefined, undefined, undefined, undefined, payments);
  const result = renderApp(path, createFakeAuth({ session: 'cajero' }), api);
  return { ...result, api, payments, user: userEvent.setup() };
}

async function startCheckout(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /Agregar Cono simple al pedido/i }));
  await user.click(
    within(screen.getByLabelText('Carrito de pedido actual')).getByRole('button', {
      name: /Cobrar/i,
    }),
  );
}

describe('la caja y el turno (PA-01)', () => {
  it('con red y sin turno abierto, la caja lleva a /caja/turno', async () => {
    const { router } = open(createFakePayments({ cashierHasOpenSession: false }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/caja/turno'));
    expect(
      await screen.findByText('Abrir turno', { selector: '[data-slot="card-title"]' }),
    ).toBeVisible();
  });

  it('con turno abierto vende como siempre y la venta queda en el turno', async () => {
    const { user, payments, router } = open();
    await startCheckout(user);
    await user.click(screen.getByRole('button', { name: 'Bs 20' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar y Entregar' }));

    await waitFor(() => expect(payments.openOf(TEST_USERS.cajero.id)!.sales).toHaveLength(1));
    expect(payments.openOf(TEST_USERS.cajero.id)!.sales[0]).toMatchObject({
      method: 'efectivo',
      amountCents: 800,
    });
    expect(router.state.location.pathname).toBe('/caja');
  });

  it('si la API responde NO_OPEN_SESSION, lleva a abrir el turno', async () => {
    const { user, api, router } = open();
    await startCheckout(user);
    api.failNext(
      new ApiError(
        409,
        'CONFLICT',
        'Abre un turno de caja antes de vender',
        { reason: 'NO_OPEN_SESSION' },
        'r',
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Bs 20' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar y Entregar' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/caja/turno'));
  });

  it('sin red y sin turno, la caja sigue vendiendo (PA-D8)', async () => {
    const { user } = open(createFakePayments({ cashierHasOpenSession: false }));
    // Con red la caja lleva al turno; sin red se puede volver a vender.
    await screen.findByText('Abrir turno', { selector: '[data-slot="card-title"]' });
    setOnline(false);
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Nueva venta' }));
    expect(await screen.findByRole('heading', { name: 'Caja' })).toBeVisible();
    expect(screen.queryByText(/No tienes un turno de caja abierto/)).not.toBeInTheDocument();
  });
});

describe('el cobro con pago (PA-05, PA-06)', () => {
  it('envía lo recibido en efectivo y el cambio sale del servidor', async () => {
    const { user, api } = open();
    await startCheckout(user);
    await user.click(screen.getByRole('button', { name: 'Bs 20' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar y Entregar' }));

    await waitFor(() =>
      expect(api.calls).toHaveBeenCalledWith(
        'POST',
        '/orders',
        expect.objectContaining({ paymentMethod: 'efectivo', cashReceivedCents: 2_000 }),
        expect.any(Object),
      ),
    );
    expect((await screen.findAllByText(/Cambio: Bs 12,00/))[0]).toBeVisible();
  });

  it('ante CASH_INSUFFICIENT muestra el total real y no limpia el carrito', async () => {
    const { user, api } = open();
    await startCheckout(user);
    api.failNext(
      new ApiError(
        422,
        'BUSINESS_RULE',
        'El efectivo recibido no alcanza para el total',
        { reason: 'CASH_INSUFFICIENT', totalCents: 2_500 },
        'r',
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Bs 20' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar y Entregar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/El total real es Bs 25,00/);
    expect(screen.getByRole('button', { name: 'Confirmar y Entregar' })).toBeVisible();
    expect(
      within(screen.getByLabelText('Carrito de pedido actual')).getByText('Cono simple'),
    ).toBeVisible();
  });

  it('el ticket QR lleva la referencia del comprobante', async () => {
    savePrinterSettings({ ...DEFAULT_PRINTER_SETTINGS, transport: 'simulada' });
    const { user } = open();
    await startCheckout(user);
    await user.click(screen.getByRole('radio', { name: /Pago QR/i }));
    await user.type(screen.getByLabelText('Referencia'), '  BNB-778899 ');
    await user.click(screen.getByRole('button', { name: 'Confirmar Pago QR' }));

    await waitFor(() => expect(readSimulatedPrints()).toHaveLength(1));
    const ticket = readSimulatedPrints()[0]!.text.join('\n');
    expect(ticket).toMatch(/Pago\s+QR/);
    expect(ticket).toMatch(/Ref\. QR\s+BNB-778899/);
  });

  it('reimprimir un pedido en efectivo muestra lo recibido y el cambio', async () => {
    savePrinterSettings({ ...DEFAULT_PRINTER_SETTINGS, transport: 'simulada' });
    const { user } = open();
    await startCheckout(user);
    await user.click(screen.getByRole('button', { name: 'Bs 20' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar y Entregar' }));
    await waitFor(() => expect(readSimulatedPrints()).toHaveLength(1));
    const [toast] = await screen.findAllByText(/Pedido #\d+ registrado/);
    const label = toast!.textContent!.match(/#\d+/)![0];

    await user.click(
      within(screen.getByRole('main')).getByRole('link', { name: 'Pedidos del día' }),
    );
    await user.click(await screen.findByRole('button', { name: `Reimprimir pedido ${label}` }));

    await waitFor(() => expect(readSimulatedPrints()).toHaveLength(2));
    const ticket = readSimulatedPrints()[1]!.text.join('\n');
    expect(ticket).toContain('REIMPRESIÓN');
    expect(ticket).toMatch(/Recibido\s+Bs 20,00/);
    expect(ticket).toMatch(/Cambio\s+Bs 12,00/);
  });
});
