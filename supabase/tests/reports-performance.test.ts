import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeSql, SEED_USERS, signedInClient, sql, type Client } from './helpers.js';
import { reportsFixtures } from './reports-fixtures.js';

/**
 * RE-08: con 50 000 pedidos y 150 000 líneas en un año, cada reporte de ese año
 * responde en < 1 s contra Supabase local (por PostgREST, como la web).
 *
 * Los datos se insertan directo con `generate_series` (no por `create_order`, que
 * tardaría minutos) en 2015, un año que no usa ninguna otra prueba ni el seed, y
 * se borran al terminar. Cada pedido: 3 líneas, su pago (efectivo o QR, en el turno
 * del día) y un movimiento de kardex; uno de cada 20 está anulado. Más 365 turnos
 * cerrados, uno por día.
 */
const YEAR = { p_from: '2015-01-01', p_to: '2015-12-31' };
const ORDERS = 50_000;
const LIMIT_MS = 1_000;
const TAG = `perf-${crypto.randomUUID().slice(0, 8)}`;

const fx = reportsFixtures('perf');
let admin: Client;

async function cleanup(): Promise<void> {
  const orders = `select id from public.orders where request_hash = $1`;
  await sql(`delete from public.inventory_movements where order_id in (${orders})`, [TAG]);
  await sql(`delete from public.payments where order_id in (${orders})`, [TAG]);
  await sql(`delete from public.order_items where order_id in (${orders})`, [TAG]);
  await sql(`delete from public.orders where request_hash = $1`, [TAG]);
  await sql(`delete from public.cash_sessions where opening_note = $1`, [TAG]);
}

beforeAll(async () => {
  admin = await signedInClient('admin');
  const cat = await fx.category();
  const ingredient = await fx.ingredient(1_000);
  const products: string[] = [];
  for (let i = 0; i < 3; i++) {
    products.push(
      (
        await fx.product(cat, {
          priceCents: 1_000,
          recipe: [{ ingredientId: ingredient, quantity: 2 }],
        })
      ).id,
    );
  }
  const cashier = SEED_USERS.cajero.id;

  // 365 turnos cerrados, de 08:00 a 20:00 de cada día.
  await sql(
    `insert into public.cash_sessions (
       cashier_id, opened_at, opening_cash_cents, opening_note, closed_at, closed_by,
       counted_cash_cents, expected_cash_cents, summary)
     select $1,
       (d::timestamp at time zone 'America/La_Paz') + interval '8 hours', 10000, $2,
       (d::timestamp at time zone 'America/La_Paz') + interval '20 hours', $1,
       10000, 10000,
       '{"efectivo":{"count":0,"totalCents":0},"qr":{"count":0,"totalCents":0},"anulados":{"count":0,"totalCents":0},"shortfallCents":0}'::jsonb
     from generate_series('2015-01-01'::date, '2015-12-31'::date, interval '1 day') d`,
    [cashier, TAG],
  );

  await sql(
    `insert into public.orders (
       client_order_id, request_hash, business_date, order_number, status, payment_method,
       subtotal_cents, discount_cents, total_cents, cashier_id, created_at, updated_at)
     select gen_random_uuid(), $1, day, g,
       (case when g % 20 = 0 then 'anulado' else 'entregado' end)::public.order_status,
       (case when g % 3 = 0 then 'qr' else 'efectivo' end)::public.payment_method,
       3000, 0, 3000, $2, at, at
     from generate_series(1, $3::int) g,
       lateral (select '2015-01-01'::date + (g % 365) as day) d,
       lateral (select (d.day::timestamp at time zone 'America/La_Paz') + interval '12 hours' as at) t`,
    [TAG, cashier, ORDERS],
  );

  await sql(
    `insert into public.order_items (
       order_id, line_no, product_id, product_name, quantity, unit_price_cents, line_total_cents)
     select o.id, l, ($2::uuid[])[l], 'Producto ' || l, 1, 1000, 1000
     from public.orders o, generate_series(1, 3) l
     where o.request_hash = $1`,
    [TAG, products],
  );

  await sql(
    `insert into public.payments (
       order_id, cash_session_id, method, amount_cents, cash_received_cents, change_cents,
       qr_reference, created_at)
     select o.id, s.id, o.payment_method, o.total_cents,
       case when o.payment_method = 'efectivo' then o.total_cents end,
       case when o.payment_method = 'efectivo' then 0 end,
       case when o.payment_method = 'qr' then 'PERF-' || o.order_number end,
       o.created_at
     from public.orders o
     join public.cash_sessions s
       on s.opening_note = $1
      and o.created_at between s.opened_at and s.closed_at
     where o.request_hash = $1`,
    [TAG],
  );

  await sql(
    `insert into public.inventory_movements (
       ingredient_id, type, quantity, cost_cents, balance_quantity, balance_avg_unit_cost,
       order_id, reason, created_by, created_at)
     select $2, 'venta', -6, -60, 0, 10, o.id, 'Venta perf', $3, o.created_at
     from public.orders o
     where o.request_hash = $1`,
    [TAG, ingredient, cashier],
  );

  await sql(
    `analyze public.orders, public.order_items, public.payments, public.inventory_movements,
       public.cash_sessions`,
  );
}, 180_000);

afterAll(async () => {
  await cleanup();
  await fx.cleanup();
  await closeSql();
}, 120_000);

describe('RE-08: reportes de un año con 50 000 pedidos', () => {
  it('los datos sintéticos están completos', async () => {
    const [row] = await sql<{ orders: number; items: number; payments: number }>(
      `select
         (select count(*) from public.orders where request_hash = $1)::int as orders,
         (select count(*) from public.order_items i join public.orders o on o.id = i.order_id
           where o.request_hash = $1)::int as items,
         (select count(*) from public.payments p join public.orders o on o.id = p.order_id
           where o.request_hash = $1 and p.cash_session_id is not null)::int as payments`,
      [TAG],
    );
    expect(row).toEqual({ orders: ORDERS, items: ORDERS * 3, payments: ORDERS });
  });

  it.each([
    ['report_sales_by_day', YEAR],
    ['report_sales_by_product', YEAR],
    ['report_sales_by_payment_method', YEAR],
    ['report_ingredient_consumption', YEAR],
    ['report_cash_sessions', YEAR],
    ['report_unassigned_sales', YEAR],
    ['report_inventory_value', {}],
  ] as const)(`%s responde en < ${LIMIT_MS} ms`, async (fn, args) => {
    const started = performance.now();
    const { data, error } = await admin.rpc(fn, args as never);
    const elapsed = performance.now() - started;
    expect(error).toBeNull();
    expect(data).not.toBeNull();
    console.info(`${fn}: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(LIMIT_MS);
  });

  it('los totales del año cuadran (19/20 pedidos no anulados × Bs 30)', async () => {
    const { data } = await admin.rpc('report_sales_by_day', YEAR);
    const total = (data ?? []).reduce((acc, r) => acc + r.total_cents, 0);
    expect(total).toBe((ORDERS - ORDERS / 20) * 3_000);
  });
});

/**
 * SPEC-reports-worker RW-03: el detalle por línea se lee por páginas de 1 000 (el `max_rows`
 * de PostgREST). Cada página
 * (la primera, una del medio y la última) responde en < 200 ms y el conteo en < 300 ms;
 * recorrer el año completo da las 150 000 líneas.
 */
describe('RW-03: detalle por línea de un año (150 000 líneas)', () => {
  const PAGE = 1_000;
  const PAGE_LIMIT_MS = 200;
  const COUNT_LIMIT_MS = 300;
  type Cursor = { order_id: string; line_no: number } | null;

  async function timedPage(after: Cursor) {
    const started = performance.now();
    const { data, error } = await admin.rpc('report_order_lines', {
      ...YEAR,
      p_after_order_id: after?.order_id ?? null,
      p_after_line_no: after?.line_no ?? null,
      p_limit: PAGE,
    } as never);
    const elapsed = performance.now() - started;
    if (error) throw new Error(error.message);
    return { rows: data as { order_id: string; line_no: number }[], elapsed };
  }

  it(`report_order_lines_count responde en < ${COUNT_LIMIT_MS} ms`, async () => {
    const started = performance.now();
    const { data, error } = await admin.rpc('report_order_lines_count', YEAR);
    const elapsed = performance.now() - started;
    expect(error).toBeNull();
    expect(Number(data)).toBe(ORDERS * 3);
    console.info(`report_order_lines_count: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(COUNT_LIMIT_MS);
  });

  it(`todas las páginas de ${PAGE} responden en < ${PAGE_LIMIT_MS} ms y suman 150 000`, async () => {
    const times: number[] = [];
    let after: Cursor = null;
    let total = 0;
    for (;;) {
      const { rows, elapsed } = await timedPage(after);
      times.push(elapsed);
      total += rows.length;
      if (rows.length < PAGE) break;
      after = rows[rows.length - 1]!;
    }
    expect(total).toBe(ORDERS * 3);
    const middle = times[Math.floor(times.length / 2)]!;
    const last = times[times.length - 1]!;
    console.info(
      `report_order_lines (${times.length} páginas): primera ${times[0]!.toFixed(0)} ms, ` +
        `del medio ${middle.toFixed(0)} ms, última ${last.toFixed(0)} ms, ` +
        `máx. ${Math.max(...times).toFixed(0)} ms`,
    );
    expect(Math.max(times[0]!, middle, last)).toBeLessThan(PAGE_LIMIT_MS);
  }, 60_000);
});
