import type { OrderChange, OrderSignal, ScreenPresence } from '@tus-antojos/shared';
import { createContext, useContext } from 'react';
import type { RealtimeConnection } from './orders-realtime';

/** Estado del tiempo real que ve el usuario (SPEC-orders-realtime RT-D7). */
export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

type WithoutSender<T> = T extends unknown ? Omit<T, 'from'> : never;
/** Una señal sin remitente: el proveedor pone el nombre y la pantalla de esta pestaña. */
export type SignalDraft = WithoutSender<OrderSignal>;
export type SignalListener = (signal: OrderSignal) => void;
export type OrderChangeListener = (change: OrderChange) => void;

/** Una pestaña de caja o cocina conectada (RT-D3); `key` es aleatoria por pestaña. */
export type ConnectedScreen = ScreenPresence & { key: string };

export interface OrdersRealtimeState {
  status: RealtimeStatus;
  /** Pantallas conectadas al canal, ya validadas; vacío mientras no hay conexión. */
  screens: ConnectedScreen[];
  /** Envía y registra por el canal de esta pestaña (sin efecto si aún no se abrió). */
  connection: RealtimeConnection;
  /** Envía una señal (RT-D4); `false` si no se pudo o si esta pestaña no es caja ni cocina. */
  sendSignal: (draft: SignalDraft) => Promise<boolean>;
  /** Escucha las señales válidas de otras pantallas; devuelve cómo dejar de escuchar. */
  listenSignals: (listener: SignalListener) => () => void;
  /** Escucha los cambios de pedido válidos que avisa la base (RT-D2). */
  listenOrderChanges: (listener: OrderChangeListener) => () => void;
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
  sendSignal: async () => false,
  listenSignals: () => () => {},
  listenOrderChanges: () => () => {},
});

export function useOrdersRealtime(): OrdersRealtimeState {
  return useContext(OrdersRealtimeStateContext);
}
