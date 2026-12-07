import { vi } from 'vitest';
import type {
  ChannelStatus,
  OrdersRealtime,
  RealtimeConnection,
  RealtimeHandlers,
} from '@/features/realtime/orders-realtime';

export interface FakeConnection extends RealtimeConnection {
  handlers: RealtimeHandlers;
  closed: boolean;
  tracked: object | null;
  sent: object[];
}

/**
 * Canal `pedidos` falso. Por defecto se conecta solo (`SUBSCRIBED`) en la siguiente vuelta.
 * Desde la prueba: `status()`, `orderChange()`, `signal()`, `presence()` emiten hacia la app;
 * `connections` muestra lo que la app abrió, registró y envió.
 */
/** Reproductor falso: cuenta lo que sonó; `blocked` imita un navegador sin interacción previa. */
export function createFakeChime({ blocked = false } = {}) {
  const chime = {
    plays: 0,
    blocked,
    play: vi.fn(() => {
      if (chime.blocked) return false;
      chime.plays++;
      return true;
    }),
    unlock: vi.fn(async () => {
      chime.blocked = false;
      return true;
    }),
  };
  return chime;
}

export function createFakeOrdersRealtime({ autoConnect = true, blocked = false } = {}) {
  const chime = createFakeChime({ blocked });
  const connections: FakeConnection[] = [];
  const current = () => connections.filter((c) => !c.closed);

  const service: OrdersRealtime = {
    connect: vi.fn((handlers: RealtimeHandlers) => {
      const connection: FakeConnection = {
        handlers,
        closed: false,
        tracked: null,
        sent: [],
        async track(state) {
          connection.tracked = state;
        },
        async send(payload) {
          if (connection.closed) return false;
          connection.sent.push(payload);
          return true;
        },
        close: vi.fn(() => {
          connection.closed = true;
        }),
      };
      connections.push(connection);
      if (autoConnect) queueMicrotask(() => !connection.closed && handlers.onStatus('SUBSCRIBED'));
      return connection;
    }),
  };

  return {
    service,
    chime,
    connections,
    status(status: ChannelStatus) {
      for (const c of current()) c.handlers.onStatus(status);
    },
    orderChange(payload: unknown) {
      for (const c of current()) c.handlers.onOrderChange(payload);
    },
    signal(payload: unknown) {
      for (const c of current()) c.handlers.onSignal(payload);
    },
    presence(entries: { key: string; state: unknown }[]) {
      for (const c of current()) c.handlers.onPresence(entries);
    },
  };
}

export type FakeOrdersRealtime = ReturnType<typeof createFakeOrdersRealtime>;
