import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

/** SPEC-orders-realtime RT-D4, RT-05 (cocina): el pedido apurado se resalta y se anuncia. */
const ORDER_2 = '00000000-0000-4000-8000-00000000a002';
const apurar = {
  kind: 'apurar',
  orderId: ORDER_2,
  orderNumber: 2,
  from: { name: 'Cajero de Prueba', screen: 'caja' },
};

async function open() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const api = createFakeApi();
  renderApp('/cocina', createFakeAuth({ session: 'cocina' }), api);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
  await screen.findByRole('status', { name: 'Tiempo real: conectado' });
  await screen.findByTestId('kitchen-order-2');
  return { realtime: api.realtime, user };
}

const card = () => screen.getByTestId('kitchen-order-2');

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Apurar en la cocina', () => {
  it('resalta la tarjeta con "¡Apurar!" y lo anuncia', async () => {
    const { realtime } = await open();
    expect(within(card()).queryByText('¡Apurar!')).toBeNull();

    act(() => realtime.signal(apurar));
    expect(await within(card()).findByText('¡Apurar!')).toBeVisible();
    expect(card()).toHaveAttribute('data-rush', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '¡Apurar! Pedido #2, lo pide Cajero de Prueba',
    );
  });

  it('el resaltado termina a los 2 minutos', async () => {
    const { realtime } = await open();
    act(() => realtime.signal(apurar));
    await within(card()).findByText('¡Apurar!');

    act(() => vi.advanceTimersByTime(119_000));
    expect(within(card()).getByText('¡Apurar!')).toBeVisible();
    act(() => vi.advanceTimersByTime(1_500));
    await waitFor(() => expect(within(card()).queryByText('¡Apurar!')).toBeNull());
  });

  it('el resaltado termina cuando el pedido cambia de estado', async () => {
    const { realtime, user } = await open();
    act(() => realtime.signal(apurar));
    await within(card()).findByText('¡Apurar!');

    await user.click(within(card()).getByRole('button', { name: /Empezar preparación/ }));
    await waitFor(() => expect(within(card()).getByText('En preparación')).toBeVisible());
    expect(within(card()).queryByText('¡Apurar!')).toBeNull();
  });

  it('ignora señales inválidas o de otro tipo (RT-10)', async () => {
    const { realtime } = await open();
    act(() => {
      realtime.signal({ ...apurar, orderId: 'no-es-uuid' });
      realtime.signal({ ...apurar, extra: 1 });
      realtime.signal('basura');
      realtime.signal({ ...apurar, kind: 'llamar', reason: 'consulta' });
    });
    act(() => vi.advanceTimersByTime(100));
    expect(within(card()).queryByText('¡Apurar!')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
