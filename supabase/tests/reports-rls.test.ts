import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { anonClient, closeSql, SEED_USERS, signedInClient, sql, type Client } from './helpers.js';

const PERMISSION_DENIED = '42501';

const RANGE = { p_from: '2019-01-01', p_to: '2019-01-31' };

/** Cada reporte con los argumentos de un rango válido. */
const REPORTS = [
  ['report_sales_by_day', RANGE],
  ['report_sales_by_product', RANGE],
  ['report_ingredient_consumption', RANGE],
  ['report_inventory_value', {}],
  ['report_sales_by_payment_method', RANGE],
  ['report_cash_sessions', RANGE],
  ['report_unassigned_sales', RANGE],
  ['report_order_lines', { ...RANGE, p_after_order_id: null, p_after_line_no: null, p_limit: 10 }],
  ['report_order_lines_count', RANGE],
] as const;

const clients = {} as Record<'anon' | 'cajero' | 'cocina' | 'admin', Client>;

beforeAll(async () => {
  clients.anon = anonClient();
  clients.cajero = await signedInClient('cajero');
  clients.cocina = await signedInClient('cocina');
  clients.admin = await signedInClient('admin');
});

afterAll(async () => {
  await closeSql();
});

describe.each(REPORTS)('%s', (fn, args) => {
  it('el admin la ejecuta', async () => {
    const { error } = await clients.admin.rpc(fn, args as never);
    expect(error).toBeNull();
  });

  it.each(['cajero', 'cocina'] as const)('%s recibe REPORT_FORBIDDEN', async (role) => {
    const { data, error } = await clients[role].rpc(fn, args as never);
    expect(data).toBeNull();
    expect(error?.message).toBe('REPORT_FORBIDDEN');
  });

  it('anon no puede ejecutarla', async () => {
    const { error } = await clients.anon.rpc(fn, args as never);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe('las funciones de reportes no escriben', () => {
  it('son stable/immutable y security invoker', async () => {
    const rows = await sql<{ proname: string; provolatile: string; prosecdef: boolean }>(
      `select p.proname, p.provolatile, p.prosecdef
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where (n.nspname = 'public' and p.proname like 'report\\_%')
          or (n.nspname = 'private' and p.proname in
              ('assert_report_access', 'assert_report_range', 'business_day_start'))`,
    );
    expect(rows.map((r) => r.proname).sort()).toEqual(
      [
        'assert_report_access',
        'assert_report_range',
        'business_day_start',
        ...REPORTS.map(([fn]) => fn),
      ].sort(),
    );
    for (const row of rows) {
      expect(row.provolatile, row.proname).not.toBe('v');
      expect(row.prosecdef, row.proname).toBe(false);
    }
  });

  it('corren como admin dentro de una transacción de solo lectura', async () => {
    const client = new pg.Client({ connectionString: inject('dbTestEnv').dbUrl });
    await client.connect();
    try {
      await client.query('begin read only');
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: SEED_USERS.admin.id, role: 'authenticated' }),
      ]);
      await client.query('set local role authenticated');
      await client.query(`select * from public.report_sales_by_day('2019-01-01', '2019-12-31')`);
      await client.query(
        `select * from public.report_sales_by_product('2019-01-01', '2019-12-31')`,
      );
      await client.query(
        `select * from public.report_ingredient_consumption('2019-01-01', '2019-12-31')`,
      );
      const value = await client.query(`select * from public.report_inventory_value()`);
      expect(value.rowCount).toBeGreaterThan(0);
    } finally {
      await client.query('rollback');
      await client.end();
    }
  });
});
