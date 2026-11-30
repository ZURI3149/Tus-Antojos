import { afterAll, describe, expect, it } from 'vitest';
import { closeSql, sql } from './helpers.js';
import { paymentsFixtures, type SessionJson } from './payments-fixtures.js';

const fx = paymentsFixtures('concurrency');

afterAll(async () => {
  await fx.cleanup();
  await closeSql();
});

describe('cerrar un turno mientras entran ventas', () => {
  it('cada venta queda en el turno o falla con NO_OPEN_SESSION, y el esperado cuadra', async () => {
    const cashier = await fx.cashier();
    const session = await fx.open(cashier.id, 10_000);
    // Una venta antes, para que exista el producto y el cierre tenga algo.
    await fx.sale(cashier.id, 1_000, { requireOpenSession: true });

    const sales = Array.from({ length: 20 }, (_, i) =>
      fx
        .sale(cashier.id, 100 * (i + 1), { requireOpenSession: true })
        .then((order) => ({ ok: true as const, order }))
        .catch((error: Error) => ({ ok: false as const, error })),
    );
    // El cierre se lanza en medio de las ventas.
    const closing = new Promise((resolve) => setTimeout(resolve, 15)).then(() =>
      fx.close(session.id, 0, cashier.id, { note: 'Arqueo durante la prueba' }),
    );
    const [results, closed] = await Promise.all([Promise.all(sales), closing]);

    expect(closed.error).toBeNull();
    for (const r of results) {
      if (r.ok) expect(r.order.payment?.cashSessionId).toBe(session.id);
      else expect(r.error.message).toContain('NO_OPEN_SESSION');
    }

    const linked = await sql<{ amount_cents: string }>(
      `select amount_cents from public.payments where cash_session_id = $1`,
      [session.id],
    );
    const sold = linked.reduce((acc, p) => acc + Number(p.amount_cents), 0);
    const summary = closed.data as unknown as SessionJson;
    expect(summary.expectedCashCents).toBe(10_000 + sold);
    expect(summary.summary?.efectivo.count).toBe(linked.length);
    expect(summary.summary?.postClose.count).toBe(0);
  });
});
