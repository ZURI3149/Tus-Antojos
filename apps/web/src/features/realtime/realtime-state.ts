import { createContext, useContext } from 'react';
import type { RealtimeConnection } from './orders-realtime';

/** Estado del tiempo real que ve el usuario (SPEC-orders-realtime RT-D7). */
export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface OrdersRealtimeState {
  status: RealtimeStatus;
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
  connection: noConnection,
});

export function useOrdersRealtime(): OrdersRealtimeState {
  return useContext(OrdersRealtimeStateContext);
}
