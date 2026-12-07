import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { REALTIME_EVENTS, REALTIME_TOPIC, type Database } from '@tus-antojos/shared';
import type { ChannelStatus, OrdersRealtime } from './orders-realtime';

/**
 * Canal privado `pedidos` con el cliente de Supabase (SPEC-orders-realtime RT-D1): pone el
 * token de la sesión antes de unirse (la autorización es RLS sobre `realtime.messages`) y
 * lo vuelve a poner cada vez que la sesión se renueva.
 */
export function createSupabaseOrdersRealtime(db: SupabaseClient<Database>): OrdersRealtime {
  return {
    connect(handlers) {
      let closed = false;
      let channel: RealtimeChannel | undefined;
      // Una clave por pestaña: dos pestañas del mismo usuario cuentan por separado.
      const key = crypto.randomUUID();

      const { data: auth } = db.auth.onAuthStateChange((event, session) => {
        if (event === 'TOKEN_REFRESHED' && session) void db.realtime.setAuth(session.access_token);
      });

      void db.realtime.setAuth().then(() => {
        if (closed) return;
        channel = db
          .channel(REALTIME_TOPIC, { config: { private: true, presence: { key } } })
          .on('broadcast', { event: REALTIME_EVENTS.orderChange }, ({ payload }) =>
            handlers.onOrderChange(payload),
          )
          .on('broadcast', { event: REALTIME_EVENTS.signal }, ({ payload }) =>
            handlers.onSignal(payload),
          )
          // Presence solo se activa con un oyente registrado antes de suscribirse.
          .on('presence', { event: 'sync' }, () => {
            const state = channel!.presenceState();
            handlers.onPresence(
              Object.entries(state).flatMap(([k, metas]) =>
                metas.map((meta) => ({ key: k, state: meta as unknown })),
              ),
            );
          })
          .subscribe((status) => handlers.onStatus(status as ChannelStatus));
      });

      return {
        async track(state) {
          if (!channel) return;
          if (state) await channel.track(state);
          else await channel.untrack();
        },
        async send(payload) {
          if (!channel) return false;
          const result = await channel.send({
            type: 'broadcast',
            event: REALTIME_EVENTS.signal,
            payload,
          });
          return result === 'ok';
        },
        close() {
          closed = true;
          auth.subscription.unsubscribe();
          if (channel) void db.removeChannel(channel);
        },
      };
    },
  };
}
