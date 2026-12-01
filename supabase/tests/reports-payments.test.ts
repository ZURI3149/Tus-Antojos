import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeSql, SEED_USERS, signedInClient, type Client } from './helpers.js';
import { paymentsFixtures } from './payments-fixtures.js';
import { reportsFixtures } from './reports-fixtures.js';

/**
 * Reportes que leen pagos y turnos (SPEC-reports R6). Las ventas por método se
 * fabrican offline en un día aislado (2018-03-10, sin turno); los cierres, hoy.
 */
const DAY = '2018-03-10';

const pay = paymentsFixtures('reports');
const rep = reportsFixtures('pay');
let admin: Client;

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
}

beforeAll(async () => {
  admin = await signedInClient('admin');
  await rep.clearDays([DAY]);
});

afterAll(async () => {
  await pay.cleanup();
  await rep.clearDays([DAY]);
  await rep.cleanup();
  await closeSql();
});

describe('report_sales_by_payment_method y report_unassigned_sales', () => {
  beforeAll(async () => {
    const cashier = await pay.cashier();
    const at = (h: number) => `${DAY}T${String(h).padStart(2, '0')}:00:00-04:00`;
    await pay.sale(cashier.id, 2_000, { offlineAt: at(10) });
    await pay.sale(cashier.id, 3_000, { offlineAt: at(11), shortfallCents: 500 });
    await pay.sale(cashier.id, 1_500, { offlineAt: at(12), method: 'qr' });
    await pay.sale(cashier.id, 1_000, { offlineAt: at(13), cancelled: true });
  });

  it('suma por método sin los anulados, que van aparte junto con los faltantes', async () => {
    const { data, error } = await admin.rpc('report_sales_by_payment_method', {
      p_from: DAY,
      p_to: DAY,
    });
    expect(error).toBeNull();
    expect(data).toEqual([
      {
        method: 'efectivo',
        orders_count: 2,
        total_cents: 5_000,
        cancelled_count: 1,
        cancelled_total_cents: 1_000,
        shortfall_cents: 500,
      },
      {
        method: 'qr',
        orders_count: 1,
        total_cents: 1_500,
        cancelled_count: 0,
        cancelled_total_cents: 0,
        shortfall_cents: 0,
      },
    ]);
  });

  it('cuadra con las ventas por día del mismo rango (RE-01)', async () => {
    const [byMethod, byDay] = await Promise.all([
      admin.rpc('report_sales_by_payment_method', { p_from: DAY, p_to: DAY }),
      admin.rpc('report_sales_by_day', { p_from: DAY, p_to: DAY }),
    ]);
    const sum = (rows: { total_cents: number }[] | null) =>
      (rows ?? []).reduce((acc, r) => acc + r.total_cents, 0);
    expect(sum(byMethod.data)).toBe(sum(byDay.data));
    expect(sum(byDay.data)).toBe(6_500);
  });

  it('las ventas offline sin turno salen en su fila', async () => {
    const { data, error } = await admin.rpc('report_unassigned_sales', { p_from: DAY, p_to: DAY });
    expect(error).toBeNull();
    expect(data).toEqual([{ orders_count: 3, total_cents: 6_500, cash_total_cents: 5_000 }]);
  });
});

describe('report_cash_sessions (RE-03)', () => {
  it('muestra la foto del cierre, quién cerró y las ventas después del cierre', async () => {
    const own = await pay.cashier();
    const other = await pay.cashier();

    const ownSession = await pay.open(own.id, 10_000);
    await pay.sale(own.id, 2_500, { requireOpenSession: true });
    const soldOffline = new Date().toISOString();
    const closed = await pay.close(ownSession.id, 12_000, own.id, { note: 'Faltó cambio' });
    expect(closed.error).toBeNull();
    await pay.sale(own.id, 1_000, { offlineAt: soldOffline }); // sincronizada después

    const otherSession = await pay.open(other.id, 0);
    await pay.close(otherSession.id, 0, SEED_USERS.admin.id, { note: 'Olvidó cerrar' });
    const stillOpen = await pay.open((await pay.cashier()).id, 0);

    const { data, error } = await admin.rpc('report_cash_sessions', {
      p_from: today(),
      p_to: today(),
    });
    expect(error).toBeNull();
    const byId = new Map((data ?? []).map((r) => [r.cash_session_id, r]));

    expect(byId.get(ownSession.id)).toMatchObject({
      cashier_name: expect.stringContaining('Cajero'),
      closed_by_name: null,
      opening_cash_cents: 10_000,
      expected_cash_cents: 12_500,
      counted_cash_cents: 12_000,
      difference_cents: -500,
      shortfall_cents: 0,
      post_close_count: 1,
      post_close_total_cents: 1_000,
    });
    expect(byId.get(otherSession.id)).toMatchObject({
      closed_by_name: 'Admin de Prueba',
      difference_cents: 0,
    });
    expect(byId.has(stillOpen.id)).toBe(false);
  });

  it('un turno cerrado otro día no sale', async () => {
    const { data } = await admin.rpc('report_cash_sessions', {
      p_from: '2018-01-01',
      p_to: '2018-01-31',
    });
    expect(data).toEqual([]);
  });
});
