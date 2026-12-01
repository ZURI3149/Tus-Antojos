import { SEED_USERS, serviceClient, sql } from './helpers.js';
import { ordersFixtures, resetOrderCounters } from './orders-fixtures.js';

/**
 * Datos para los reportes. Los pedidos se crean con `create_order` como si fueran
 * ventas offline de una fecha aislada del pasado: así `business_date` y el kardex
 * salen como en una venta real, y los totales del día son solo los de la prueba.
 */
export function reportsFixtures(label: string) {
  const fx = ordersFixtures(`rep-${label}`);
  const service = serviceClient();

  type Sale = { id: string; totalCents: number };

  /** Venta offline hecha en `at` (ISO con zona, p. ej. '2019-06-15T23:30:00-04:00'). */
  async function sale(
    at: string,
    items: { productId: string; quantity: number }[],
    method: 'efectivo' | 'qr' = 'efectivo',
  ): Promise<Sale> {
    const { data, error } = await service.rpc('create_order', {
      p_client_order_id: crypto.randomUUID(),
      p_items: items,
      p_payment_method: method,
      p_cashier_id: SEED_USERS.cajero.id,
      p_created_offline_at: at,
    });
    if (error) throw new Error(`create_order falló: ${error.message}`);
    return data as Sale;
  }

  async function cancel(orderId: string): Promise<void> {
    const { error } = await service.rpc('cancel_order', {
      p_order_id: orderId,
      p_reason: 'Prueba de reportes',
      p_user_id: SEED_USERS.admin.id,
    });
    if (error) throw new Error(`cancel_order falló: ${error.message}`);
  }

  /** Promoción en porcentaje vigente solo entre `from` y `to`. */
  async function promotionBetween(
    productId: string,
    percent: number,
    from: string,
    to: string,
  ): Promise<void> {
    const [row] = await sql<{ id: string }>(
      `insert into public.promotions (name, kind, value, starts_at, ends_at, is_active)
       values ($1, 'porcentaje', $2, $3, $4, true) returning id`,
      [fx.name('promo'), percent, from, to],
    );
    await sql(`insert into public.promotion_products (promotion_id, product_id) values ($1, $2)`, [
      row!.id,
      productId,
    ]);
  }

  const wastedIngredients: string[] = [];

  async function waste(ingredientId: string, quantity: number): Promise<void> {
    wastedIngredients.push(ingredientId);
    const { error } = await service.rpc('record_waste', {
      p_ingredient_id: ingredientId,
      p_quantity: quantity,
      p_reason: 'Prueba de reportes',
      p_user_id: SEED_USERS.admin.id,
    });
    if (error) throw new Error(`record_waste falló: ${error.message}`);
  }

  /** Borra los pedidos de esas fechas (restos de una corrida anterior que se cortó). */
  async function clearDays(days: string[]): Promise<void> {
    const rows = await sql<{ id: string }>(
      `select id from public.orders where business_date = any($1::date[])`,
      [days],
    );
    const ids = rows.map((r) => r.id);
    if (ids.length > 0) {
      await sql(`delete from public.inventory_movements where order_id = any($1)`, [ids]);
      await sql(`delete from public.order_events where order_id = any($1)`, [ids]);
      await sql(`delete from public.order_items where order_id = any($1)`, [ids]);
      await sql(`delete from public.payments where order_id = any($1)`, [ids]);
      await sql(`delete from public.orders where id = any($1)`, [ids]);
    }
    await resetOrderCounters();
  }

  async function cleanup(): Promise<void> {
    // Las mermas no tienen pedido: `fx.cleanup` no las borra y bloquearían el insumo.
    await sql(
      `delete from public.inventory_movements where type = 'merma' and ingredient_id = any($1)`,
      [wastedIngredients],
    );
    await fx.cleanup();
  }

  return { ...fx, sale, cancel, promotionBetween, waste, clearDays, cleanup };
}
