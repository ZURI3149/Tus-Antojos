import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, closeSql, SEED_USERS, signedInClient, type Client } from './helpers.js';
import { paymentsFixtures } from './payments-fixtures.js';

const PERMISSION_DENIED = '42501';

const fx = paymentsFixtures('rls');
let mine: Client;
let admin: Client;
let cocina: Client;
let myId: string;
let mySession: string;
let otherSession: string;
let myOrder: string;
let otherOrder: string;

beforeAll(async () => {
  const me = await fx.cashier();
  const other = await fx.cashier();
  myId = me.id;
  mySession = (await fx.open(me.id, 1_000)).id;
  otherSession = (await fx.open(other.id, 2_000)).id;
  myOrder = (await fx.sale(me.id, 500)).id;
  otherOrder = (await fx.sale(other.id, 700)).id;

  mine = await me.client();
  admin = await signedInClient('admin');
  cocina = await signedInClient('cocina');
});

afterAll(async () => {
  await fx.cleanup();
  await closeSql();
});

const ids = (rows: { id?: string; order_id?: string; cash_session_id?: string }[] | null) =>
  (rows ?? []).map((r) => r.id ?? r.order_id ?? r.cash_session_id);

describe('lectura (PA-D9)', () => {
  it('el cajero ve solo sus turnos, sus pagos y sus totales', async () => {
    const sessions = await mine.from('cash_sessions').select('id');
    expect(sessions.error).toBeNull();
    expect(ids(sessions.data)).toEqual([mySession]);

    const payments = await mine.from('payments').select('order_id');
    expect(ids(payments.data)).toEqual([myOrder]);

    const totals = await mine
      .from('cash_session_totals')
      .select('cash_session_id, expected_cash_cents');
    expect(totals.data).toEqual([{ cash_session_id: mySession, expected_cash_cents: 1_500 }]);
  });

  it('la consulta del reader de la web trae el turno abierto con el nombre del cajero', async () => {
    // Igual que createSupabaseCashSessionsReader (apps/web/src/features/payments/reader.ts).
    const { data, error } = await mine
      .from('cash_sessions')
      .select('*, cashier:profiles!cash_sessions_cashier_id_fkey(full_name)')
      .eq('cashier_id', myId)
      .is('closed_at', null)
      .maybeSingle();
    expect(error).toBeNull();
    expect(data).toMatchObject({
      id: mySession,
      opening_cash_cents: 1_000,
      cashier: { full_name: expect.stringContaining('Cajero') },
    });
  });

  it('la consulta de pedidos de la web trae el pago (null para quien no lo puede ver)', async () => {
    // Igual que ORDER_SELECT de createSupabaseOrdersReader (apps/web/src/features/pos/reader.ts).
    const select =
      '*, order_items(*), cashier:profiles!orders_cashier_id_fkey(full_name), payment:payments(*)';
    const own = await mine.from('orders').select(select).eq('id', myOrder).single();
    expect(own.error).toBeNull();
    expect(own.data?.payment).toMatchObject({
      order_id: myOrder,
      method: 'efectivo',
      amount_cents: 500,
      cash_session_id: mySession,
    });

    const kitchen = await cocina.from('orders').select(select).eq('id', myOrder).single();
    expect(kitchen.error).toBeNull();
    expect(kitchen.data?.payment).toBeNull();
  });

  it('las consultas de /admin/turnos filtran por el turno del pago y por "sin turno"', async () => {
    // Igual que ORDER_WITH_PAYMENT_SELECT y SESSION_SELECT (apps/web/src/features/payments/reader.ts).
    const select =
      '*, order_items(*), cashier:profiles!orders_cashier_id_fkey(full_name), payment:payments!inner(*)';
    const inSession = await admin
      .from('orders')
      .select(select)
      .eq('payment.cash_session_id', mySession);
    expect(inSession.error).toBeNull();
    expect(inSession.data?.map((o) => o.id)).toEqual([myOrder]);

    const offline = await fx.sale(myId, 300, {
      offlineAt: new Date(Date.now() - 3_600_000 * 24 * 400).toISOString(),
    });
    const { data: offlineRow } = await admin
      .from('orders')
      .select('business_date')
      .eq('id', offline.id)
      .single();
    const business_date = offlineRow!.business_date;
    const without = await admin
      .from('orders')
      .select(select)
      .eq('business_date', business_date)
      .is('payment.cash_session_id', null);
    expect(without.error).toBeNull();
    expect(without.data?.map((o) => o.id)).toContain(offline.id);
    expect(without.data?.every((o) => o.payment?.cash_session_id === null)).toBe(true);

    const session = await admin
      .from('cash_sessions')
      .select(
        '*, cashier:profiles!cash_sessions_cashier_id_fkey(full_name), closer:profiles!cash_sessions_closed_by_fkey(full_name)',
      )
      .eq('id', mySession)
      .single();
    expect(session.error).toBeNull();
    expect(session.data).toMatchObject({
      closer: null,
      cashier: { full_name: expect.any(String) },
    });
  });

  it('cocina no ve turnos ni pagos', async () => {
    expect((await cocina.from('cash_sessions').select('id')).data).toEqual([]);
    expect((await cocina.from('payments').select('order_id')).data).toEqual([]);
    expect((await cocina.from('cash_session_totals').select('cash_session_id')).data).toEqual([]);
  });

  it('el admin ve todos los turnos y pagos', async () => {
    const sessions = await admin
      .from('cash_sessions')
      .select('id')
      .in('id', [mySession, otherSession]);
    expect(ids(sessions.data).sort()).toEqual([mySession, otherSession].sort());
    const payments = await admin
      .from('payments')
      .select('order_id')
      .in('order_id', [myOrder, otherOrder]);
    expect(payments.data).toHaveLength(2);
  });

  it('anon no puede leer', async () => {
    const anon = anonClient();
    const reads = {
      cash_sessions: anon.from('cash_sessions').select('id'),
      payments: anon.from('payments').select('order_id'),
      cash_session_totals: anon.from('cash_session_totals').select('cash_session_id'),
    };
    for (const [table, query] of Object.entries(reads)) {
      const { error } = await query;
      expect(error?.code, table).toBe(PERMISSION_DENIED);
    }
  });
});

describe('escritura: nadie escribe desde el cliente (PA-08)', () => {
  it.each(['cajero propio', 'admin'] as const)('%s no inserta ni actualiza', async (who) => {
    const client = who === 'admin' ? admin : mine;
    const ins = await client
      .from('cash_sessions')
      .insert({ cashier_id: myId, opening_cash_cents: 0 });
    expect(ins.error?.code).toBe(PERMISSION_DENIED);
    const upd = await client
      .from('cash_sessions')
      .update({ closing_note: 'x' })
      .eq('id', mySession);
    expect(upd.error?.code).toBe(PERMISSION_DENIED);
    const pay = await client.from('payments').update({ amount_cents: 1 }).eq('order_id', myOrder);
    expect(pay.error?.code).toBe(PERMISSION_DENIED);
  });

  it('nadie ejecuta las RPC desde el cliente', async () => {
    for (const client of [mine, admin, anonClient()]) {
      const open = await client.rpc('open_cash_session', {
        p_cashier_id: SEED_USERS.admin.id,
        p_opening_cash_cents: 0,
      });
      expect(open.error?.code).toBe(PERMISSION_DENIED);
      const close = await client.rpc('close_cash_session', {
        p_session_id: mySession,
        p_counted_cash_cents: 0,
        p_note: '',
        p_closed_by: SEED_USERS.admin.id,
      });
      expect(close.error?.code).toBe(PERMISSION_DENIED);
    }
  });
});
