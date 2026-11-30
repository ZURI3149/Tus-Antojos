import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { APP_CONFIG } from '../../src/config/config.module.js';
import { loadEnv } from '../../src/config/env.schema.js';

const SEED_PASSWORD = 'TusAntojos-local-2026';
const TAG = `pay-api-${crypto.randomUUID().slice(0, 8)}`;

/**
 * Turnos y pago por la API, con cajeros propios (el turno del cajero del seed no se
 * toca: lo usan las demás pruebas y las E2E).
 */
describe('payments API contra Supabase local', () => {
  const supabase = inject('localSupabase');
  const service = createClient(supabase.apiUrl, supabase.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let app: INestApplication;
  let pool: pg.Pool;
  let adminToken: string;
  let productId: string; // Bs 20,00
  const cashierIds: string[] = [];

  const sql = (text: string, params: unknown[] = []) => pool.query(text, params);

  async function newCashier(): Promise<{ id: string; token: string }> {
    const email = `${TAG}-${cashierIds.length + 1}@tusantojos.test`;
    const { data, error } = await service.auth.admin.createUser({
      email,
      password: SEED_PASSWORD,
      email_confirm: true,
      app_metadata: { role: 'cajero' },
      user_metadata: { full_name: `Cajero ${TAG}` },
    });
    if (error) throw error;
    cashierIds.push(data.user.id);
    return { id: data.user.id, token: await signIn(email) };
  }

  async function signIn(email: string): Promise<string> {
    const browser = createClient(supabase.apiUrl, supabase.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await browser.auth.signInWithPassword({
      email,
      password: SEED_PASSWORD,
    });
    if (error) throw error;
    return data.session!.access_token;
  }

  const post = (path: string, token: string, body: object) =>
    request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send(body);

  const sell = (token: string, body: object = {}) =>
    post('/orders', token, {
      clientOrderId: crypto.randomUUID(),
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'efectivo',
      ...body,
    });

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: supabase.dbUrl, max: 2 });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(
        loadEnv({
          SUPABASE_URL: supabase.apiUrl,
          SUPABASE_SERVICE_ROLE_KEY: supabase.serviceRoleKey,
          LOG_LEVEL: 'silent',
        }),
      )
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    adminToken = await signIn('admin@tusantojos.test');

    const { rows: cat } = await sql(
      `insert into public.categories (name, is_active) values ($1, true) returning id`,
      [`${TAG}-cat`],
    );
    const { rows: ing } = await sql(
      `insert into public.ingredients (name, unit, is_active) values ($1, 'unidad', true) returning id`,
      [`${TAG}-ing`],
    );
    await sql(`update public.inventory_stock set quantity = 1000 where ingredient_id = $1`, [
      ing[0]!.id,
    ]);
    const { rows: prod } = await sql(
      `insert into public.products (category_id, name, price_cents, is_active)
       values ($1, $2, 2000, false) returning id`,
      [cat[0]!.id, `${TAG}-prod`],
    );
    productId = prod[0]!.id as string;
    await sql(
      `insert into public.recipe_items (product_id, ingredient_id, quantity) values ($1, $2, 1)`,
      [productId, ing[0]!.id],
    );
    // Un producto solo se activa con receta.
    await sql(`update public.products set is_active = true where id = $1`, [productId]);
  });

  afterAll(async () => {
    if (cashierIds.length > 0) {
      const { rows } = await sql(`select id from public.orders where cashier_id = any($1)`, [
        cashierIds,
      ]);
      const ids = rows.map((r) => r.id as string);
      await sql(`delete from public.inventory_movements where order_id = any($1)`, [ids]);
      await sql(`delete from public.payments where order_id = any($1)`, [ids]);
      await sql(`delete from public.order_events where order_id = any($1)`, [ids]);
      await sql(`delete from public.order_items where order_id = any($1)`, [ids]);
      await sql(`delete from public.orders where id = any($1)`, [ids]);
      await sql(`delete from public.cash_sessions where cashier_id = any($1)`, [cashierIds]);
    }
    await sql(`update public.products set is_active = false where name like $1`, [`${TAG}%`]);
    await sql(
      `delete from public.recipe_items where product_id in
         (select id from public.products where name like $1)`,
      [`${TAG}%`],
    );
    await sql(`delete from public.products where name like $1`, [`${TAG}%`]);
    await sql(
      `delete from public.inventory_stock where ingredient_id in
         (select id from public.ingredients where name like $1)`,
      [`${TAG}%`],
    );
    await sql(`delete from public.ingredients where name like $1`, [`${TAG}%`]);
    await sql(`delete from public.categories where name like $1`, [`${TAG}%`]);
    await sql(
      `delete from public.order_counters c
       where not exists (select 1 from public.orders o where o.business_date = c.business_date)`,
    );
    await sql(
      `update public.order_counters c
       set last_number = (select max(o.order_number) from public.orders o where o.business_date = c.business_date)`,
    );
    for (const id of cashierIds) await service.auth.admin.deleteUser(id);
    await app.close();
    await pool.end();
  });

  it('abrir, vender y cerrar devuelve el resumen con esperado, contado y diferencia', async () => {
    const cashier = await newCashier();

    const opened = await post('/cash-sessions', cashier.token, { openingCashCents: 10_000 });
    expect(opened.status).toBe(201);
    expect(opened.body).toMatchObject({ cashierId: cashier.id, openingCashCents: 10_000 });

    const cash = await sell(cashier.token, { cashReceivedCents: 5_000 });
    expect(cash.status).toBe(201);
    expect(cash.body.payment).toMatchObject({
      method: 'efectivo',
      cashReceivedCents: 5_000,
      changeCents: 3_000,
      cashSessionId: opened.body.id,
    });
    const qr = await sell(cashier.token, { paymentMethod: 'qr', qrReference: 'BNB-1234' });
    expect(qr.status).toBe(201);

    const closed = await post(`/cash-sessions/${opened.body.id}/close`, cashier.token, {
      countedCashCents: 11_500,
      note: 'Faltaron 5 Bs',
    });
    expect(closed.status).toBe(200);
    expect(closed.body).toMatchObject({
      expectedCashCents: 12_000,
      countedCashCents: 11_500,
      differenceCents: -500,
      closingNote: 'Faltaron 5 Bs',
      summary: {
        efectivo: { count: 1, totalCents: 2_000 },
        qr: { count: 1, totalCents: 2_000 },
      },
    });
  });

  it('sin turno, una venta en línea → 409 NO_OPEN_SESSION; offline se acepta', async () => {
    const cashier = await newCashier();
    const online = await sell(cashier.token);
    expect(online.status).toBe(409);
    expect(online.body.error).toMatchObject({
      code: 'CONFLICT',
      message: 'Abre un turno de caja antes de vender',
      details: { reason: 'NO_OPEN_SESSION' },
    });

    const offline = await sell(cashier.token, {
      createdOfflineAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(offline.status).toBe(201);
    expect(offline.body.payment).toMatchObject({ cashSessionId: null });
  });

  it('recibido insuficiente → 422 con el total real; QR sin referencia → 422', async () => {
    const cashier = await newCashier();
    await post('/cash-sessions', cashier.token, { openingCashCents: 0 });

    const short = await sell(cashier.token, { cashReceivedCents: 1_000 });
    expect(short.status).toBe(422);
    expect(short.body.error.details).toEqual({ reason: 'CASH_INSUFFICIENT', totalCents: 2_000 });

    const qr = await sell(cashier.token, { paymentMethod: 'qr' });
    expect(qr.status).toBe(422);
    expect(qr.body.error.details).toEqual({ reason: 'QR_REFERENCE_REQUIRED' });
  });

  it('un segundo turno abierto → 409; cerrar con diferencia y sin nota → 422', async () => {
    const cashier = await newCashier();
    const opened = await post('/cash-sessions', cashier.token, { openingCashCents: 1_000 });
    const again = await post('/cash-sessions', cashier.token, { openingCashCents: 0 });
    expect(again.status).toBe(409);
    expect(again.body.error.details).toEqual({ reason: 'SESSION_ALREADY_OPEN' });

    const noNote = await post(`/cash-sessions/${opened.body.id}/close`, cashier.token, {
      countedCashCents: 900,
    });
    expect(noNote.status).toBe(422);
    expect(noNote.body.error.details).toEqual({
      reason: 'CLOSING_NOTE_REQUIRED',
      expectedCashCents: 1_000,
    });
  });

  it('el cajero no cierra un turno ajeno (403); el admin sí', async () => {
    const owner = await newCashier();
    const other = await newCashier();
    const opened = await post('/cash-sessions', owner.token, { openingCashCents: 0 });

    const forbidden = await post(`/cash-sessions/${opened.body.id}/close`, other.token, {
      countedCashCents: 0,
    });
    expect(forbidden.status).toBe(403);

    const byAdmin = await post(`/cash-sessions/${opened.body.id}/close`, adminToken, {
      countedCashCents: 0,
    });
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.closedBy).not.toBe(owner.id);
  });

  it('valida el cuerpo y el id; un turno inexistente → 404', async () => {
    const cashier = await newCashier();
    expect((await post('/cash-sessions', cashier.token, { openingCashCents: -1 })).status).toBe(
      400,
    );
    expect(
      (await post('/cash-sessions/abc/close', cashier.token, { countedCashCents: 0 })).status,
    ).toBe(400);
    const missing = await post(`/cash-sessions/${crypto.randomUUID()}/close`, adminToken, {
      countedCashCents: 0,
    });
    expect(missing.status).toBe(404);
  });

  it('la cocina no abre turnos (403)', async () => {
    const kitchen = await signIn('cocina@tusantojos.test');
    expect((await post('/cash-sessions', kitchen, { openingCashCents: 0 })).status).toBe(403);
  });
});
