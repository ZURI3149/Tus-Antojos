import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeSql, signedInClient, sql, type Client } from './helpers.js';
import { reportsFixtures } from './reports-fixtures.js';

/**
 * Totales calculados a mano sobre ventas fabricadas en días aislados del pasado
 * (2019-06-15 y 2019-06-16, hora de Bolivia, −04:00).
 *
 * Producto A: Bs 10,00, receta 2 × insumo X.
 * Producto B: Bs 25,00, receta 1 × X + 3 × Y, con 20 % de descuento solo el 15/06.
 * Costo promedio de X e Y: 10 centavos por unidad base.
 *
 *   p1  15/06 10:00  A×2 + B×1  efectivo   subtotal 4500  desc 500  total 4000
 *   p2  15/06 23:30  A×1        qr         subtotal 1000  desc   0  total 1000   (en UTC ya es 16/06)
 *   p3  15/06 12:00  B×2        efectivo   subtotal 5000  desc 1000 total 4000   → anulado
 *   p4  16/06 00:30  A×3        efectivo   subtotal 3000  desc   0  total 3000
 */
const DAY_1 = '2019-06-15';
const DAY_2 = '2019-06-16';

const fx = reportsFixtures('rules');
let admin: Client;
let productA: string;
let productB: string;
let ingX: string;
let ingY: string;

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
}

beforeAll(async () => {
  admin = await signedInClient('admin');
  await fx.clearDays([DAY_1, DAY_2]);

  const cat = await fx.category();
  ingX = await fx.ingredient(1000);
  ingY = await fx.ingredient(1000);
  productA = (
    await fx.product(cat, { priceCents: 1000, recipe: [{ ingredientId: ingX, quantity: 2 }] })
  ).id;
  productB = (
    await fx.product(cat, {
      priceCents: 2500,
      recipe: [
        { ingredientId: ingX, quantity: 1 },
        { ingredientId: ingY, quantity: 3 },
      ],
    })
  ).id;
  await fx.promotionBetween(productB, 20, `${DAY_1}T00:00:00-04:00`, `${DAY_2}T00:00:00-04:00`);

  await fx.sale(`${DAY_1}T10:00:00-04:00`, [
    { productId: productA, quantity: 2 },
    { productId: productB, quantity: 1 },
  ]);
  await fx.sale(`${DAY_1}T23:30:00-04:00`, [{ productId: productA, quantity: 1 }], 'qr');
  const p3 = await fx.sale(`${DAY_1}T12:00:00-04:00`, [{ productId: productB, quantity: 2 }]);
  await fx.cancel(p3.id);
  await fx.sale(`${DAY_2}T00:30:00-04:00`, [{ productId: productA, quantity: 3 }]);

  await fx.waste(ingY, 4);
});

afterAll(async () => {
  await fx.cleanup();
  await fx.clearDays([DAY_1, DAY_2]);
  await closeSql();
});

describe('report_sales_by_day', () => {
  it('suma los pedidos no anulados por día de Bolivia y deja los anulados aparte', async () => {
    const { data, error } = await admin.rpc('report_sales_by_day', { p_from: DAY_1, p_to: DAY_2 });
    expect(error).toBeNull();
    expect(data).toEqual([
      {
        day: DAY_1,
        orders_count: 2,
        subtotal_cents: 5500,
        discount_cents: 500,
        total_cents: 5000,
        avg_ticket_cents: 2500,
        cancelled_count: 1,
        cancelled_total_cents: 4000,
      },
      {
        day: DAY_2,
        orders_count: 1,
        subtotal_cents: 3000,
        discount_cents: 0,
        total_cents: 3000,
        avg_ticket_cents: 3000,
        cancelled_count: 0,
        cancelled_total_cents: 0,
      },
    ]);
  });

  it('un pedido de las 23:30 cae en su día aunque en UTC ya sea el siguiente', async () => {
    const { data } = await admin.rpc('report_sales_by_day', { p_from: DAY_2, p_to: DAY_2 });
    expect(data).toHaveLength(1);
    expect(data?.[0]).toMatchObject({ day: DAY_2, orders_count: 1, total_cents: 3000 });
  });

  it('devuelve vacío si no hubo ventas', async () => {
    const { data, error } = await admin.rpc('report_sales_by_day', {
      p_from: '2019-06-10',
      p_to: '2019-06-14',
    });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});

describe('report_sales_by_product', () => {
  it('suma unidades, subtotal, descuento y total sin los anulados, del más vendido al menos', async () => {
    const { data, error } = await admin.rpc('report_sales_by_product', {
      p_from: DAY_1,
      p_to: DAY_2,
    });
    expect(error).toBeNull();
    expect(data).toEqual([
      {
        product_id: productA,
        product_name: expect.stringContaining('prod'),
        units: 6,
        subtotal_cents: 6000,
        discount_cents: 0,
        total_cents: 6000,
      },
      {
        product_id: productB,
        product_name: expect.stringContaining('prod'),
        units: 1,
        subtotal_cents: 2500,
        discount_cents: 500,
        total_cents: 2000,
      },
    ]);
  });

  it('cuadra con las ventas por día del mismo rango', async () => {
    const [byDay, byProduct] = await Promise.all([
      admin.rpc('report_sales_by_day', { p_from: DAY_1, p_to: DAY_2 }),
      admin.rpc('report_sales_by_product', { p_from: DAY_1, p_to: DAY_2 }),
    ]);
    const sum = (rows: { total_cents: number }[] | null) =>
      (rows ?? []).reduce((acc, r) => acc + r.total_cents, 0);
    expect(sum(byProduct.data)).toBe(sum(byDay.data));
  });
});

describe('report_ingredient_consumption', () => {
  it('fecha el consumo por el día del pedido y descuenta las anulaciones', async () => {
    // Los movimientos se registraron hoy (venta "sincronizada" hoy), pero cuentan en 2019.
    // X: A 6×2 + B 1×1 = 13 · Y: B 1×3 = 3 (el pedido anulado suma 0).
    const { data, error } = await admin.rpc('report_ingredient_consumption', {
      p_from: DAY_1,
      p_to: DAY_2,
    });
    expect(error).toBeNull();
    const mine = (data ?? []).filter((r) => r.ingredient_id === ingX || r.ingredient_id === ingY);
    expect(mine).toEqual([
      expect.objectContaining({
        ingredient_id: ingX,
        unit: 'unidad',
        consumed_quantity: 13,
        consumed_cost_cents: 130,
        waste_quantity: 0,
        waste_cost_cents: 0,
      }),
      expect.objectContaining({
        ingredient_id: ingY,
        consumed_quantity: 3,
        consumed_cost_cents: 30,
        waste_quantity: 0,
        waste_cost_cents: 0,
      }),
    ]);
  });

  it('pone las mermas en su propia columna, en el día en que se registraron', async () => {
    const { data, error } = await admin.rpc('report_ingredient_consumption', {
      p_from: today(),
      p_to: today(),
    });
    expect(error).toBeNull();
    expect(data?.find((r) => r.ingredient_id === ingX)).toBeUndefined();
    expect(data?.find((r) => r.ingredient_id === ingY)).toMatchObject({
      consumed_quantity: 0,
      consumed_cost_cents: 0,
      waste_quantity: 4,
      waste_cost_cents: 40,
    });
  });
});

describe('report_inventory_value', () => {
  it('valora el stock al costo promedio y marca los insumos bajo su mínimo', async () => {
    const low = await fx.ingredient(50);
    await sql(`update public.inventory_stock set min_quantity = 100 where ingredient_id = $1`, [
      low,
    ]);
    const negative = await fx.ingredient(0);
    await sql(
      `update public.inventory_stock set quantity = -5, avg_unit_cost = 10, min_quantity = 1
       where ingredient_id = $1`,
      [negative],
    );

    const { data, error } = await admin.rpc('report_inventory_value');
    expect(error).toBeNull();
    const byId = new Map((data ?? []).map((r) => [r.ingredient_id, r]));

    expect(byId.get(low)).toMatchObject({
      stock: 50,
      avg_unit_cost: '10.000000',
      value_cents: 500,
      min_quantity: 100,
      below_min: true,
    });
    expect(byId.get(negative)).toMatchObject({ stock: -5, value_cents: 0, below_min: true });
    // X: 1000 − 13 − 2 (venta anulada) + 2 (anulación) = 987 → 9870 centavos, sin mínimo.
    expect(byId.get(ingX)).toMatchObject({ stock: 987, value_cents: 9870, below_min: false });
  });
});

describe('rango de fechas', () => {
  it.each([
    ['desde posterior a hasta', DAY_2, DAY_1],
    ['367 días', '2019-01-01', '2020-01-02'],
  ])('rechaza %s con INVALID_DATE_RANGE', async (_case, from, to) => {
    const { error } = await admin.rpc('report_sales_by_day', { p_from: from, p_to: to });
    expect(error?.message).toBe('INVALID_DATE_RANGE');
  });

  it('acepta 366 días', async () => {
    const { error } = await admin.rpc('report_sales_by_product', {
      p_from: '2020-01-01',
      p_to: '2020-12-31',
    });
    expect(error).toBeNull();
  });
});
