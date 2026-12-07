import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

/**
 * SPEC-orders-realtime RT-D7, RT-D8, RT-09, RT-10: un canal por pestaña, abierto en el
 * AppShell; los cambios de pedidos recargan la cola; el indicador sigue la conexión.
 */
const ORDER_ID = '6f1c2b0e-8a4d-4f5e-9b7a-1c2d3e4f5a6b';
const change = {
  id: ORDER_ID,
  orderNumber: 12,
  businessDate: '2026-12-07',
  status: 'pendiente',
  previousStatus: null,
};

function open(path: string, role: 'cajero' | 'cocina' | 'admin' = 'cocina') {
  const api = createFakeApi();
  const orders = vi.spyOn(api.orders.reader, 'orders');
  const result = renderApp(path, createFakeAuth({ session: role }), api);
  return { ...result, realtime: api.realtime, orders, user: userEvent.setup() };
}

const badge = () => screen.findByRole('status', { name: /tiempo real/i });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OrdersRealtimeProvider', () => {
  it('abre un solo canal y el indicador pasa de Conectando a conectado', async () => {
    const { realtime } = open('/cocina');
    expect(await badge()).toHaveTextContent(/Tiempo real: conectado/);
    expect(realtime.service.connect).toHaveBeenCalledOnce();
  });

  it('un cambio de pedido válido recarga la cola', async () => {
    const { realtime, orders } = open('/cocina');
    await badge();
    await waitFor(() => expect(orders).toHaveBeenCalled());
    const before = orders.mock.calls.length;

    act(() => realtime.orderChange(change));
    await waitFor(() => expect(orders.mock.calls.length).toBeGreaterThan(before));
  });

  it('un mensaje inválido se ignora sin romper la pantalla (RT-10)', async () => {
    const { realtime, orders } = open('/cocina');
    await badge();
    await waitFor(() => expect(orders).toHaveBeenCalled());
    const before = orders.mock.calls.length;

    act(() => {
      realtime.orderChange({ ...change, totalCents: 4500 });
      realtime.orderChange('basura');
      realtime.orderChange(null);
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(orders.mock.calls.length).toBe(before);
    expect(screen.getByRole('heading', { name: /cocina/i })).toBeVisible();
  });

  it('al cortarse muestra Reconectando y al volver recarga la cola una vez (RT-09)', async () => {
    const { realtime, orders } = open('/cocina');
    await badge();
    await waitFor(() => expect(orders).toHaveBeenCalled());

    act(() => realtime.status('CHANNEL_ERROR'));
    expect(await badge()).toHaveTextContent('Reconectando…');

    const before = orders.mock.calls.length;
    act(() => realtime.status('SUBSCRIBED'));
    expect(await badge()).toHaveTextContent(/Tiempo real: conectado/);
    await waitFor(() => expect(orders.mock.calls.length).toBe(before + 1));
  });

  it('sin red muestra Sin conexión', async () => {
    const { realtime } = open('/caja', 'cajero');
    await badge();
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      realtime.status('CLOSED');
      window.dispatchEvent(new Event('offline'));
    });
    expect(await badge()).toHaveTextContent('Tiempo real: sin conexión');
    // TanStack Query escucha `offline`/`online` de forma global: se restaura la red.
    onLine.mockRestore();
    act(() => window.dispatchEvent(new Event('online')));
  });

  it('moverse entre pantallas no abre otro canal; cerrar sesión lo cierra', async () => {
    const { realtime, router, user } = open('/caja', 'cajero');
    await badge();
    await act(() => router.navigate('/caja/pedidos'));
    await badge();
    expect(realtime.service.connect).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: /cerrar sesión/i }));
    await waitFor(() => expect(realtime.connections[0]!.close).toHaveBeenCalled());
  });

  it('en /admin el canal se abre pero no hay indicador', async () => {
    const { realtime } = open('/admin', 'admin');
    await screen.findByRole('navigation', { name: 'Principal' });
    await waitFor(() => expect(realtime.service.connect).toHaveBeenCalled());
    expect(realtime.service.connect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('status', { name: /tiempo real/i })).not.toBeInTheDocument();
  });
});
