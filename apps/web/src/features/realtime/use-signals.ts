import {
  APURAR_COOLDOWN_MS,
  APURAR_HIGHLIGHT_MS,
  type OrderChange,
  type OrderSignal,
  type OrderStatus,
} from '@tus-antojos/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useOrdersRealtime } from './realtime-state';

/** Escucha las señales válidas que llegan por el canal mientras el componente está montado. */
export function useSignalListener(listener: (signal: OrderSignal) => void) {
  const { listenSignals } = useOrdersRealtime();
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => listenSignals((signal) => latest.current(signal)), [listenSignals]);
}

/** Escucha los cambios de pedido válidos mientras el componente está montado. */
export function useOrderChangeListener(listener: (change: OrderChange) => void) {
  const { listenOrderChanges } = useOrdersRealtime();
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => listenOrderChanges((change) => latest.current(change)), [listenOrderChanges]);
}

/** Conjunto de claves que se vacía solo: cada una dura `ms` desde la última vez que se agregó. */
function useExpiringKeys<V>(ms: number) {
  const [entries, setEntries] = useState<ReadonlyMap<string, V>>(new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const add = useCallback(
    (key: string, value: V) => {
      setEntries((prev) => new Map(prev).set(key, value));
      clearTimeout(timers.current.get(key));
      timers.current.set(
        key,
        setTimeout(() => {
          timers.current.delete(key);
          setEntries((prev) => {
            const next = new Map(prev);
            next.delete(key);
            return next;
          });
        }, ms),
      );
    },
    [ms],
  );

  return [entries, add] as const;
}

/**
 * Caja (RT-D4): "Apurar" como mucho una vez por pedido cada 60 s desde esta pestaña.
 * `send` devuelve si la señal salió; solo entonces empieza la espera.
 */
export function useRushOrder() {
  const { sendSignal } = useOrdersRealtime();
  const [cooling, cool] = useExpiringKeys<true>(APURAR_COOLDOWN_MS);
  const send = useCallback(
    async (order: { id: string; orderNumber: number }) => {
      const ok = await sendSignal({
        kind: 'apurar',
        orderId: order.id,
        orderNumber: order.orderNumber,
      });
      if (ok) cool(order.id, true);
      return ok;
    },
    [sendSignal, cool],
  );
  return { isCooling: (orderId: string) => cooling.has(orderId), send };
}

export interface RushedOrder {
  /** Estado del pedido al recibir la señal: si cambia, el resaltado termina. */
  status: OrderStatus | undefined;
  from: string;
}

/**
 * Cocina (RT-D4): pedidos apurados durante 2 minutos, y el último aviso para anunciarlo.
 * `statusOf` da el estado actual de un pedido para saber cuándo cambió.
 */
export function useRushedOrders(statusOf: (orderId: string) => OrderStatus | undefined) {
  const [rushed, rush] = useExpiringKeys<RushedOrder>(APURAR_HIGHLIGHT_MS);
  const [announcement, setAnnouncement] = useState<{ orderId: string; text: string } | null>(null);
  const lookup = useRef(statusOf);
  useEffect(() => {
    lookup.current = statusOf;
  });

  useSignalListener((signal) => {
    if (signal.kind !== 'apurar') return;
    rush(signal.orderId, { status: lookup.current(signal.orderId), from: signal.from.name });
    setAnnouncement({
      orderId: signal.orderId,
      text: `¡Apurar! Pedido #${signal.orderNumber}, lo pide ${signal.from.name}`,
    });
  });

  const isRushed = (orderId: string, status: OrderStatus) => {
    const entry = rushed.get(orderId);
    return entry !== undefined && (entry.status === undefined || entry.status === status);
  };
  const current = announcement && rushed.has(announcement.orderId) ? announcement.text : null;
  return { isRushed, announcement: current };
}
