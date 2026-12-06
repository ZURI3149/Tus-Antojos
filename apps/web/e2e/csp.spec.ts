import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { E2E_CATALOG_PREFIX } from './global-setup';
import { cancelOrdersByClientId, serviceClient } from './orders-cleanup';
import { loginAs } from './support';

/**
 * SPEC-tls TL-06 / TL-07: con la CSP del build de producción (meta en index.html, TL-D4) la app
 * funciona sin una sola violación: admin y catálogo con subida de foto, venta en la caja y
 * cocina por Realtime (WebSocket). Corre en el proyecto `offline` (build + `vite preview`).
 */

const PHOTO = fileURLToPath(new URL('./fixtures/producto.png', import.meta.url));

interface Violation {
  directive: string;
  blockedURI: string;
  page: string;
}

/**
 * Registra cada `securitypolicyviolation` del contexto y los mensajes de CSP de la consola.
 * Usa un binding para que la lista sobreviva a las navegaciones.
 */
async function watchCsp(context: BrowserContext): Promise<Violation[]> {
  const violations: Violation[] = [];
  await context.exposeBinding('__reportCspViolation', (_source, violation: Violation) => {
    violations.push(violation);
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { __reportCspViolation: (v: Violation) => void }).__reportCspViolation({
        directive: event.effectiveDirective,
        blockedURI: event.blockedURI,
        page: location.pathname,
      });
    });
  });
  context.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) {
      violations.push({ directive: 'console', blockedURI: message.text(), page: '' });
    }
  });
  return violations;
}

/** Se resuelve cuando Realtime confirma la suscripción (el WebSocket pasó la CSP). */
function realtimeSubscribed(page: Page): Promise<void> {
  return new Promise((resolve) => {
    page.on('websocket', (ws) => {
      ws.on('framereceived', ({ payload }) => {
        if (String(payload).includes('Subscribed to PostgreSQL')) resolve();
      });
    });
  });
}

/** Texto de los tickets que guardó la impresora simulada. */
function printedTickets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const prints = (window as unknown as { __tusAntojosPrints?: { text: string[] }[] })
      .__tusAntojosPrints;
    return (prints ?? []).map((p) => p.text.join('\n'));
  });
}

const ADMIN_PAGES = [
  '/admin',
  '/admin/productos',
  '/admin/categorias',
  '/admin/insumos',
  '/admin/inventario',
  '/admin/compras',
  '/admin/promociones',
  '/admin/pedidos',
  '/admin/turnos',
  '/admin/reportes',
  '/admin/usuarios',
];

test.describe('CSP del build de producción', () => {
  let saleNumber: number | null = null;

  test.afterEach(async () => {
    if (saleNumber === null) return;
    const { data } = await serviceClient()
      .from('orders')
      .select('client_order_id')
      .eq('order_number', saleNumber)
      .order('created_at', { ascending: false })
      .limit(1);
    await cancelOrdersByClientId((data ?? []).map((o) => o.client_order_id));
    saleNumber = null;
  });

  test('index.html trae la CSP con la API y Supabase (http y ws en local)', async ({ page }) => {
    await page.goto('/login');
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content');
    expect(csp).toContain("script-src 'self'");
    expect(csp).toMatch(/connect-src 'self' http:\/\/localhost:\d+ http:\/\/127\.0\.0\.1:\d+ ws:/);
    expect(csp).not.toContain('unsafe-eval');
  });

  test('la CSP está activa: una imagen de otro origen se bloquea', async ({ context, page }) => {
    const violations = await watchCsp(context);
    await page.goto('/login');
    await page.evaluate(() => {
      const img = document.createElement('img');
      img.src = 'https://example.invalid/foto.png';
      document.body.append(img);
    });
    // El evento del navegador (no el mensaje de consola) dice qué directiva lo bloqueó.
    await expect
      .poll(() => violations.filter((v) => v.directive !== 'console'))
      .toEqual([
        { directive: 'img-src', blockedURI: 'https://example.invalid/foto.png', page: '/login' },
      ]);
  });

  test('admin: todas las pantallas y subir la foto de un producto, sin violaciones', async ({
    context,
    page,
  }) => {
    const violations = await watchCsp(context);
    await loginAs(page, 'admin');

    for (const path of ADMIN_PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
    }

    // Producto de prueba con foto: vista previa (blob:) y subida con la URL firmada (TL-07).
    const product = `${E2E_CATALOG_PREFIX}CSP ${Date.now()}`;
    await page.goto('/admin/productos');
    await page.getByRole('link', { name: 'Nuevo producto' }).click();
    const form = page.getByRole('form', { name: 'Datos del producto' });
    await form.getByLabel('Nombre').fill(product);
    await form.getByLabel('Categoría').selectOption({ index: 1 });
    await form.getByLabel('Precio (Bs)').fill('10');
    await form.getByRole('button', { name: 'Crear producto' }).click();
    await expect(page.getByRole('heading', { level: 1, name: product })).toBeVisible();

    const photo = page.getByRole('group', { name: 'Foto' });
    await photo.getByLabel('Elegir foto').setInputFiles(PHOTO);
    await expect(photo.getByRole('img', { name: 'Vista previa' })).toBeVisible();
    await photo.getByRole('button', { name: 'Guardar foto' }).click();
    await expect(page.getByText('Foto guardada')).toBeVisible();
    const saved = photo.getByRole('img', { name: `Foto de ${product}` });
    await expect
      .poll(() => saved.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBeGreaterThan(0);

    expect(violations).toEqual([]);
  });

  test('caja y cocina: venta y pedido por Realtime, sin violaciones', async ({ browser }) => {
    const kitchenContext = await browser.newContext({ serviceWorkers: 'allow' });
    const cashierContext = await browser.newContext({ serviceWorkers: 'allow' });
    const kitchenViolations = await watchCsp(kitchenContext);
    const cashierViolations = await watchCsp(cashierContext);

    // Cocina escuchando por Realtime (WebSocket permitido por connect-src).
    const kitchen = await kitchenContext.newPage();
    const subscribed = realtimeSubscribed(kitchen);
    await loginAs(kitchen, 'cocina');
    await subscribed;

    // Caja: impresora simulada y venta en efectivo.
    const cashier = await cashierContext.newPage();
    await loginAs(cashier, 'cajero');
    await cashier.getByRole('link', { name: 'Impresora' }).click();
    await cashier.getByRole('radio', { name: /Impresora simulada/ }).check();
    await cashier.getByRole('button', { name: 'Guardar configuración' }).click();
    await cashier.getByRole('link', { name: 'Nueva venta' }).click();
    await cashier.getByRole('button', { name: /Agregar Cono simple al pedido/i }).click();
    await cashier
      .getByLabel('Carrito de pedido actual')
      .getByRole('button', { name: /Cobrar/i })
      .click();
    const dialog = cashier.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Bs 50' }).click();
    await dialog.getByRole('button', { name: 'Confirmar y Entregar' }).click();
    await expect.poll(() => printedTickets(cashier)).toHaveLength(1);
    const [ticket] = await printedTickets(cashier);
    saleNumber = Number(ticket!.match(/PEDIDO #(\d+)/)?.[1]);

    // La cocina recibe el pedido por Realtime.
    await expect(kitchen.getByTestId(`kitchen-order-${saleNumber}`)).toBeVisible({
      timeout: 10_000,
    });

    expect([...kitchenViolations, ...cashierViolations]).toEqual([]);
    await Promise.all([kitchenContext.close(), cashierContext.close()]);
  });
});
