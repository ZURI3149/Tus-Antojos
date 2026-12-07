import { createContext, useContext } from 'react';

/**
 * Canal privado `pedidos` de Supabase Realtime (SPEC-orders-realtime RT-D1, RT-D8).
 * La implementación entrega los mensajes tal como llegan (`unknown`): el proveedor los
 * valida con los esquemas de `shared` y descarta lo que no cumple (RT-10).
 */

/** Estados del canal, como los da `RealtimeChannel.subscribe`. */
export type ChannelStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

export interface RealtimeHandlers {
  onStatus(status: ChannelStatus): void;
  /** Evento `pedido` enviado por la base (RT-D2). */
  onOrderChange(payload: unknown): void;
  /** Evento `senal` enviado por otra pantalla (RT-D4). */
  onSignal(payload: unknown): void;
  /** Presencia actual, una entrada por pestaña conectada (RT-D3). */
  onPresence(entries: { key: string; state: unknown }[]): void;
}

export interface RealtimeConnection {
  /** Registra (o actualiza) la presencia de esta pestaña; `null` la quita. */
  track(state: object | null): Promise<void>;
  /** Envía una señal a las demás pantallas. `false` si no se pudo enviar. */
  send(payload: object): Promise<boolean>;
  close(): void;
}

export interface OrdersRealtime {
  /** Abre el canal. Un canal por pestaña (lo abre `OrdersRealtimeProvider`). */
  connect(handlers: RealtimeHandlers): RealtimeConnection;
}

export const OrdersRealtimeContext = createContext<OrdersRealtime | null>(null);

export function useOrdersRealtimeService(): OrdersRealtime {
  const service = useContext(OrdersRealtimeContext);
  if (!service) throw new Error('useOrdersRealtimeService() debe usarse dentro de <AppProviders>');
  return service;
}
