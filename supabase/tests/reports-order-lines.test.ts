import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeSql, SEED_USERS, signedInClient, sql, type Client } from './helpers.js';
import { reportsFixtures } from './reports-fixtures.js';

/**
 * SPEC-reports-worker RW-01, RW-02: detalle por línea de pedido, paginado por clave.
 *
 * Ventas fabricadas en días aislados (2017-05-20 y 2017-05-21, hora de Bolivia):
 *   p1  20/05 10:00  A×2 + B×1  efectivo   (B con 20 % de descuento ese día)
 *   p2  20/05 12:00  B×2        qr         → anulado
 *   p3  21/05 09:00  A×1 + A×3 + B×1  efectivo   (tres líneas)
 *   más 7 pedidos de A×1 el 21/05, para que haya varias páginas.
 */
const DAY_1 = '2017-05-20';
const DAY_2 = '2017-05-21';
const RANGE = { p_from: DAY_1, p_to: DAY_2 };

type Line = {
  business_date: string;
  order_id: string;
  order_number: number;
  created_at: string;
  status: string;
  cancel_reason: string | null;
  payment_method: string;
  cashier_name: string | null;
  created_offline: boolean;
  line_no: number;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  unit_discount_cents: number;
  promotion_name: string | null;
  line_total_cents: number;
  order_total_cents: number;
};

const fx = reportsFixtures('lines');
let admin: Client;
let productA: { id: string; name: string };
let productB: { id: string; name: string };
let p1: string;
let p2: string;
let totalLines: number;
let cashierName: string;

async function page(
  client: Client,
  after: { order_id: string; line_no: number } | null,
  limit: number,
  range = RANGE,
) {
  return client.rpc('report_order_lines', {
    ...range,
    p_after_order_id: after?.order_id ?? null,
    p_after_line_no: after?.line_no ?? null,
    p_limit: limit,
  } as never);
}

/** Recorre todas las páginas de tamaño `limit`. */
async function walk(limit: number): Promise<Line[]> {
  const all: Line[] = [];
  let after: Line | null = null;
  for (let i = 0; i < 1000; i++) {
    const { data, error } = await page(admin, after, limit);
    if (error) throw new Error(error.message);
    const rows = data as Line[];
    all.push(...rows);
    if (rows.length < limit) return all;
    after = rows[rows.length - 1]!;
  }
  throw new Error('demasiadas páginas');
}

beforeAll(async () => {
  admin = await signedInClient('admin');
  await fx.clearDays([DAY_1, DAY_2]);
  const cat = await fx.category();
  const ing = await fx.ingredient(1000);
  const named = async (priceCents: number) => {
    const { id } = await fx.product(cat, {
      priceCents,
      recipe: [{ ingredientId: ing, quantity: 1 }],
    });
    const [row] = await sql<{ name: string }>(`select name from public.products where id = $1`, [
      id,
    ]);
    return { id, name: row!.name };
  };
  productA = await named(1000);
  productB = await named(2500);
  const [cashier] = await sql<{ full_name: string }>(
    `select full_name from public.profiles where id = $1`,
    [SEED_USERS.cajero.id],
  );
  cashierName = cashier!.full_name;
  await fx.promotionBetween(productB.id, 20, `${DAY_1}T00:00:00-04:00`, `${DAY_2}T00:00:00-04:00`);

  p1 = (
    await fx.sale(`${DAY_1}T10:00:00-04:00`, [
      { productId: productA.id, quantity: 2 },
      { productId: productB.id, quantity: 1 },
    ])
  ).id;
  p2 = (await fx.sale(`${DAY_1}T12:00:00-04:00`, [{ productId: productB.id, quantity: 2 }], 'qr'))
    .id;
  await fx.cancel(p2);
  await fx.sale(`${DAY_2}T09:00:00-04:00`, [
    { productId: productA.id, quantity: 1 },
    { productId: productA.id, quantity: 3 },
    { productId: productB.id, quantity: 1 },
  ]);
  for (let i = 0; i < 7; i++) {
    await fx.sale(`${DAY_2}T1${i}:00:00-04:00`, [{ productId: productA.id, quantity: 1 }]);
  }
  const [count] = await sql<{ n: number }>(
    `select count(*)::int n from public.order_items i join public.orders o on o.id = i.order_id
     where o.business_date between $1 and $2`,
    [DAY_1, DAY_2],
  );
  totalLines = count!.n;
});

afterAll(async () => {
  await fx.cleanup();
  await fx.clearDays([DAY_1, DAY_2]);
  await closeSql();
});

describe('report_order_lines: contenido (RW-D5)', () => {
  it('trae una fila por línea, con los anulados', async () => {
    const lines = await walk(1_000);
    expect(lines).toHaveLength(totalLines);
    expect(totalLines).toBe(2 + 1 + 3 + 7);
  });

  it('cada línea trae los datos del pedido y de la línea', async () => {
    const lines = await walk(1_000);
    const first = lines.filter((l) => l.order_id === p1).sort((a, b) => a.line_no - b.line_no);
    expect(first).toHaveLength(2);
    expect(first[0]).toMatchObject({
      business_date: DAY_1,
      status: 'pendiente',
      cancel_reason: null,
      payment_method: 'efectivo',
      cashier_name: cashierName,
      created_offline: true,
      line_no: 1,
      product_name: productA.name,
      quantity: 2,
      unit_price_cents: 1000,
      unit_discount_cents: 0,
      promotion_name: null,
      line_total_cents: 2000,
      order_total_cents: 4000,
    });
    expect(new Date(first[0]!.created_at).toISOString()).toBe('2017-05-20T14:00:00.000Z');
    expect(first[1]).toMatchObject({
      product_name: productB.name,
      unit_price_cents: 2500,
      unit_discount_cents: 500,
      line_total_cents: 2000,
    });
    expect(first[1]!.promotion_name).toEqual(expect.any(String));
  });

  it('el pedido anulado sale con su estado y su motivo', async () => {
    const lines = await walk(1_000);
    expect(lines.find((l) => l.order_id === p2)).toMatchObject({
      status: 'anulado',
      cancel_reason: 'Prueba de reportes',
      payment_method: 'qr',
    });
  });

  it('fuera del rango no trae nada', async () => {
    const { data, error } = await page(admin, null, 100, {
      p_from: '2017-05-22',
      p_to: '2017-05-22',
    });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});

describe('report_order_lines: paginación por clave (RW-01)', () => {
  it.each([1, 7, 1_000])('por páginas de %i da las mismas filas, sin repetidos', async (limit) => {
    const all = await walk(1_000);
    const paged = await walk(limit);
    expect(paged).toEqual(all);
    const keys = new Set(paged.map((l) => `${l.order_id}:${l.line_no}`));
    expect(keys.size).toBe(totalLines);
  });

  it('va ordenado por (pedido, línea)', async () => {
    const lines = await walk(1_000);
    const keys = lines.map((l) => [l.order_id, l.line_no] as const);
    const sorted = [...keys].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
    expect(keys).toEqual(sorted);
  });

  it('report_order_lines_count coincide', async () => {
    const { data, error } = await admin.rpc('report_order_lines_count', RANGE as never);
    expect(error).toBeNull();
    expect(Number(data)).toBe(totalLines);
  });
});

describe('report_order_lines: guardas (RW-02)', () => {
  it.each([0, 1_001, -1])('p_limit %i → INVALID_PAGE_SIZE', async (limit) => {
    const { error } = await page(admin, null, limit);
    expect(error?.message).toBe('INVALID_PAGE_SIZE');
  });

  it('un cursor a medias → INVALID_PAGE_CURSOR', async () => {
    const { error } = await admin.rpc('report_order_lines', {
      ...RANGE,
      p_after_order_id: p1,
      p_after_line_no: null,
      p_limit: 10,
    } as never);
    expect(error?.message).toBe('INVALID_PAGE_CURSOR');
  });

  it.each([
    ['al revés', { p_from: DAY_2, p_to: DAY_1 }],
    ['de más de 366 días', { p_from: '2016-01-01', p_to: '2017-01-01' }],
  ])('rango %s → INVALID_DATE_RANGE', async (_, range) => {
    const { error } = await page(admin, null, 10, range);
    expect(error?.message).toBe('INVALID_DATE_RANGE');
    const count = await admin.rpc('report_order_lines_count', range as never);
    expect(count.error?.message).toBe('INVALID_DATE_RANGE');
  });
});
