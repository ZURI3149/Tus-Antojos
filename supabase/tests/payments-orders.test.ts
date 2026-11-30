import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeSql, sql } from './helpers.js';
import { ordersFixtures } from './orders-fixtures.js';
import { paymentsFixtures, type OrderPayment } from './payments-fixtures.js';

const fx = paymentsFixtures('orders');
const ofx = ordersFixtures('pay-orders-extra');
let productId: string; // Bs 30,00

beforeAll(async () => {
  productId = (await ofx.product(await ofx.category(), { priceCents: 3_000 })).id;
});

afterAll(async () => {
  await fx.cleanup();
  await ofx.cleanup();
  await closeSql();
});

type OrderJson = {
  id: string;
  totalCents: number;
  replayed: boolean;
  payment: OrderPayment | null;
};

function createOrder(args: Record<string, unknown>) {
  return fx.service.rpc('create_order', {
    p_client_order_id: crypto.randomUUID(),
    p_items: [{ productId, quantity: 1 }],
    p_payment_method: 'efectivo',
    ...args,
  } as never);
}

async function countFor(clientOrderId: string) {
  const [row] = await sql<{ orders: number; payments: number; movements: number }>(
    `select
       (select count(*) from public.orders where client_order_id = $1)::int as orders,
       (select count(*) from public.payments p join public.orders o on o.id = p.order_id
         where o.client_order_id = $1)::int as payments,
       (select count(*) from public.inventory_movements m join public.orders o on o.id = m.order_id
         where o.client_order_id = $1)::int as movements`,
    [clientOrderId],
  );
  return row!;
}

describe('create_order con pago', () => {
  it('crea el pedido y su pago en efectivo con el cambio calculado en el servidor (PA-05)', async () => {
    const cashier = await fx.cashier();
    const session = await fx.open(cashier.id);
    const { data, error } = await createOrder({
      p_cashier_id: cashier.id,
      p_cash_received_cents: 5_000,
      p_require_open_session: true,
    });
    expect(error).toBeNull();
    expect((data as unknown as OrderJson).payment).toEqual({
      method: 'efectivo',
      amountCents: 3_000,
      cashReceivedCents: 5_000,
      changeCents: 2_000,
      shortfallCents: 0,
      qrReference: null,
      cashSessionId: session.id,
    });
  });

  it('en línea, un recibido menor al total real falla con el total y no deja nada (PA-05, CE-05)', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id);
    const clientOrderId = crypto.randomUUID();
    const { error } = await createOrder({
      p_client_order_id: clientOrderId,
      p_cashier_id: cashier.id,
      p_cash_received_cents: 2_999,
      p_require_open_session: true,
    });
    expect(error?.message).toBe('CASH_INSUFFICIENT');
    expect(error?.details).toBe('3000');
    expect(await countFor(clientOrderId)).toEqual({ orders: 0, payments: 0, movements: 0 });
  });

  it('si falla el núcleo (producto inactivo) no queda pedido, pago ni kardex (CE-05)', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id);
    const inactive = (await ofx.product(await ofx.category(), { active: false })).id;
    const clientOrderId = crypto.randomUUID();
    const { error } = await createOrder({
      p_client_order_id: clientOrderId,
      p_items: [
        { productId, quantity: 1 },
        { productId: inactive, quantity: 1 },
      ],
      p_cashier_id: cashier.id,
      p_cash_received_cents: 10_000,
      p_require_open_session: true,
    });
    expect(error?.message).toBe('PRODUCT_INACTIVE');
    expect(await countFor(clientOrderId)).toEqual({ orders: 0, payments: 0, movements: 0 });
  });

  it('offline, un recibido menor se acepta y guarda el faltante (PA-D7)', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id);
    const { data, error } = await createOrder({
      p_cashier_id: cashier.id,
      p_created_offline_at: new Date().toISOString(),
      p_cash_received_cents: 2_500,
    });
    expect(error).toBeNull();
    expect((data as unknown as OrderJson).payment).toMatchObject({
      cashReceivedCents: 2_500,
      changeCents: 0,
      shortfallCents: 500,
    });
  });

  it('QR en línea exige la referencia y la guarda sin espacios (PA-06)', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id);
    const base = { p_payment_method: 'qr', p_cashier_id: cashier.id, p_require_open_session: true };

    const missing = await createOrder({ ...base, p_qr_reference: '   ' });
    expect(missing.error?.message).toBe('QR_REFERENCE_REQUIRED');

    const ok = await createOrder({ ...base, p_qr_reference: '  BNB-778899 ' });
    expect(ok.error).toBeNull();
    expect((ok.data as unknown as OrderJson).payment).toMatchObject({
      method: 'qr',
      qrReference: 'BNB-778899',
      cashReceivedCents: null,
      changeCents: null,
    });
  });

  it('rechaza recibido en QR o referencia en efectivo (INVALID_PAYMENT_DETAILS)', async () => {
    const qrWithCash = await createOrder({
      p_payment_method: 'qr',
      p_qr_reference: 'ABCD',
      p_cash_received_cents: 3_000,
    });
    expect(qrWithCash.error?.message).toBe('INVALID_PAYMENT_DETAILS');
    const cashWithRef = await createOrder({ p_qr_reference: 'ABCD' });
    expect(cashWithRef.error?.message).toBe('INVALID_PAYMENT_DETAILS');
  });
});

describe('create_order y el turno (PA-01, PA-D8)', () => {
  it('en línea sin turno abierto falla con NO_OPEN_SESSION y no deja nada', async () => {
    const cashier = await fx.cashier();
    const clientOrderId = crypto.randomUUID();
    const { error } = await createOrder({
      p_client_order_id: clientOrderId,
      p_cashier_id: cashier.id,
      p_require_open_session: true,
    });
    expect(error?.message).toBe('NO_OPEN_SESSION');
    expect(await countFor(clientOrderId)).toEqual({ orders: 0, payments: 0, movements: 0 });
  });

  it('offline sin turno se acepta y queda "sin turno"', async () => {
    const cashier = await fx.cashier();
    const { data, error } = await createOrder({
      p_cashier_id: cashier.id,
      p_created_offline_at: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(error).toBeNull();
    expect((data as unknown as OrderJson).payment?.cashSessionId).toBeNull();
  });

  it('offline vendido antes de abrir el turno no entra en ese turno', async () => {
    const cashier = await fx.cashier();
    const before = new Date(Date.now() - 60_000).toISOString();
    await fx.open(cashier.id);
    const { data } = await createOrder({ p_cashier_id: cashier.id, p_created_offline_at: before });
    expect((data as unknown as OrderJson).payment?.cashSessionId).toBeNull();
  });
});

describe('idempotencia con pago (PA-09)', () => {
  it('un cuerpo v1 (sin recibido) se cobra por el total y reenviarlo da el mismo pedido', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id);
    const body = {
      p_client_order_id: crypto.randomUUID(),
      p_cashier_id: cashier.id,
      p_created_offline_at: new Date(Date.now() - 1_000).toISOString(),
    };
    const first = await createOrder(body);
    const again = await createOrder(body);
    expect(first.error).toBeNull();
    expect(again.error).toBeNull();
    const a = first.data as unknown as OrderJson;
    const b = again.data as unknown as OrderJson;
    expect(b).toMatchObject({ id: a.id, replayed: true });
    expect(a.payment).toMatchObject({
      cashReceivedCents: 3_000,
      changeCents: 0,
      shortfallCents: 0,
    });
    expect(await countFor(body.p_client_order_id)).toMatchObject({ orders: 1, payments: 1 });
  });

  it('reenviar con otro recibido es IDEMPOTENCY_KEY_REUSED; con el mismo, el mismo pedido', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id);
    const body = {
      p_client_order_id: crypto.randomUUID(),
      p_cashier_id: cashier.id,
      p_cash_received_cents: 5_000,
    };
    const first = await createOrder(body);
    expect(first.error).toBeNull();

    const same = await createOrder(body);
    expect((same.data as unknown as OrderJson).replayed).toBe(true);

    const other = await createOrder({ ...body, p_cash_received_cents: 10_000 });
    expect(other.error?.message).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('un reintento se responde aunque el turno ya se haya cerrado', async () => {
    const cashier = await fx.cashier();
    const session = await fx.open(cashier.id);
    const body = {
      p_client_order_id: crypto.randomUUID(),
      p_cashier_id: cashier.id,
      p_cash_received_cents: 3_000,
      p_require_open_session: true,
    };
    expect((await createOrder(body)).error).toBeNull();
    await fx.close(session.id, 13_000, cashier.id);
    const retry = await createOrder(body);
    expect(retry.error).toBeNull();
    expect((retry.data as unknown as OrderJson).replayed).toBe(true);
  });
});

describe('una sola create_order', () => {
  it('PostgREST ve una única función create_order y el núcleo no es público', async () => {
    const rows = await sql<{ nspname: string; proname: string }>(
      `select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.proname in ('create_order', 'create_order_core') order by 1, 2`,
    );
    expect(rows).toEqual([
      { nspname: 'private', proname: 'create_order_core' },
      { nspname: 'public', proname: 'create_order' },
    ]);
  });
});
