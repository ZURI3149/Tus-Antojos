import { useQueryClient } from '@tanstack/react-query';
import {
  orderChangeSchema,
  orderSignalSchema,
  presenceSchema,
  type AppRole,
  type Screen,
} from '@tus-antojos/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { orderKeys } from '@/features/pos/api';
import { useNetworkStatus } from '@/lib/offline/use-network-status';
import { useOrdersRealtimeService, type RealtimeConnection } from './orders-realtime';
import {
  OrdersRealtimeStateContext,
  type ConnectedScreen,
  type SignalDraft,
  type SignalListener,
  type OrderChangeListener,
  type RealtimeStatus,
} from './realtime-state';

/** Lo que esta pestaña anuncia en el canal; `null` si no es caja ni cocina. */
export interface OwnScreen {
  screen: Screen;
  name: string;
  role: AppRole;
}

const NO_SCREENS: ConnectedScreen[] = [];

/**
 * Abre el canal `pedidos` una vez por pestaña (SPEC-orders-realtime RT-D8) y lo cierra al
 * desmontarse (cerrar sesión). Cada cambio de pedido válido invalida las consultas de
 * pedidos; al volver a conectarse tras un corte, también (RT-D7). Registra la presencia de
 * la pestaña (`me`) cada vez que se conecta y la retira al salir de caja o cocina (RT-D3).
 */
export function OrdersRealtimeProvider({
  me,
  children,
}: {
  me: OwnScreen | null;
  children: ReactNode;
}) {
  const service = useOrdersRealtimeService();
  const queryClient = useQueryClient();
  const online = useNetworkStatus();
  const [channel, setChannel] = useState<Exclude<RealtimeStatus, 'offline'>>('connecting');
  const [screens, setScreens] = useState<ConnectedScreen[]>([]);
  const current = useRef<RealtimeConnection | null>(null);
  const since = useRef<{ screen: Screen; at: string } | null>(null);
  const listeners = useRef(new Set<SignalListener>());
  const changeListeners = useRef(new Set<OrderChangeListener>());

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
        if (!active) return;
        const parsed = orderChangeSchema.safeParse(payload);
        if (!parsed.success) return;
        refresh();
        for (const listener of changeListeners.current) listener(parsed.data);
      },
      onSignal(payload) {
        if (!active) return;
        const parsed = orderSignalSchema.safeParse(payload);
        if (parsed.success) for (const listener of listeners.current) listener(parsed.data);
      },
      onPresence(entries) {
        if (!active) return;
        setScreens(
          entries.flatMap(({ key, state }) => {
            const parsed = presenceSchema.safeParse(state);
            return parsed.success ? [{ ...parsed.data, key }] : [];
          }),
        );
      },
    });
    current.current = conn;

    return () => {
      active = false;
      current.current = null;
      conn.close();
    };
  }, [service, queryClient]);

  // Presencia: se (re)registra con cada conexión; un canal nuevo no recuerda la anterior.
  const screen = me?.screen ?? null;
  const name = me?.name ?? '';
  const role = me?.role ?? null;
  useEffect(() => {
    const conn = current.current;
    if (channel !== 'connected' || !conn) return;
    if (!screen || !role) {
      since.current = null;
      void conn.track(null);
      return;
    }
    if (since.current?.screen !== screen) since.current = { screen, at: new Date().toISOString() };
    void conn.track({ screen, name, role, since: since.current.at });
  }, [channel, screen, name, role]);

  // Envoltura estable: delega en el canal abierto de esta pestaña.
  const connection = useMemo<RealtimeConnection>(
    () => ({
      track: async (state) => current.current?.track(state),
      send: async (payload) => (current.current ? current.current.send(payload) : false),
      close: () => current.current?.close(),
    }),
    [],
  );

  const sendSignal = useCallback(
    async (draft: SignalDraft) => {
      const conn = current.current;
      if (!conn || !screen) return false;
      return conn.send({ ...draft, from: { name, screen } });
    },
    [screen, name],
  );
  const listenSignals = useCallback((listener: SignalListener) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
  }, []);

  const listenOrderChanges = useCallback((listener: OrderChangeListener) => {
    changeListeners.current.add(listener);
    return () => void changeListeners.current.delete(listener);
  }, []);

  const status: RealtimeStatus = online ? channel : 'offline';
  const visible = status === 'connected' ? screens : NO_SCREENS;
  const value = useMemo(
    () => ({
      status,
      screens: visible,
      connection,
      sendSignal,
      listenSignals,
      listenOrderChanges,
    }),
    [status, visible, connection, sendSignal, listenSignals, listenOrderChanges],
  );
  return (
    <OrdersRealtimeStateContext.Provider value={value}>
      {children}
    </OrdersRealtimeStateContext.Provider>
  );
}
