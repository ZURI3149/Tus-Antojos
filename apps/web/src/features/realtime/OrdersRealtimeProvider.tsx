import { useQueryClient } from '@tanstack/react-query';
import { orderChangeSchema } from '@tus-antojos/shared';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { orderKeys } from '@/features/pos/api';
import { useNetworkStatus } from '@/lib/offline/use-network-status';
import { useOrdersRealtimeService, type RealtimeConnection } from './orders-realtime';
import { OrdersRealtimeStateContext, type RealtimeStatus } from './realtime-state';

/**
 * Abre el canal `pedidos` una vez por pestaña (SPEC-orders-realtime RT-D8) y lo cierra al
 * desmontarse (cerrar sesión). Cada cambio de pedido válido invalida las consultas de
 * pedidos; al volver a conectarse tras un corte, también (RT-D7).
 */
export function OrdersRealtimeProvider({ children }: { children: ReactNode }) {
  const service = useOrdersRealtimeService();
  const queryClient = useQueryClient();
  const online = useNetworkStatus();
  const [channel, setChannel] = useState<Exclude<RealtimeStatus, 'offline'>>('connecting');
  const current = useRef<RealtimeConnection | null>(null);

  useEffect(() => {
    let active = true;
    let lost = false;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: orderKeys.all });

    const conn = service.connect({
      onStatus(status) {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          // Lo que cambió durante el corte no llegó por el canal: se vuelve a consultar.
          if (lost) refresh();
          lost = false;
          setChannel('connected');
        } else {
          lost = true;
          setChannel('reconnecting');
        }
      },
      onOrderChange(payload) {
        if (active && orderChangeSchema.safeParse(payload).success) refresh();
      },
      onSignal() {},
      onPresence() {},
    });
    current.current = conn;

    return () => {
      active = false;
      current.current = null;
      conn.close();
    };
  }, [service, queryClient]);

  // Envoltura estable: delega en el canal abierto de esta pestaña.
  const connection = useMemo<RealtimeConnection>(
    () => ({
      track: async (state) => current.current?.track(state),
      send: async (payload) => (current.current ? current.current.send(payload) : false),
      close: () => current.current?.close(),
    }),
    [],
  );

  const status: RealtimeStatus = online ? channel : 'offline';
  const value = useMemo(() => ({ status, connection }), [status, connection]);
  return (
    <OrdersRealtimeStateContext.Provider value={value}>
      {children}
    </OrdersRealtimeStateContext.Provider>
  );
}
