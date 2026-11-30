import {
  anonClient,
  SEED_PASSWORD,
  SEED_USERS,
  serviceClient,
  sql,
  type Client,
} from './helpers.js';
import { ordersFixtures } from './orders-fixtures.js';

export type OrderPayment = {
  method: 'efectivo' | 'qr';
  amountCents: number;
  cashReceivedCents: number | null;
  changeCents: number | null;
  shortfallCents: number;
  qrReference: string | null;
  cashSessionId: string | null;
};

export type SessionJson = {
  id: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  openingCashCents: number;
  closedAt: string | null;
  closedBy: string | null;
  countedCashCents: number | null;
  expectedCashCents: number | null;
  differenceCents: number | null;
  closingNote: string;
  summary: {
    efectivo: { count: number; totalCents: number };
    qr: { count: number; totalCents: number };
    anulados: { count: number; totalCents: number };
    postClose: { count: number; totalCents: number };
    shortfallCents: number;
  } | null;
};

/**
 * Cajeros propios de cada prueba (no se toca el turno del cajero del seed), con
 * sus turnos, pedidos y pagos. `cleanup()` lo borra todo.
 */
export function paymentsFixtures(label: string) {
  const orders = ordersFixtures(`pay-${label}`);
  const service = serviceClient();
  const tag = `pay-${label}-${crypto.randomUUID().slice(0, 8)}`;
  const cashierIds: string[] = [];
  let count = 0;

  async function cashier(): Promise<{ id: string; email: string; client: () => Promise<Client> }> {
    const email = `${tag}-${++count}@tusantojos.test`;
    const { data, error } = await service.auth.admin.createUser({
      email,
      password: SEED_PASSWORD,
      email_confirm: true,
      app_metadata: { role: 'cajero' },
      user_metadata: { full_name: `Cajero ${tag} ${count}` },
    });
    if (error) throw new Error(`No se pudo crear el cajero: ${error.message}`);
    cashierIds.push(data.user.id);
    return {
      id: data.user.id,
      email,
      async client() {
        const c = anonClient();
        const res = await c.auth.signInWithPassword({ email, password: SEED_PASSWORD });
        if (res.error) throw new Error(`No se pudo iniciar sesión: ${res.error.message}`);
        return c;
      },
    };
  }

  async function open(cashierId: string, openingCashCents = 10_000): Promise<SessionJson> {
    const { data, error } = await service.rpc('open_cash_session', {
      p_cashier_id: cashierId,
      p_opening_cash_cents: openingCashCents,
      p_note: '',
    });
    if (error) throw new Error(`open_cash_session falló: ${error.message}`);
    return data as unknown as SessionJson;
  }

  function close(
    sessionId: string,
    countedCashCents: number,
    closedBy: string,
    opts: { note?: string; onlyCashier?: string } = {},
  ) {
    return service.rpc('close_cash_session', {
      p_session_id: sessionId,
      p_counted_cash_cents: countedCashCents,
      p_note: opts.note ?? '',
      p_closed_by: closedBy,
      ...(opts.onlyCashier ? { p_only_cashier: opts.onlyCashier } : {}),
    });
  }

  let product: string | undefined;

  /**
   * Venta de `totalCents` (producto de Bs 1,00 × N) por `create_order`, que crea el
   * pago y lo vincula al turno. Un faltante solo se acepta offline: con
   * `shortfallCents` la venta se hace offline "ahora" (queda en el turno abierto).
   */
  async function sale(
    cashierId: string,
    totalCents: number,
    opts: {
      method?: 'efectivo' | 'qr';
      shortfallCents?: number;
      cancelled?: boolean;
      offlineAt?: string;
      requireOpenSession?: boolean;
    } = {},
  ): Promise<{ id: string; payment: OrderPayment | null }> {
    product ??= (await orders.product(await orders.category(), { priceCents: 100 })).id;
    const method = opts.method ?? 'efectivo';
    const shortfall = opts.shortfallCents ?? 0;
    const offlineAt = opts.offlineAt ?? (shortfall > 0 ? new Date().toISOString() : undefined);
    const { data, error } = await service.rpc('create_order', {
      p_client_order_id: crypto.randomUUID(),
      p_items: [{ productId: product, quantity: totalCents / 100 }],
      p_payment_method: method,
      p_cashier_id: cashierId,
      ...(offlineAt ? { p_created_offline_at: offlineAt } : {}),
      ...(method === 'efectivo'
        ? { p_cash_received_cents: totalCents - shortfall }
        : { p_qr_reference: 'REF-1234' }),
      ...(opts.requireOpenSession ? { p_require_open_session: true } : {}),
    });
    if (error) throw new Error(`create_order falló: ${error.message}`);
    const order = data as unknown as { id: string; payment: OrderPayment | null };
    if (opts.cancelled) {
      const res = await service.rpc('cancel_order', {
        p_order_id: order.id,
        p_reason: 'Prueba de turnos',
        p_user_id: SEED_USERS.admin.id,
      });
      if (res.error) throw new Error(`cancel_order falló: ${res.error.message}`);
    }
    return order;
  }

  async function cleanup(): Promise<void> {
    if (cashierIds.length > 0) {
      await sql(
        `delete from public.payments
         where order_id in (select id from public.orders where cashier_id = any($1))`,
        [cashierIds],
      );
      await sql(`delete from public.cash_sessions where cashier_id = any($1)`, [cashierIds]);
    }
    await orders.cleanup();
    for (const id of cashierIds) await service.auth.admin.deleteUser(id);
  }

  return { cashier, open, close, sale, cleanup, service };
}
