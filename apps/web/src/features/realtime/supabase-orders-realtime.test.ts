import { REALTIME_TOPIC } from '@tus-antojos/shared';
import { describe, expect, it, vi } from 'vitest';
import { createSupabaseOrdersRealtime } from './supabase-orders-realtime';

/** Cliente de Supabase mínimo: un canal que registra lo que se le pide. */
function fakeDb() {
  const listeners: { type: string; event: string; cb: (arg: unknown) => void }[] = [];
  let statusCb: ((s: string) => void) | undefined;
  let authCb: ((event: string, session: { access_token: string } | null) => void) | undefined;
  const channel = {
    on: vi.fn((type: string, filter: { event: string }, cb: (arg: unknown) => void) => {
      listeners.push({ type, event: filter.event, cb });
      return channel;
    }),
    subscribe: vi.fn((cb: (s: string) => void) => {
      statusCb = cb;
      return channel;
    }),
    track: vi.fn(async () => 'ok'),
    untrack: vi.fn(async () => 'ok'),
    send: vi.fn(async () => 'ok'),
    presenceState: vi.fn(() => ({
      'tab-1': [{ screen: 'cocina', presence_ref: 'r1' }],
      'tab-2': [{ screen: 'caja', presence_ref: 'r2' }],
    })),
  };
  const db = {
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(async () => 'ok'),
    realtime: { setAuth: vi.fn(async () => {}) },
    auth: {
      onAuthStateChange: vi.fn((cb: typeof authCb) => {
        authCb = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
    },
  };
  const emit = (type: string, event: string, arg: unknown) =>
    listeners.filter((l) => l.type === type && l.event === event).forEach((l) => l.cb(arg));
  return {
    db,
    channel,
    emit,
    status: (s: string) => statusCb?.(s),
    auth: (event: string, token: string) => authCb?.(event, { access_token: token }),
  };
}

const handlers = () => ({
  onStatus: vi.fn(),
  onOrderChange: vi.fn(),
  onSignal: vi.fn(),
  onPresence: vi.fn(),
});

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('createSupabaseOrdersRealtime (RT-D1)', () => {
  it('pone el token antes de unirse a `pedidos` privado, con presencia por pestaña', async () => {
    const f = fakeDb();
    createSupabaseOrdersRealtime(f.db as never).connect(handlers());
    await flush();

    expect(f.db.realtime.setAuth).toHaveBeenCalled();
    expect(f.db.channel).toHaveBeenCalledWith(REALTIME_TOPIC, {
      config: { private: true, presence: { key: expect.any(String) } },
    });
    expect(f.db.realtime.setAuth.mock.invocationCallOrder[0]!).toBeLessThan(
      f.db.channel.mock.invocationCallOrder[0]!,
    );
    // Presence solo se activa con un oyente registrado antes de suscribirse.
    expect(f.channel.on).toHaveBeenCalledWith('presence', { event: 'sync' }, expect.any(Function));
    expect(f.channel.subscribe).toHaveBeenCalled();
  });

  it('entrega estado, cambios, señales y presencia tal como llegan', async () => {
    const f = fakeDb();
    const h = handlers();
    createSupabaseOrdersRealtime(f.db as never).connect(h);
    await flush();

    f.status('SUBSCRIBED');
    f.emit('broadcast', 'pedido', { payload: { id: 'x' } });
    f.emit('broadcast', 'senal', { payload: { kind: 'apurar' } });
    f.emit('presence', 'sync', undefined);

    expect(h.onStatus).toHaveBeenCalledWith('SUBSCRIBED');
    expect(h.onOrderChange).toHaveBeenCalledWith({ id: 'x' });
    expect(h.onSignal).toHaveBeenCalledWith({ kind: 'apurar' });
    expect(h.onPresence).toHaveBeenCalledWith([
      { key: 'tab-1', state: { screen: 'cocina', presence_ref: 'r1' } },
      { key: 'tab-2', state: { screen: 'caja', presence_ref: 'r2' } },
    ]);
  });

  it('al renovarse la sesión vuelve a poner el token del canal', async () => {
    const f = fakeDb();
    createSupabaseOrdersRealtime(f.db as never).connect(handlers());
    await flush();
    f.auth('TOKEN_REFRESHED', 'token-nuevo');
    expect(f.db.realtime.setAuth).toHaveBeenLastCalledWith('token-nuevo');
  });

  it('track, send y close usan el canal', async () => {
    const f = fakeDb();
    const conn = createSupabaseOrdersRealtime(f.db as never).connect(handlers());
    await flush();

    await conn.track({ screen: 'caja' });
    await conn.track(null);
    expect(await conn.send({ kind: 'apurar' })).toBe(true);
    expect(f.channel.track).toHaveBeenCalledWith({ screen: 'caja' });
    expect(f.channel.untrack).toHaveBeenCalled();
    expect(f.channel.send).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'senal',
      payload: { kind: 'apurar' },
    });

    conn.close();
    expect(f.db.removeChannel).toHaveBeenCalledWith(f.channel);
  });

  it('cerrar antes de que termine setAuth no abre el canal', async () => {
    const f = fakeDb();
    createSupabaseOrdersRealtime(f.db as never)
      .connect(handlers())
      .close();
    await flush();
    expect(f.db.channel).not.toHaveBeenCalled();
  });
});
