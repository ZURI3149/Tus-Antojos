import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { createFakeOrdersRealtime } from '@/test/fake-orders-realtime';
import { renderApp } from '@/test/render-app';

/** SPEC-orders-realtime RT-D6, RT-08: sonido en caja y cocina, con interruptor recordado. */
const ORDER_2 = '00000000-0000-4000-8000-00000000a002';
const NEW_ORDER = '00000000-0000-4000-8000-00000000a009';
const created = {
  id: NEW_ORDER,
  orderNumber: 9,
  businessDate: '2026-12-07',
  status: 'pendiente',
  previousStatus: null,
};
const ready = {
  ...created,
  id: ORDER_2,
  orderNumber: 2,
  status: 'listo',
  previousStatus: 'en_preparacion',
};
const apurar = {
  kind: 'apurar',
  orderId: ORDER_2,
  orderNumber: 2,
  from: { name: 'Cajero de Prueba', screen: 'caja' },
};
const llamar = {
  kind: 'llamar',
  orderId: ORDER_2,
  orderNumber: 2,
  reason: 'consulta',
  from: { name: 'Cocina de Prueba', screen: 'cocina' },
};

async function open(path: string, role: 'cajero' | 'cocina' | 'admin', { blocked = false } = {}) {
  const realtime = createFakeOrdersRealtime({ blocked });
  const api = createFakeApi(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    realtime,
  );
  renderApp(path, createFakeAuth({ session: role }), api);
  await screen.findByRole('status', { name: 'Tiempo real: conectado' }).catch(() => undefined);
  return { realtime, user: userEvent.setup() };
}

const soundSwitch = () => screen.getByRole('switch', { name: 'Sonido' });

beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => void toast.dismiss());
  vi.restoreAllMocks();
});

describe('sonido', () => {
  it('la cocina suena con un pedido nuevo y con "Apurar", no con otros cambios', async () => {
    const { realtime } = await open('/cocina', 'cocina');
    expect(soundSwitch()).toHaveAttribute('aria-checked', 'true');

    act(() =>
      realtime.orderChange({ ...created, status: 'en_preparacion', previousStatus: 'pendiente' }),
    );
    expect(realtime.chime.plays).toBe(0);

    act(() => realtime.orderChange(created));
    expect(realtime.chime.plays).toBe(1);

    act(() => realtime.signal(apurar));
    expect(realtime.chime.plays).toBe(2);
  });

  it('la caja suena con los avisos (llamada y pedido listo una sola vez)', async () => {
    const { realtime } = await open('/caja', 'cajero');
    act(() => realtime.signal(llamar));
    await screen.findByText(/Cocina: Pedido #2/);
    expect(realtime.chime.plays).toBe(1);

    act(() => {
      realtime.orderChange(ready);
      realtime.orderChange(ready);
    });
    expect(realtime.chime.plays).toBe(2);

    act(() => realtime.orderChange(created));
    expect(realtime.chime.plays).toBe(2);
  });

  it('con el interruptor apagado no suena, y la preferencia se recuerda al recargar', async () => {
    const { realtime, user } = await open('/cocina', 'cocina');
    await user.click(soundSwitch());
    expect(soundSwitch()).toHaveAttribute('aria-checked', 'false');

    act(() => realtime.orderChange(created));
    expect(realtime.chime.plays).toBe(0);

    cleanup();
    await open('/cocina', 'cocina');
    expect(soundSwitch()).toHaveAttribute('aria-checked', 'false');
  });

  it('si el navegador bloquea el audio, ofrece activarlo con un toque', async () => {
    const { realtime, user } = await open('/cocina', 'cocina', { blocked: true });
    act(() => realtime.orderChange(created));
    expect(realtime.chime.plays).toBe(0);

    const unlock = await screen.findByRole('button', { name: /Activar sonido/ });
    await user.click(unlock);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Activar sonido/ })).toBeNull(),
    );

    act(() => realtime.orderChange({ ...created, id: ORDER_2 }));
    expect(realtime.chime.plays).toBe(1);
  });

  it('el panel de admin no muestra el interruptor', async () => {
    await open('/admin', 'admin');
    await screen.findByRole('region', { name: 'Pantallas conectadas' });
    expect(screen.queryByRole('switch', { name: 'Sonido' })).toBeNull();
  });
});
