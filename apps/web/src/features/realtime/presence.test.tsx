import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

/**
 * SPEC-orders-realtime RT-D3, RT-04 (componentes): cada pestaña de caja o cocina registra
 * su presencia; la caja ve si hay cocina, la cocina cuenta las cajas y /admin las lista.
 */
const SINCE = '2026-12-07T13:05:00.000Z';
const kitchen = (key: string, name = 'Cocina de Prueba') => ({
  key,
  state: { screen: 'cocina', name, role: 'cocina', since: SINCE, presence_ref: 'r' },
});
const cashier = (key: string, name = 'Cajero de Prueba') => ({
  key,
  state: { screen: 'caja', name, role: 'cajero', since: SINCE },
});

function open(path: string, role: 'cajero' | 'cocina' | 'admin') {
  const api = createFakeApi();
  const result = renderApp(path, createFakeAuth({ session: role }), api);
  return { ...result, realtime: api.realtime };
}

const connected = () => screen.findByRole('status', { name: 'Tiempo real: conectado' });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('presencia de pantallas', () => {
  it('la caja registra su presencia al conectarse', async () => {
    const { realtime } = open('/caja/pedidos', 'cajero');
    await connected();
    await waitFor(() =>
      expect(realtime.connections[0]!.tracked).toMatchObject({
        screen: 'caja',
        name: 'Cajero de Prueba',
        role: 'cajero',
      }),
    );
    expect(
      new Date((realtime.connections[0]!.tracked as { since: string }).since).getTime(),
    ).not.toBeNaN();
  });

  it('la caja pasa de "Sin pantalla de cocina" a "Cocina conectada" y vuelve', async () => {
    const { realtime } = open('/caja', 'cajero');
    await connected();
    act(() => realtime.presence([cashier('yo')]));
    const indicator = await screen.findByRole('status', { name: 'Sin pantalla de cocina' });
    expect(indicator).toHaveTextContent('Sin pantalla de cocina');

    act(() => realtime.presence([cashier('yo'), kitchen('k1')]));
    expect(await screen.findByRole('status', { name: 'Cocina conectada' })).toBeVisible();

    act(() => realtime.presence([cashier('yo')]));
    expect(await screen.findByRole('status', { name: 'Sin pantalla de cocina' })).toBeVisible();
  });

  it('la cocina cuenta las cajas; dos pestañas del mismo usuario cuentan por separado', async () => {
    const { realtime } = open('/cocina', 'cocina');
    await connected();
    await waitFor(() =>
      expect(realtime.connections[0]!.tracked).toMatchObject({ screen: 'cocina' }),
    );

    act(() => realtime.presence([kitchen('yo')]));
    expect(await screen.findByRole('status', { name: '0 cajas conectadas' })).toBeVisible();

    act(() => realtime.presence([kitchen('yo'), cashier('t1')]));
    expect(await screen.findByRole('status', { name: '1 caja conectada' })).toBeVisible();

    act(() => realtime.presence([kitchen('yo'), cashier('t1'), cashier('t2')]));
    expect(await screen.findByRole('status', { name: '2 cajas conectadas' })).toBeVisible();
  });

  it('ignora entradas de presencia inválidas (RT-10)', async () => {
    const { realtime } = open('/cocina', 'cocina');
    await connected();
    act(() =>
      realtime.presence([
        cashier('t1'),
        { key: 'x', state: { screen: 'tv', name: 'Raro', role: 'cajero', since: SINCE } },
        { key: 'y', state: 'basura' },
      ]),
    );
    expect(await screen.findByRole('status', { name: '1 caja conectada' })).toBeVisible();
  });

  it('sin conexión al canal no muestra la presencia (estaría desactualizada)', async () => {
    const { realtime } = open('/caja', 'cajero');
    await connected();
    act(() => realtime.presence([kitchen('k1')]));
    await screen.findByRole('status', { name: 'Cocina conectada' });

    act(() => realtime.status('CHANNEL_ERROR'));
    await screen.findByRole('status', { name: /Reconectando/ });
    expect(screen.queryByRole('status', { name: 'Cocina conectada' })).toBeNull();
  });

  it('al reconectarse vuelve a registrar su presencia', async () => {
    const { realtime } = open('/cocina', 'cocina');
    await connected();
    const conn = realtime.connections[0]!;
    await waitFor(() => expect(conn.tracked).not.toBeNull());
    conn.tracked = null;

    act(() => realtime.status('CHANNEL_ERROR'));
    act(() => realtime.status('SUBSCRIBED'));
    await waitFor(() => expect(conn.tracked).toMatchObject({ screen: 'cocina' }));
  });

  it('el admin en /admin no se registra como pantalla y ve la tarjeta "Pantallas conectadas"', async () => {
    const { realtime } = open('/admin', 'admin');
    const card = await screen.findByRole('region', { name: 'Pantallas conectadas' });
    expect(within(card).getByRole('status')).toHaveTextContent('Ninguna pantalla conectada');
    expect(realtime.connections[0]!.tracked).toBeNull();

    act(() =>
      realtime.presence([kitchen('k1', 'Ana'), cashier('c1', 'Luis'), cashier('c2', 'Luis')]),
    );
    await waitFor(() =>
      expect(within(card).getByRole('status')).toHaveTextContent('3 pantallas conectadas'),
    );
    const items = within(card).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent(/Ana.*Cocina/);
    expect(items[1]).toHaveTextContent(/Luis.*Caja/);
    expect(within(card).getAllByText(/desde \d{2}:\d{2}/)).toHaveLength(3);
  });

  it('el admin en /cocina sí cuenta como pantalla de cocina', async () => {
    const { realtime } = open('/cocina', 'admin');
    await connected();
    await waitFor(() =>
      expect(realtime.connections[0]!.tracked).toMatchObject({ screen: 'cocina', role: 'admin' }),
    );
  });
});
