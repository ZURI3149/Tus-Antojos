import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { cancelOrdersByClientId, serviceClient } from './orders-cleanup';
import { SEED_PASSWORD, SEED_USERS, loginAs } from './support';

/**
 * CE-07: la cocina ve un pedido nuevo en < 2 s (p95) tras su creación, y los cambios
 * de estado que hace la cocina se ven en la caja sin recargar.
 *
 * La cocina y la caja son dos navegadores aparte, como en el local. Los pedidos de la
 * medición se crean por la API con el token del cajero (lo mismo que hace la caja), así
 * el tiempo medido es API + Realtime + refresco de la pantalla, sin el tiempo de clics.
 * El sondeo de respaldo de la cocina es de 15 s: un pedido visto en < 2 s llegó por Realtime.
 */
const SAMPLES = 8;
const P95_LIMIT_MS = 2_000;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} (lo define playwright.config.ts)`);
  return value;
}

async function cashierToken(): Promise<string> {
  const client = createClient(env('E2E_SUPABASE_URL'), env('E2E_SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: SEED_USERS.cajero.email,
    password: SEED_PASSWORD,
  });
  if (error || !data.session) throw new Error('No se pudo iniciar sesión como cajero');
  return data.session.access_token;
}

async function productId(name: string): Promise<string> {
  const { data, error } = await serviceClient()
    .from('products')
    .select('id')
    .eq('name', name)
    .single();
  if (error || !data) throw new Error(`No existe el producto ${name} en el seed`);
  return data.id;
}

/** Venta QR (sin monto recibido) de un Cono simple, como la registra la caja. */
async function createOrder(token: string, product: string, clientOrderId: string) {
  const res = await fetch(`${env('E2E_API_URL')}/orders`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'idempotency-key': clientOrderId,
    },
    body: JSON.stringify({
      clientOrderId,
      items: [{ productId: product, quantity: 1 }],
      paymentMethod: 'qr',
      qrReference: 'E2E-CE07',
    }),
  });
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json()) as { orderNumber: number };
}

/** Percentil por rango más cercano: con 8 muestras, el p95 es la más lenta. */
function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1]!;
}

/**
 * Se resuelve cuando Realtime confirma la suscripción a los cambios de Postgres
 * (`networkidle` no mira el WebSocket). Hay que llamarla antes de abrir la pantalla.
 */
function realtimeSubscribed(page: Page): Promise<void> {
  return new Promise((resolve) => {
    page.on('websocket', (ws) => {
      ws.on('framereceived', ({ payload }) => {
        if (String(payload).includes('Subscribed to PostgreSQL')) resolve();
      });
    });
  });
}

/** Abre un navegador aparte con el rol y espera a que su pantalla escuche Realtime. */
async function openAs(browser: Browser, role: 'cocina' | 'cajero', path?: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (path) {
    await loginAs(page, role);
    const subscribed = realtimeSubscribed(page);
    await page.goto(path);
    await subscribed;
  } else {
    const subscribed = realtimeSubscribed(page);
    await loginAs(page, role);
    await subscribed;
  }
  return page;
}

test.describe('CE-07: cocina en tiempo real', () => {
  const created: string[] = [];

  test.afterEach(async () => {
    await cancelOrdersByClientId(created.splice(0));
  });

  test('la cocina ve los pedidos nuevos en < 2 s (p95)', async ({ browser }) => {
    const kitchen = await openAs(browser, 'cocina');
    await expect(kitchen.getByRole('heading', { level: 1, name: 'Cocina' })).toBeVisible();

    const token = await cashierToken();
    const cono = await productId('Cono simple');
    const latencies: number[] = [];

    for (let i = 0; i < SAMPLES; i++) {
      const clientOrderId = randomUUID();
      created.push(clientOrderId);
      const start = Date.now();
      const { orderNumber } = await createOrder(token, cono, clientOrderId);
      await expect(kitchen.getByTestId(`kitchen-order-${orderNumber}`)).toBeVisible({
        timeout: 10_000,
      });
      latencies.push(Date.now() - start);
    }

    const result = p95(latencies);
    test.info().annotations.push({
      type: 'CE-07',
      description: `p95 ${result} ms; muestras ${latencies.join(', ')} ms`,
    });
    expect(result).toBeLessThan(P95_LIMIT_MS);

    await kitchen.context().close();
  });

  test('los cambios de estado de la cocina se ven en la caja sin recargar', async ({ browser }) => {
    const [kitchen, cashier] = await Promise.all([
      openAs(browser, 'cocina'),
      openAs(browser, 'cajero', '/caja/pedidos'),
    ]);

    const clientOrderId = randomUUID();
    created.push(clientOrderId);
    const { orderNumber } = await createOrder(
      await cashierToken(),
      await productId('Cono simple'),
      clientOrderId,
    );

    const card = kitchen.getByTestId(`kitchen-order-${orderNumber}`);
    const cashierCard = cashier.getByTestId(`cashier-order-${orderNumber}`);
    await expect(cashierCard).toBeVisible({ timeout: P95_LIMIT_MS });

    // Cocina: empezar preparación → la caja lo ve "En preparación".
    await card.getByRole('button', { name: 'Empezar preparación' }).click();
    await expect(cashierCard.getByText('En preparación', { exact: true })).toBeVisible({
      timeout: P95_LIMIT_MS,
    });

    // Cocina: listo → la caja puede entregarlo.
    await card.getByRole('button', { name: 'Listo para entrega' }).click();
    const deliver = cashierCard.getByRole('button', { name: 'Marcar como entregado' });
    await expect(deliver).toBeVisible({ timeout: P95_LIMIT_MS });

    // Caja: entregado → sale de la pantalla de cocina.
    await deliver.click();
    await expect(card).toBeHidden({ timeout: P95_LIMIT_MS });

    await Promise.all([kitchen.context().close(), cashier.context().close()]);
  });
});
