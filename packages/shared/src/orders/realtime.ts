import { z } from 'zod';
import { APP_ROLES } from '../roles';
import { ORDER_STATUSES } from './orders.schema';

/**
 * Mensajes del canal privado de Realtime entre caja y cocina (SPEC-orders-realtime).
 * El tema y el evento `pedido` los usa también el disparador de la base (RT-D2).
 * Todo lo que llega por el canal se valida con estos esquemas; lo que no cumple se ignora.
 */

export const REALTIME_TOPIC = 'pedidos';

export const REALTIME_EVENTS = { orderChange: 'pedido', signal: 'senal' } as const;

/** Una pestaña no puede volver a apurar el mismo pedido antes de este tiempo (Q3). */
export const APURAR_COOLDOWN_MS = 60_000;

/** Cuánto dura el resaltado "¡Apurar!" en la cocina, si el pedido no cambia antes. */
export const APURAR_HIGHLIGHT_MS = 120_000;

export const SCREENS = ['caja', 'cocina'] as const;
export type Screen = (typeof SCREENS)[number];

const orderNumberSchema = z.number().int().positive();

/** Cambio de un pedido, enviado por la base (RT-D2). Sin montos, pagos, cajero ni líneas. */
export const orderChangeSchema = z.strictObject({
  id: z.guid(),
  orderNumber: orderNumberSchema,
  businessDate: z.iso.date(),
  status: z.enum(ORDER_STATUSES),
  previousStatus: z.enum(ORDER_STATUSES).nullable(),
});
export type OrderChange = z.infer<typeof orderChangeSchema>;

export const CALL_REASONS = ['falta_producto', 'consulta', 'listo_recoger'] as const;
export type CallReason = (typeof CALL_REASONS)[number];

export const CALL_REASON_LABELS: Record<CallReason, string> = {
  falta_producto: 'Falta un producto',
  consulta: 'Consulta sobre el pedido',
  listo_recoger: 'Pedido listo para recoger',
};

const senderSchema = z.strictObject({
  name: z.string().max(120),
  screen: z.enum(SCREENS),
});

/** Señales efímeras entre pantallas (RT-D4): no cambian el pedido ni se guardan. */
export const orderSignalSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('apurar'),
    orderId: z.guid(),
    orderNumber: orderNumberSchema,
    from: senderSchema,
  }),
  z.strictObject({
    kind: z.literal('llamar'),
    orderId: z.guid(),
    orderNumber: orderNumberSchema,
    reason: z.enum(CALL_REASONS),
    from: senderSchema,
  }),
]);
export type OrderSignal = z.infer<typeof orderSignalSchema>;

/** Lo que registra cada pantalla en Presence (RT-D3). Realtime agrega `presence_ref`: se descarta. */
export const presenceSchema = z.object({
  screen: z.enum(SCREENS),
  name: z.string().max(120),
  role: z.enum(APP_ROLES),
  since: z.iso.datetime(),
});
export type ScreenPresence = z.infer<typeof presenceSchema>;
