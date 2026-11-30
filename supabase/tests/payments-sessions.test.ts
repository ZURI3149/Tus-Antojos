import { afterAll, describe, expect, it } from 'vitest';
import { closeSql, SEED_USERS, sql } from './helpers.js';
import { paymentsFixtures, type SessionJson } from './payments-fixtures.js';

const fx = paymentsFixtures('sessions');

afterAll(async () => {
  await fx.cleanup();
  await closeSql();
});

describe('open_cash_session', () => {
  it('abre un turno con el efectivo inicial y la nota sin espacios a los lados', async () => {
    const cashier = await fx.cashier();
    const { data, error } = await fx.service.rpc('open_cash_session', {
      p_cashier_id: cashier.id,
      p_opening_cash_cents: 15_000,
      p_note: '  caja 1  ',
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      cashierId: cashier.id,
      cashierName: expect.stringContaining('Cajero'),
      openingCashCents: 15_000,
      openingNote: 'caja 1',
      closedAt: null,
      summary: null,
    });
  });

  it('no deja abrir un segundo turno al mismo cajero (SESSION_ALREADY_OPEN)', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id);
    const { error } = await fx.service.rpc('open_cash_session', {
      p_cashier_id: cashier.id,
      p_opening_cash_cents: 0,
    });
    expect(error?.message).toBe('SESSION_ALREADY_OPEN');
  });

  it('dos aperturas simultáneas dejan un solo turno abierto (PA-02)', async () => {
    const cashier = await fx.cashier();
    const results = await Promise.all(
      [1, 2].map(() =>
        fx.service.rpc('open_cash_session', { p_cashier_id: cashier.id, p_opening_cash_cents: 0 }),
      ),
    );
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.message).toBe('SESSION_ALREADY_OPEN');
    const rows = await sql(
      `select id from public.cash_sessions where cashier_id = $1 and closed_at is null`,
      [cashier.id],
    );
    expect(rows).toHaveLength(1);
  });

  it('rechaza un monto inicial negativo', async () => {
    const cashier = await fx.cashier();
    const { error } = await fx.service.rpc('open_cash_session', {
      p_cashier_id: cashier.id,
      p_opening_cash_cents: -1,
    });
    expect(error?.code).toBe('23514');
  });
});

describe('close_cash_session', () => {
  /** Turno con: inicial 100, efectivo 25 + 40 (faltante 5), QR 30, anulado 15 (efectivo). */
  async function sessionWithSales() {
    const cashier = await fx.cashier();
    const session = await fx.open(cashier.id, 10_000);
    await fx.sale(cashier.id, 2_500);
    await fx.sale(cashier.id, 4_000, { shortfallCents: 500 });
    await fx.sale(cashier.id, 3_000, { method: 'qr' });
    await fx.sale(cashier.id, 1_500, { cancelled: true });
    return { cashier, session };
  }

  it('calcula el esperado y el resumen por método, y guarda la foto (PA-03)', async () => {
    const { cashier, session } = await sessionWithSales();
    const { data, error } = await fx.close(session.id, 16_500, cashier.id, {
      onlyCashier: cashier.id,
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      closedBy: cashier.id,
      countedCashCents: 16_500,
      expectedCashCents: 16_500,
      differenceCents: 0,
      summary: {
        efectivo: { count: 2, totalCents: 6_500 },
        qr: { count: 1, totalCents: 3_000 },
        anulados: { count: 1, totalCents: 1_500 },
        postClose: { count: 0, totalCents: 0 },
        shortfallCents: 500,
      },
    });
    expect((data as unknown as SessionJson).closedAt).not.toBeNull();
  });

  it('con diferencia exige nota (CLOSING_NOTE_REQUIRED) y luego la guarda', async () => {
    const { cashier, session } = await sessionWithSales();

    const noNote = await fx.close(session.id, 16_000, cashier.id, { note: '   ' });
    expect(noNote.error?.message).toBe('CLOSING_NOTE_REQUIRED');
    expect(noNote.error?.details).toBe('16500');

    const withNote = await fx.close(session.id, 16_000, cashier.id, { note: 'Faltó cambio' });
    expect(withNote.error).toBeNull();
    expect(withNote.data).toMatchObject({ differenceCents: -500, closingNote: 'Faltó cambio' });
  });

  it('un turno cerrado no se vuelve a cerrar', async () => {
    const cashier = await fx.cashier();
    const session = await fx.open(cashier.id, 0);
    expect((await fx.close(session.id, 0, cashier.id)).error).toBeNull();
    const again = await fx.close(session.id, 0, cashier.id);
    expect(again.error?.message).toBe('SESSION_ALREADY_CLOSED');
  });

  it('un turno inexistente da SESSION_NOT_FOUND', async () => {
    const { error } = await fx.close(crypto.randomUUID(), 0, SEED_USERS.admin.id);
    expect(error?.message).toBe('SESSION_NOT_FOUND');
  });

  it('el cajero no cierra un turno ajeno; el admin sí, y queda quién lo cerró', async () => {
    const owner = await fx.cashier();
    const other = await fx.cashier();
    const session = await fx.open(owner.id, 0);

    const forbidden = await fx.close(session.id, 0, other.id, { onlyCashier: other.id });
    expect(forbidden.error?.message).toBe('SESSION_CLOSE_FORBIDDEN');

    const byAdmin = await fx.close(session.id, 0, SEED_USERS.admin.id, { note: 'Olvidó cerrar' });
    expect(byAdmin.error).toBeNull();
    expect(byAdmin.data).toMatchObject({ cashierId: owner.id, closedBy: SEED_USERS.admin.id });
  });

  it('después de cerrar puede abrir un turno nuevo', async () => {
    const cashier = await fx.cashier();
    const first = await fx.open(cashier.id, 0);
    await fx.close(first.id, 0, cashier.id);
    const second = await fx.open(cashier.id, 5_000);
    expect(second.id).not.toBe(first.id);
  });

  it('una venta pagada después del cierre va aparte y no cambia el cierre (PA-D8)', async () => {
    const cashier = await fx.cashier();
    const session = await fx.open(cashier.id, 0);
    await fx.sale(cashier.id, 1_000);
    const soldOffline = new Date().toISOString(); // sin red, antes del cierre
    await fx.close(session.id, 1_000, cashier.id);

    // Se sincroniza después del cierre: queda en ese turno, como ajuste.
    const late = await fx.sale(cashier.id, 2_000, { offlineAt: soldOffline });
    expect(late.payment?.cashSessionId).toBe(session.id);

    const [totals] = await sql<{
      expected_cash_cents: string;
      cash_total_cents: string;
      post_close_count: number;
      post_close_total_cents: string;
    }>(`select * from public.cash_session_totals where cash_session_id = $1`, [session.id]);
    expect(totals).toMatchObject({
      expected_cash_cents: '1000',
      cash_total_cents: '1000',
      post_close_count: 1,
      post_close_total_cents: '2000',
    });
    const [row] = await sql<{ json: SessionJson }>(`select private.cash_session_json($1) as json`, [
      session.id,
    ]);
    expect(row!.json).toMatchObject({
      expectedCashCents: 1_000,
      differenceCents: 0,
      summary: {
        efectivo: { count: 1, totalCents: 1_000 },
        postClose: { count: 1, totalCents: 2_000 },
      },
    });
  });
});

describe('payments', () => {
  it('es append-only: service_role no puede modificar ni borrar un pago', async () => {
    const cashier = await fx.cashier();
    await fx.open(cashier.id, 0);
    const { id: orderId } = await fx.sale(cashier.id, 1_000);

    const upd = await fx.service
      .from('payments')
      .update({ amount_cents: 1 })
      .eq('order_id', orderId);
    expect(upd.error?.code).toBe('42501');
    const del = await fx.service.from('payments').delete().eq('order_id', orderId);
    expect(del.error?.code).toBe('42501');
  });

  it('el CHECK exige recibido y cambio en efectivo, y nada de efectivo en QR', async () => {
    const cashier = await fx.cashier();
    const { id: orderId } = await fx.sale(cashier.id, 1_000);
    await sql(`delete from public.payments where order_id = $1`, [orderId]);
    await expect(
      sql(
        `insert into public.payments (order_id, method, amount_cents) values ($1, 'efectivo', 1000)`,
        [orderId],
      ),
    ).rejects.toThrow(/payments_method_check/);
    await expect(
      sql(
        `insert into public.payments (order_id, method, amount_cents, cash_received_cents, change_cents)
         values ($1, 'qr', 1000, 1000, 0)`,
        [orderId],
      ),
    ).rejects.toThrow(/payments_method_check/);
  });
});
