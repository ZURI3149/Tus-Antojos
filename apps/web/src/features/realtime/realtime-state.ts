import type { ScreenPresence } from '@tus-antojos/shared';
import { createContext, useContext } from 'react';
import type { RealtimeConnection } from './orders-realtime';

/** Estado del tiempo real que ve el usuario (SPEC-orders-realtime RT-D7). */
export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

/** Una pestaña de caja o cocina conectada (RT-D3); `key` es aleatoria por pestaña. */
export type ConnectedScreen = ScreenPresence & { key: string };

export interface OrdersRealtimeState {
  status: RealtimeStatus;
  /** Pantallas conectadas al canal, ya validadas; vacío mientras no hay conexión. */
  screens: ConnectedScreen[];
  /** Envía y registra por el canal de esta pestaña (sin efecto si aún no se abrió). */
  connection: RealtimeConnection;
}

const noConnection: RealtimeConnection = {
  track: async () => {},
  send: async () => false,
  close: () => {},
};

export const OrdersRealtimeStateContext = createContext<OrdersRealtimeState>({
  status: 'connecting',
  screens: [],
  connection: noConnection,
});

export function useOrdersRealtime(): OrdersRealtimeState {
  return useContext(OrdersRealtimeStateContext);
}
