import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

/** SPEC-orders-realtime RT-D4, RT-06 (cocina): "Llamar a caja" con un motivo fijo. */
const ORDER_2 = '00000000-0000-4000-8000-00000000a002';
const cashierScreen = {
  key: 'c1',
  state: { screen: 'caja', name: 'Caja', role: 'cajero', since: '2026-12-07T13:00:00.000Z' },
};

async function open({ cashier = true } = {}) {
  const api = createFakeApi();
  renderApp('/cocina', createFakeAuth({ session: 'cocina' }), api);
  await screen.findByRole('status', { name: 'Tiempo real: conectado' });
  if (cashier) act(() => api.realtime.presence([cashierScreen]));
  const card = await screen.findByTestId('kitchen-order-2');
  return { realtime: api.realtime, user: userEvent.setup(), card };
}

const callButton = (card: HTMLElement) =>
  within(card).getByRole('button', { name: /Llamar a caja/ });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Llamar a caja desde la cocina', () => {
  it('elige un motivo, envía la señal y cierra las opciones', async () => {
    const { realtime, user, card } = await open();
    const button = callButton(card);
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const options = within(card).getByRole('group', { name: 'Motivo para llamar a caja' });
    expect(
      within(options)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Falta un producto', 'Consulta sobre el pedido', 'Pedido listo para recoger']);

    await user.click(within(options).getByRole('button', { name: 'Falta un producto' }));
    expect(realtime.connections[0]!.sent).toEqual([
      {
        kind: 'llamar',
        orderId: ORDER_2,
        orderNumber: 2,
        reason: 'falta_producto',
        from: { name: 'Cocina de Prueba', screen: 'cocina' },
      },
    ]);
    expect(await screen.findByText('Se llamó a caja: pedido #2')).toBeVisible();
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'false'));
  });

  it('sin caja conectada está desactivado con el motivo', async () => {
    const { card } = await open({ cashier: false });
    expect(callButton(card)).toBeDisabled();
    expect(callButton(card)).toHaveAccessibleDescription('Sin caja conectada');
  });

  it('sin conexión al canal está desactivado con el motivo', async () => {
    const { realtime, card } = await open();
    act(() => realtime.status('CHANNEL_ERROR'));
    await waitFor(() => expect(callButton(card)).toBeDisabled());
    expect(callButton(card)).toHaveAccessibleDescription('Sin conexión en tiempo real');
  });

  it('si el envío falla lo dice', async () => {
    const { realtime, user, card } = await open();
    vi.spyOn(realtime.connections[0]!, 'send').mockResolvedValue(false);
    await user.click(callButton(card));
    await user.click(within(card).getByRole('button', { name: 'Consulta sobre el pedido' }));
    expect(await screen.findByText(/No se pudo llamar a caja/)).toBeVisible();
  });
});
