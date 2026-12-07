import { APP_ROLES } from '@tus-antojos/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  anonClient,
  closeSql,
  joinChannel,
  SEED_USERS,
  serviceClient,
  signedInClient,
  sql,
  waitUntil,
  type Client,
  type JoinResult,
  warmUpBroadcast,
} from './helpers.js';
import { ordersFixtures } from './orders-fixtures.js';

/**
 * SPEC-orders-realtime RT-01, RT-02: la base avisa cada cambio de pedido por Broadcast en
 * el canal privado `pedidos`, con un payload mínimo, y solo los roles de la app se unen.
 * Usa clientes de Realtime reales contra Supabase local (Node 22 trae WebSocket).
 */
const TOPIC = 'pedidos';

const fx = ordersFixtures('realtime');
let service: Client;
let productId: string;
const joined: JoinResult[] = [];

async function join(client: Client, opts: Parameters<typeof joinChannel>[2] = {}) {
  const result = await joinChannel(client, TOPIC, opts);
  joined.push(result);
  return result;
}

async function createOrder(): Promise<{ id: string; orderNumber: number; businessDate: string }> {
  const { data, error } = await service.rpc('create_order', {
    p_client_order_id: crypto.randomUUID(),
    p_items: [{ productId, quantity: 1 }],
    p_payment_method: 'efectivo',
    p_cashier_id: SEED_USERS.cajero.id,
  });
  if (error) throw new Error(error.message);
  const [row] = await sql<{ order_number: number; business_date: string }>(
    `select order_number, to_char(business_date, 'YYYY-MM-DD') business_date
     from public.orders where id = $1`,
    [(data as { id: string }).id],
  );
  return {
    id: (data as { id: string }).id,
    orderNumber: row!.order_number,
    businessDate: row!.business_date,
  };
}

const changesFor = (r: JoinResult, id: string) =>
  r.received.pedido!.filter((p) => (p as { id: string }).id === id);

beforeAll(async () => {
  service = serviceClient();
  productId = (await fx.product(await fx.category())).id;
  await warmUpBroadcast(TOPIC);
});

afterEach(async () => {
  for (const { channel } of joined.splice(0)) await channel.unsubscribe();
});

afterAll(async () => {
  await sql(`update public.profiles set is_active = true where id = $1`, [SEED_USERS.cocina.id]);
  await fx.cleanup();
  await closeSql();
});

describe('RT-01: cambios de pedidos por Broadcast desde la base', () => {
  it('crear, avanzar y anular envían `pedido` con el payload mínimo', async () => {
    const kitchen = await join(await signedInClient('cocina'), { events: ['pedido'] });
    expect(kitchen.status).toBe('SUBSCRIBED');

    const order = await createOrder();
    await waitUntil(() => changesFor(kitchen, order.id).length === 1);
    expect(changesFor(kitchen, order.id)[0]).toEqual({
      id: order.id,
      orderNumber: order.orderNumber,
      businessDate: order.businessDate,
      status: 'pendiente',
      previousStatus: null,
    });

    const advance = await service.rpc('advance_order_status', {
      p_order_id: order.id,
      p_to_status: 'en_preparacion',
      p_user_id: SEED_USERS.cocina.id,
    });
    expect(advance.error).toBeNull();
    const cancel = await service.rpc('cancel_order', {
      p_order_id: order.id,
      p_reason: 'Prueba de tiempo real',
      p_user_id: SEED_USERS.admin.id,
    });
    expect(cancel.error).toBeNull();

    await waitUntil(() => changesFor(kitchen, order.id).length === 3);
    expect(
      changesFor(kitchen, order.id).map((p) => [
        (p as { previousStatus: string }).previousStatus,
        (p as { status: string }).status,
      ]),
    ).toEqual([
      [null, 'pendiente'],
      ['pendiente', 'en_preparacion'],
      ['en_preparacion', 'anulado'],
    ]);
  });

  it('el payload no trae montos, pagos, cajero ni líneas', async () => {
    const admin = await join(await signedInClient('admin'), { events: ['pedido'] });
    const order = await createOrder();
    await waitUntil(() => changesFor(admin, order.id).length === 1);
    expect(Object.keys(changesFor(admin, order.id)[0] as object).sort()).toEqual([
      'businessDate',
      'id',
      'orderNumber',
      'previousStatus',
      'status',
    ]);
  });

  it('si create_order falla no se envía nada', async () => {
    const cashier = await join(await signedInClient('cajero'), { events: ['pedido'] });
    const before = cashier.received.pedido!.length;
    const { error } = await service.rpc('create_order', {
      p_client_order_id: crypto.randomUUID(),
      p_items: [{ productId: crypto.randomUUID(), quantity: 1 }],
      p_payment_method: 'efectivo',
    });
    expect(error).not.toBeNull();
    // Un pedido válido después: cuando llega, ya habría llegado uno del fallido.
    const order = await createOrder();
    await waitUntil(() => changesFor(cashier, order.id).length === 1);
    expect(cashier.received.pedido!.length - before).toBe(1);
  });

  it('`orders` ya no está en la publicación de postgres_changes', async () => {
    const rows = await sql(
      `select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'`,
    );
    expect(rows).toEqual([]);
  });
});

describe('RT-02: quién se une al canal `pedidos`', () => {
  it.each(APP_ROLES)('%s se une', async (role) => {
    expect((await join(await signedInClient(role))).status).toBe('SUBSCRIBED');
  });

  it('anon no se une', async () => {
    expect((await join(anonClient())).status).toBe('CHANNEL_ERROR');
  });

  it('un usuario desactivado no se une', async () => {
    const kitchen = await signedInClient('cocina');
    await sql(`update public.profiles set is_active = false where id = $1`, [SEED_USERS.cocina.id]);
    try {
      expect((await join(kitchen)).status).toBe('CHANNEL_ERROR');
    } finally {
      await sql(`update public.profiles set is_active = true where id = $1`, [
        SEED_USERS.cocina.id,
      ]);
    }
  });

  it('un usuario con rol no se une a otro tema privado', async () => {
    const other = await joinChannel(await signedInClient('admin'), 'otro-tema');
    joined.push(other);
    expect(other.status).toBe('CHANNEL_ERROR');
  });
});

describe('RT-02: Broadcast y presencia entre clientes', () => {
  it('lo que envía la caja lo recibe la cocina', async () => {
    const kitchen = await join(await signedInClient('cocina'), { events: ['senal'] });
    const cashier = await join(await signedInClient('cajero'));
    const signal = { kind: 'apurar', orderId: crypto.randomUUID(), orderNumber: 7 };
    const sent = await cashier.channel.send({ type: 'broadcast', event: 'senal', payload: signal });
    expect(sent).toBe('ok');
    await waitUntil(() => kitchen.received.senal!.length === 1);
    expect(kitchen.received.senal![0]).toEqual(signal);
  });

  it('la presencia de una pantalla la ve la otra', async () => {
    const kitchen = await join(await signedInClient('cocina'), { presenceKey: 'cocina-1' });
    const cashier = await join(await signedInClient('cajero'), { presenceKey: 'caja-1' });
    expect(await kitchen.channel.track({ screen: 'cocina', name: 'Cocina de Prueba' })).toBe('ok');
    await waitUntil(() => 'cocina-1' in cashier.channel.presenceState());
    expect(cashier.channel.presenceState()['cocina-1']![0]).toMatchObject({ screen: 'cocina' });
  });
});
