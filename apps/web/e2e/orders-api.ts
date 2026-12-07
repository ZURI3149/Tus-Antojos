import { createClient } from '@supabase/supabase-js';
import { expect, type Browser, type Page } from '@playwright/test';
import { serviceClient } from './orders-cleanup';
import { SEED_PASSWORD, SEED_USERS, expectRealtimeConnected, loginAs } from './support';

/** Pedidos por la API como los registra la caja, y pantallas en navegadores aparte. */
function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} (lo define playwright.config.ts)`);
  return value;
}

export async function cashierToken(): Promise<string> {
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

export async function productId(name: string): Promise<string> {
  const { data, error } = await serviceClient()
    .from('products')
    .select('id')
    .eq('name', name)
    .single();
  if (error || !data) throw new Error(`No existe el producto ${name} en el seed`);
  return data.id;
}

/** Venta QR (sin monto recibido) de un Cono simple, como la registra la caja. */
export async function createOrder(
  token: string,
  product: string,
  clientOrderId: string,
  qrReference = 'E2E-CE07',
) {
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
      qrReference,
    }),
  });
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json()) as { orderNumber: number };
}

/** Abre un navegador aparte con el rol y espera a que su pantalla escuche Realtime. */
export async function openAs(
  browser: Browser,
  role: 'cocina' | 'cajero',
  path?: string,
): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAs(page, role);
  if (path) await page.goto(path);
  await expectRealtimeConnected(page);
  return page;
}

/**
 * Realtime recibe los avisos de la base por replicación y, tras arrancar o un rato sin canales,
 * tarda unos segundos en engancharla: los primeros avisos se pierden aunque el canal ya esté
 * conectado (en producción lo cubren el sondeo de 15 s y la recarga al reconectar). Antes de
 * medir, crea pedidos por la API hasta que el aviso de uno llegue a un cliente de la cocina.
 * Devuelve los `clientOrderId` creados, para anularlos.
 */
export async function warmUpOrdersRealtime(timeoutMs = 30_000): Promise<string[]> {
  const client = createClient(env('E2E_SUPABASE_URL'), env('E2E_SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({
    email: SEED_USERS.cocina.email,
    password: SEED_PASSWORD,
  });
  if (error) throw new Error('No se pudo iniciar sesión como cocina');
  await client.realtime.setAuth();

  const seen = new Set<number>();
  const channel = client
    .channel('pedidos', { config: { private: true } })
    .on('broadcast', { event: 'pedido' }, ({ payload }) =>
      seen.add((payload as { orderNumber: number }).orderNumber),
    );
  await new Promise<void>((resolve, reject) =>
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') resolve();
      else if (status !== 'CLOSED') reject(new Error(`Realtime: ${status}`));
    }),
  );

  const created: string[] = [];
  try {
    const token = await cashierToken();
    const cono = await productId('Cono simple');
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const clientOrderId = crypto.randomUUID();
      created.push(clientOrderId);
      const { orderNumber } = await createOrder(token, cono, clientOrderId, 'E2E-WARMUP');
      const sent = Date.now();
      while (Date.now() - sent < 2_000) {
        if (seen.has(orderNumber)) return created;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    throw new Error('Realtime no entregó ningún aviso de pedidos');
  } finally {
    await client.removeChannel(channel);
  }
}
