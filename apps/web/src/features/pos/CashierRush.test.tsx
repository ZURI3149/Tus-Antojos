import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

/** SPEC-orders-realtime RT-D4, RT-05 (caja): Apurar en /caja/pedidos. */
const ORDER_2 = '00000000-0000-4000-8000-00000000a002';
const kitchenScreen = {
  key: 'k1',
  state: { screen: 'cocina', name: 'Cocina', role: 'cocina', since: '2026-12-07T13:00:00.000Z' },
};

async function open({ kitchen = true } = {}) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const api = createFakeApi();
  renderApp('/caja/pedidos', createFakeAuth({ session: 'cajero' }), api);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
  await screen.findByRole('status', { name: 'Tiempo real: conectado' });
  if (kitchen) act(() => api.realtime.presence([kitchenScreen]));
  const card = await screen.findByTestId('cashier-order-2');
  return { realtime: api.realtime, user, card };
}

const rush = (card: HTMLElement) => within(card).getByRole('button', { name: /Apurar pedido #2/ });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Apurar desde la caja', () => {
  it('aparece solo en pedidos pendientes o en preparación', async () => {
    await open();
    expect(rush(screen.getByTestId('cashier-order-2'))).toBeEnabled();
    expect(
      within(screen.getByTestId('cashier-order-1')).queryByRole('button', { name: /Apurar/ }),
    ).toBeNull();
  });

  it('envía la señal con quién la manda y se desactiva 60 s', async () => {
    const { realtime, user, card } = await open();
    await user.click(rush(card));

    expect(realtime.connections[0]!.sent).toEqual([
      {
        kind: 'apurar',
        orderId: ORDER_2,
        orderNumber: 2,
        from: { name: 'Cajero de Prueba', screen: 'caja' },
      },
    ]);
    await waitFor(() => expect(rush(card)).toBeDisabled());
    expect(rush(card)).toHaveAccessibleDescription(/podrás volver a apurar en 60 s/i);
    expect(await screen.findByText(/Se avisó a la cocina: pedido #2/)).toBeVisible();

    act(() => vi.advanceTimersByTime(59_000));
    expect(rush(card)).toBeDisabled();
    act(() => vi.advanceTimersByTime(1_500));
    await waitFor(() => expect(rush(card)).toBeEnabled());
  });

  it('sin cocina conectada está desactivado con el motivo', async () => {
    const { card } = await open({ kitchen: false });
    act(() => undefined);
    expect(rush(card)).toBeDisabled();
    expect(rush(card)).toHaveAccessibleDescription('Sin pantalla de cocina');
  });

  it('sin conexión al canal está desactivado con el motivo', async () => {
    const { realtime, card } = await open();
    act(() => realtime.status('CHANNEL_ERROR'));
    await waitFor(() => expect(rush(card)).toBeDisabled());
    expect(rush(card)).toHaveAccessibleDescription('Sin conexión en tiempo real');
  });

  it('si el envío falla lo dice y no bloquea el botón', async () => {
    const { realtime, user, card } = await open();
    vi.spyOn(realtime.connections[0]!, 'send').mockResolvedValue(false);
    await user.click(rush(card));
    expect(await screen.findByText(/No se pudo avisar a la cocina/)).toBeVisible();
    expect(rush(card)).toBeEnabled();
  });
});
