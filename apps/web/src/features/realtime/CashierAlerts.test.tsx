import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';
import { toast } from 'sonner';

/** SPEC-orders-realtime RT-D5, RT-06, RT-07: avisos persistentes en cualquier pantalla de caja. */
const ORDER_2 = '00000000-0000-4000-8000-00000000a002';
const llamar = {
  kind: 'llamar',
  orderId: ORDER_2,
  orderNumber: 2,
  reason: 'falta_producto',
  from: { name: 'Cocina de Prueba', screen: 'cocina' },
};
const listo = {
  id: ORDER_2,
  orderNumber: 2,
  businessDate: '2026-12-07',
  status: 'listo',
  previousStatus: 'en_preparacion',
};

async function open(path: string, role: 'cajero' | 'cocina' = 'cajero') {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const api = createFakeApi();
  renderApp(path, createFakeAuth({ session: role }), api);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
  await screen.findByRole('status', { name: 'Tiempo real: conectado' });
  return { realtime: api.realtime, user };
}

afterEach(() => {
  // Los avisos persistentes viven en el estado global de sonner: no deben pasar a otra prueba.
  act(() => void toast.dismiss());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('avisos de la cocina en la caja', () => {
  it('"Llamar a caja" aparece en /caja y queda hasta cerrarlo', async () => {
    const { realtime, user } = await open('/caja');
    act(() => realtime.signal(llamar));
    expect(await screen.findByText('Cocina: Pedido #2 — Falta un producto')).toBeVisible();

    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Cocina: Pedido #2 — Falta un producto')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    await waitFor(() =>
      expect(screen.queryByText('Cocina: Pedido #2 — Falta un producto')).toBeNull(),
    );
  });

  it('los avisos salen arriba a la derecha, sin tapar la franja del centro', async () => {
    const { realtime } = await open('/caja');
    act(() => realtime.signal(llamar));
    const text = await screen.findByText('Cocina: Pedido #2 — Falta un producto');
    const list = text.closest('[data-sonner-toaster]');
    expect(list).toHaveAttribute('data-y-position', 'top');
    expect(list).toHaveAttribute('data-x-position', 'right');
  });

  it('"Pedido listo" aparece en /caja/pedidos y "Ver pedidos" lleva a la lista', async () => {
    const { realtime, user } = await open('/caja');
    act(() => realtime.orderChange(listo));
    expect(await screen.findByText('Pedido #2 listo para entregar')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Ver pedidos' }));
    expect(await screen.findByRole('heading', { name: 'Pedidos del día' })).toBeVisible();
  });

  it('un mismo pedido no repite el aviso de listo, aunque se haya cerrado', async () => {
    const { realtime, user } = await open('/caja/pedidos');
    act(() => {
      realtime.orderChange(listo);
      realtime.orderChange(listo);
    });
    await screen.findByText('Pedido #2 listo para entregar');
    expect(screen.getAllByText('Pedido #2 listo para entregar')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    await waitFor(() => expect(screen.queryByText('Pedido #2 listo para entregar')).toBeNull());
    act(() => realtime.orderChange(listo));
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByText('Pedido #2 listo para entregar')).toBeNull();
  });

  it('otros cambios de estado no avisan', async () => {
    const { realtime } = await open('/caja');
    act(() =>
      realtime.orderChange({ ...listo, status: 'en_preparacion', previousStatus: 'pendiente' }),
    );
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByText(/listo para entregar/)).toBeNull();
  });

  it('la cocina no recibe los avisos de la caja', async () => {
    const { realtime } = await open('/cocina', 'cocina');
    act(() => {
      realtime.signal(llamar);
      realtime.orderChange(listo);
    });
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByText(/Cocina: Pedido #2/)).toBeNull();
    expect(screen.queryByText(/listo para entregar/)).toBeNull();
  });
});
